import { Markup, Telegraf } from "telegraf";
import { ChatModel } from "../models/Chat.ts";
import { MessageModel } from "../models/Message.ts";
import { ProjectModel } from "../models/Project.ts";
import { TelegramConfigModel } from "../models/TelegramConfig.ts";
import { UserModel } from "../models/User.ts";
import { UserKeyModel } from "../models/UserKey.ts";
import { callEngine } from "./engineProxy.ts";
import { decryptSecret } from "../utils/crypto.ts";

interface RunningBot {
  userId: string;
  ownerChatId: string;
  botUsername: string;
  bot: Telegraf;
  startedAt: Date;
}

const runningBots = new Map<string, RunningBot>();

function clip(text: string, max = 3500): string {
  return text.length > max ? `${text.slice(0, max)}\n…(truncated)` : text;
}

function cmdArg(text: string, command: string): string {
  const re = new RegExp(`^/${command}(?:@\\w+)?\\s*`, "i");
  return text.replace(re, "").trim();
}

const HELP_TEXT = [
  "Inspectra Bot — Commands",
  "",
  "Projects:",
  "/newproject <name> <path> [owner/repo] — Create/open a project",
  "/projects — List projects with switch buttons",
  "/use <name-or-id> — Switch active project",
  "",
  "AI Harness (or send any plain text):",
  "/ask <question> — Read-only question",
  "/plan <goal> — Generate step-by-step plan",
  "/sandbox <task> — Run task in isolated sandbox",
  "/prompt <text> — Auto-route via Harness",
  "",
  "Approvals:",
  "/approvals — View pending diffs with Approve/Reject buttons",
  "",
  "GitHub & Git:",
  "/gitstatus — Branch & working tree status",
  "/gitdiff [staged] — Working tree or staged diff",
  "/gitlog [limit] — Recent commits",
  "/gitbranch <name> — Create & checkout branch (via GitHub Agent)",
  "/gitcommit <message> — Stage/commit preview (via GitHub Agent)",
  "/gitpush [branch] — Push preview (via GitHub Agent)",
  "/issues [open|closed|all] — List GitHub issues",
  "/prs [open|closed|all] — List GitHub pull requests",
  "/gh <prompt> — Run any GitHub Agent task",
].join("\n");

async function getDefaultByok(userId: string) {
  const keyDoc = await UserKeyModel.findOne({ userId, isDefault: true }).select(
    "+encryptedKey +iv +authTag",
  );
  if (!keyDoc) return undefined;
  const apiKey = decryptSecret({
    ciphertext: keyDoc.encryptedKey,
    iv: keyDoc.iv,
    authTag: keyDoc.authTag,
  });
  return {
    provider: keyDoc.provider,
    model: keyDoc.model,
    apiKey,
    ...(keyDoc.baseUrl ? { baseUrl: keyDoc.baseUrl } : {}),
  };
}

async function getActiveContext(userId: string) {
  const cfg = await TelegramConfigModel.findOne({ userId });
  const project = cfg?.activeProjectId
    ? await ProjectModel.findOne({ _id: cfg.activeProjectId, userId })
    : await ProjectModel.findOne({ userId }).sort({ lastOpenedAt: -1 });
  return { cfg, project };
}

async function ensureChatForTelegram(
  userId: string,
  projectId: string | undefined,
  titleHint: string,
) {
  const cfg = await TelegramConfigModel.findOne({ userId });
  if (cfg?.activeChatId) {
    const existing = await ChatModel.findOne({ _id: cfg.activeChatId, userId });
    if (existing && String(existing.projectId ?? "") === String(projectId ?? "")) {
      return existing;
    }
  }
  const chat = await ChatModel.create({
    userId,
    projectId,
    title: `[TG] ${titleHint.slice(0, 50)}`,
  });
  if (cfg) {
    cfg.activeChatId = chat._id;
    await cfg.save();
  }
  return chat;
}

function registerUserBotHandlers(
  bot: Telegraf,
  user: { id: string; email: string },
  ownerChatId: string,
) {
  const checkOwner = (chatId: number | undefined): boolean =>
    chatId !== undefined && String(chatId) === ownerChatId.trim();

  const touchActive = async () => {
    await TelegramConfigModel.updateOne(
      { userId: user.id },
      { $set: { lastActiveAt: new Date() } },
    ).catch(() => undefined);
  };

  const runPrompt = async (
    ctx: { reply: (t: string, o?: object) => Promise<unknown> },
    query: string,
    overrideMode?: "ask" | "plan" | "sandbox" | "github",
  ) => {
    const { project } = await getActiveContext(user.id);
    const chat = await ensureChatForTelegram(
      user.id,
      project ? String(project._id) : undefined,
      query,
    );

    const recent = await MessageModel.find({ chatId: chat._id, userId: user.id })
      .sort({ createdAt: -1 })
      .limit(16);
    const history = recent.reverse().map((m) => ({
      role: m.role,
      content: m.content,
      mode: m.mode,
    }));

    await MessageModel.create({
      chatId: chat._id,
      userId: user.id,
      projectId: project?._id,
      role: "user",
      content: query,
    });

    const byok = await getDefaultByok(user.id);
    const engineRes = await callEngine<Record<string, any>>({
      user,
      method: "POST",
      path: "/api/harness",
      body: {
        query,
        codebasePath: project?.path,
        chatId: chat.id,
        overrideMode,
        history,
        ...(byok ? { byok } : {}),
      },
    });

    if (engineRes.status >= 400) {
      await ctx.reply(`Error: ${engineRes.data?.error ?? "Engine request failed"}`);
      return;
    }

    const data = engineRes.data ?? {};
    const mode = String(data.decision?.mode ?? overrideMode ?? "harness").toUpperCase();
    const conf =
      typeof data.decision?.confidence === "number"
        ? ` (${Math.round(data.decision.confidence * 100)}%)`
        : "";
    const summary = String(data.summary ?? "(empty response)");

    await MessageModel.create({
      chatId: chat._id,
      userId: user.id,
      projectId: project?._id,
      role: "assistant",
      content: summary,
      mode: data.decision?.mode,
      routeDecision: data.decision,
      sandboxId: data.sandboxId,
      approvalId: data.approval?.id,
      changes: Array.isArray(data.changes) ? data.changes : undefined,
      metadata: {
        plan: data.plan,
        verification: data.verification,
        runtime: data.runtime,
        containerName: data.containerName,
      },
    });

    const lines = [
      `[${mode}${conf}]${project ? ` · ${project.name}` : ""}`,
      data.sandboxId ? `Sandbox: ${data.sandboxId} (${data.runtime ?? "temp"})` : "",
      "",
      summary,
    ].filter(Boolean);

    if (data.plan?.steps?.length) {
      lines.push("", "Plan steps:");
      for (const [i, s] of (data.plan.steps as Array<{ title: string }>).entries()) {
        lines.push(`${i + 1}. ${s.title}`);
      }
    }

    if (data.verification?.summary) {
      lines.push("", `Verification: ${data.verification.summary}`);
    }

    await ctx.reply(clip(lines.join("\n")));

    if (data.approval?.id) {
      const apprId = String(data.approval.id);
      const count = Array.isArray(data.changes) ? data.changes.length : 0;
      await ctx.reply(
        `Pending approval (${apprId}): ${count} file change(s) staged in sandbox.`,
        Markup.inlineKeyboard([
          [Markup.button.callback("Show Diff", `appr_diff:${apprId}`)],
          [
            Markup.button.callback("Approve & Apply", `appr_ok:${apprId}`),
            Markup.button.callback("Reject", `appr_no:${apprId}`),
          ],
        ]),
      );
    }
  };

  bot.command(["start", "help"], async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    await ctx.reply(HELP_TEXT);
  });

  // 1. Create New Project
  bot.command("newproject", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const raw = cmdArg(ctx.message.text, "newproject");
    const parts = raw.split(/\s+/).filter(Boolean);
    const name = parts[0];
    const projPath = parts[1];
    const repoPart = parts[2];

    if (!name || !projPath) {
      await ctx.reply(
        "Usage: /newproject <name> <local-path> [owner/repo]\nExample: /newproject MyApp D:/repos/myapp owner/myapp",
      );
      return;
    }

    let repoOwner: string | undefined;
    let repoName: string | undefined;
    if (repoPart && repoPart.includes("/")) {
      const [o, r] = repoPart.split("/");
      repoOwner = o;
      repoName = r;
    }

    const project = await ProjectModel.findOneAndUpdate(
      { userId: user.id, path: projPath },
      {
        $set: {
          name,
          repoOwner,
          repoName,
          lastOpenedAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    await TelegramConfigModel.updateOne(
      { userId: user.id },
      { $set: { activeProjectId: project._id, activeChatId: undefined } },
    );

    await ctx.reply(
      `Project created & active:\nName: ${project.name}\nPath: ${project.path}${repoOwner && repoName ? `\nRepo: ${repoOwner}/${repoName}` : ""}`,
    );
  });

  // 2. Switch Project
  bot.command("projects", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const projects = await ProjectModel.find({ userId: user.id })
      .sort({ lastOpenedAt: -1 })
      .limit(15);
    if (projects.length === 0) {
      await ctx.reply("No projects yet. Create one with /newproject <name> <path>");
      return;
    }
    const { project: active } = await getActiveContext(user.id);
    const buttons = projects.map((p) => [
      Markup.button.callback(
        `${String(p._id) === String(active?._id) ? "● " : ""}${p.name}`,
        `proj_use:${String(p._id)}`,
      ),
    ]);
    await ctx.reply("Select active project:", Markup.inlineKeyboard(buttons));
  });

  bot.action(/^proj_use:(.+)$/, async (ctx) => {
    if (!checkOwner(ctx.chat?.id)) return ctx.answerCbQuery();
    const projId = ctx.match[1]!;
    const project = await ProjectModel.findOneAndUpdate(
      { _id: projId, userId: user.id },
      { $set: { lastOpenedAt: new Date() } },
      { new: true },
    );
    if (!project) {
      await ctx.answerCbQuery("Project not found");
      return;
    }
    await TelegramConfigModel.updateOne(
      { userId: user.id },
      { $set: { activeProjectId: project._id, activeChatId: undefined } },
    );
    await ctx.answerCbQuery(`Switched to ${project.name}`);
    await ctx.editMessageText(
      `Active project: ${project.name}\nPath: ${project.path}`,
    );
  });

  bot.command("use", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const target = cmdArg(ctx.message.text, "use");
    if (!target) {
      await ctx.reply("Usage: /use <project-name-or-id>");
      return;
    }
    const projects = await ProjectModel.find({ userId: user.id });
    const found = projects.find(
      (p) =>
        String(p._id) === target ||
        p.name.toLowerCase() === target.toLowerCase(),
    );
    if (!found) {
      await ctx.reply(`Project "${target}" not found. Send /projects to see options.`);
      return;
    }
    found.lastOpenedAt = new Date();
    await found.save();
    await TelegramConfigModel.updateOne(
      { userId: user.id },
      { $set: { activeProjectId: found._id, activeChatId: undefined } },
    );
    await ctx.reply(`Switched active project to: ${found.name}\n${found.path}`);
  });

  // 3. Prompt AI System
  bot.command("ask", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const q = cmdArg(ctx.message.text, "ask");
    if (!q) return ctx.reply("Usage: /ask <question>");
    await ctx.reply("Researching...");
    void runPrompt(ctx, q, "ask").catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  bot.command("plan", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const q = cmdArg(ctx.message.text, "plan");
    if (!q) return ctx.reply("Usage: /plan <goal>");
    await ctx.reply("Drafting plan...");
    void runPrompt(ctx, q, "plan").catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  bot.command("sandbox", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const q = cmdArg(ctx.message.text, "sandbox");
    if (!q) return ctx.reply("Usage: /sandbox <coding task>");
    await ctx.reply("Running in isolated sandbox...");
    void runPrompt(ctx, q, "sandbox").catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  bot.command("prompt", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const q = cmdArg(ctx.message.text, "prompt");
    if (!q) return ctx.reply("Usage: /prompt <any request>");
    await ctx.reply("Routing through Harness...");
    void runPrompt(ctx, q).catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  // 4. Approve or Reject
  bot.command("approvals", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const res = await callEngine<{
      approvals: Array<{
        id: string;
        source: string;
        summary: string;
        items: Array<{ label: string }>;
      }>;
    }>({ user, method: "GET", path: "/api/approvals" });

    const list = res.data?.approvals ?? [];
    if (list.length === 0) {
      await ctx.reply("No pending approvals right now.");
      return;
    }

    for (const a of list) {
      const files = a.items.map((i) => `- ${i.label}`).join("\n");
      await ctx.reply(
        clip(`Approval ${a.id} (${a.source})\n${a.summary}\n\n${files}`),
        Markup.inlineKeyboard([
          [Markup.button.callback("Show Diff", `appr_diff:${a.id}`)],
          [
            Markup.button.callback("Approve & Apply", `appr_ok:${a.id}`),
            Markup.button.callback("Reject", `appr_no:${a.id}`),
          ],
        ]),
      );
    }
  });

  bot.action(/^appr_diff:(.+)$/, async (ctx) => {
    if (!checkOwner(ctx.chat?.id)) return ctx.answerCbQuery();
    const id = ctx.match[1]!;
    const res = await callEngine<{
      items?: Array<{ label: string; patch: string | null }>;
      error?: string;
    }>({ user, method: "GET", path: `/api/approvals/${encodeURIComponent(id)}` });

    await ctx.answerCbQuery();
    if (res.status >= 400) {
      await ctx.reply(`Approval not found: ${id}`);
      return;
    }
    const diffText = (res.data?.items ?? [])
      .map((i) => `${i.label}\n${i.patch ?? "(no patch)"}`)
      .join("\n\n");
    await ctx.reply(clip(diffText || "(empty diff)"));
  });

  bot.action(/^appr_ok:(.+)$/, async (ctx) => {
    if (!checkOwner(ctx.chat?.id)) return ctx.answerCbQuery();
    const id = ctx.match[1]!;
    const res = await callEngine<{
      applied?: boolean;
      errors?: string[];
      error?: string;
    }>({
      user,
      method: "POST",
      path: `/api/approvals/${encodeURIComponent(id)}/approve`,
      body: {},
    });
    if (res.status >= 400) {
      await ctx.answerCbQuery("Not found");
      await ctx.reply(`Failed to approve ${id}: ${res.data?.error ?? "Unknown error"}`);
      return;
    }
    await ctx.answerCbQuery(res.data?.applied ? "Applied!" : "Errors");
    await ctx.editMessageText(
      res.data?.applied
        ? `Approved & applied (${id}).`
        : `Approved with errors (${id}): ${(res.data?.errors ?? []).join("; ")}`,
    );
  });

  bot.action(/^appr_no:(.+)$/, async (ctx) => {
    if (!checkOwner(ctx.chat?.id)) return ctx.answerCbQuery();
    const id = ctx.match[1]!;
    await callEngine({
      user,
      method: "POST",
      path: `/api/approvals/${encodeURIComponent(id)}/reject`,
    });
    await ctx.answerCbQuery("Rejected");
    await ctx.editMessageText(`Rejected & discarded (${id}).`);
  });

  // 5. All GitHub Controls
  bot.command("gitstatus", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const { project } = await getActiveContext(user.id);
    const res = await callEngine<{ stdout: string; stderr: string }>({
      user,
      method: "GET",
      path: "/api/github/status",
      query: { cwd: project?.path },
    });
    await ctx.reply(clip(res.data?.stdout || res.data?.stderr || "(empty)"));
  });

  bot.command("gitdiff", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const staged = cmdArg(ctx.message.text, "gitdiff").toLowerCase() === "staged";
    const { project } = await getActiveContext(user.id);
    const res = await callEngine<{ stdout: string; stderr: string }>({
      user,
      method: "GET",
      path: "/api/github/diff",
      query: { cwd: project?.path, staged },
    });
    await ctx.reply(clip(res.data?.stdout || res.data?.stderr || "Working tree clean."));
  });

  bot.command("gitlog", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const raw = cmdArg(ctx.message.text, "gitlog");
    const limit = Number(raw) > 0 ? Math.min(Number(raw), 50) : 10;
    const { project } = await getActiveContext(user.id);
    const res = await callEngine<{ stdout: string; stderr: string }>({
      user,
      method: "GET",
      path: "/api/github/log",
      query: { cwd: project?.path, limit },
    });
    await ctx.reply(clip(res.data?.stdout || res.data?.stderr || "(no commits)"));
  });

  bot.command("issues", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const raw = cmdArg(ctx.message.text, "issues").toLowerCase();
    const state = raw === "closed" || raw === "all" ? raw : "open";
    const { project } = await getActiveContext(user.id);
    const res = await callEngine<{
      issues?: Array<{ number: number; title: string; author: string; url: string }>;
      error?: string;
    }>({
      user,
      method: "GET",
      path: "/api/github/issues",
      query: {
        cwd: project?.path,
        owner: project?.repoOwner,
        repo: project?.repoName,
        state,
      },
    });
    if (res.status >= 400) {
      await ctx.reply(`Error: ${res.data?.error ?? "Failed to fetch issues"}`);
      return;
    }
    const list = res.data?.issues ?? [];
    if (list.length === 0) return ctx.reply(`No ${state} issues.`);
    const text = list
      .map((i) => `#${i.number} ${i.title} (${i.author})\n${i.url}`)
      .join("\n\n");
    await ctx.reply(clip(text));
  });

  bot.command("prs", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const raw = cmdArg(ctx.message.text, "prs").toLowerCase();
    const state = raw === "closed" || raw === "all" ? raw : "open";
    const { project } = await getActiveContext(user.id);
    const res = await callEngine<{
      pullRequests?: Array<{
        number: number;
        title: string;
        head: string;
        base: string;
        url: string;
      }>;
      error?: string;
    }>({
      user,
      method: "GET",
      path: "/api/github/prs",
      query: {
        cwd: project?.path,
        owner: project?.repoOwner,
        repo: project?.repoName,
        state,
      },
    });
    if (res.status >= 400) {
      await ctx.reply(`Error: ${res.data?.error ?? "Failed to fetch PRs"}`);
      return;
    }
    const list = res.data?.pullRequests ?? [];
    if (list.length === 0) return ctx.reply(`No ${state} pull requests.`);
    const text = list
      .map((p) => `#${p.number} ${p.title}\n${p.head} -> ${p.base}\n${p.url}`)
      .join("\n\n");
    await ctx.reply(clip(text));
  });

  bot.command("gitbranch", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const branch = cmdArg(ctx.message.text, "gitbranch");
    if (!branch) return ctx.reply("Usage: /gitbranch <branch-name>");
    await ctx.reply(`Running GitHub Agent to create branch ${branch}...`);
    void runPrompt(ctx, `Create and checkout git branch "${branch}"`, "github").catch(
      (e) => ctx.reply(`Error: ${String(e)}`),
    );
  });

  bot.command("gitcommit", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const message = cmdArg(ctx.message.text, "gitcommit");
    if (!message) return ctx.reply("Usage: /gitcommit <commit-message>");
    await ctx.reply("Preparing git commit via GitHub Agent (dryRun first)...");
    void runPrompt(ctx, `Prepare a git commit with message: ${message}`, "github").catch(
      (e) => ctx.reply(`Error: ${String(e)}`),
    );
  });

  bot.command("gitpush", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const branch = cmdArg(ctx.message.text, "gitpush");
    await ctx.reply("Preparing git push via GitHub Agent (dryRun first)...");
    void runPrompt(
      ctx,
      `Prepare a git push${branch ? ` to branch ${branch}` : ""}`,
      "github",
    ).catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  bot.command("gh", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    await touchActive();
    const q = cmdArg(ctx.message.text, "gh");
    if (!q) return ctx.reply("Usage: /gh <GitHub or git task>");
    await ctx.reply("Running GitHub Agent...");
    void runPrompt(ctx, q, "github").catch((e) => ctx.reply(`Error: ${String(e)}`));
  });

  // Plain text message -> auto-route through Harness
  bot.on("text", async (ctx) => {
    if (!checkOwner(ctx.chat.id)) return;
    const text = ctx.message.text.trim();
    if (!text || text.startsWith("/")) return;
    await touchActive();
    await ctx.reply("Routing through Harness...");
    void runPrompt(ctx, text).catch((e) => ctx.reply(`Error: ${String(e)}`));
  });
}

export async function startTelegramBotForUser(
  userId: string,
  botToken: string,
  ownerChatId: string,
): Promise<{ botUsername: string }> {
  await stopTelegramBotForUser(userId);

  const user = await UserModel.findById(userId);
  if (!user) throw new Error("User not found");

  const bot = new Telegraf(botToken.trim());
  const me = await bot.telegram.getMe();
  registerUserBotHandlers(
    bot,
    { id: user.id, email: user.email },
    ownerChatId.trim(),
  );

  // Launch polling asynchronously without blocking HTTP response
  void bot.launch().catch(async (err) => {
    runningBots.delete(userId);
    await TelegramConfigModel.updateOne(
      { userId },
      { $set: { enabled: false, lastError: String(err) } },
    ).catch(() => undefined);
  });

  runningBots.set(userId, {
    userId,
    ownerChatId: ownerChatId.trim(),
    botUsername: me.username ?? "inspectra_bot",
    bot,
    startedAt: new Date(),
  });

  // Best-effort welcome ping to owner
  await bot.telegram
    .sendMessage(ownerChatId.trim(), "Inspectra Telegram Mode is now active. Send /help for commands.")
    .catch(() => undefined);

  return { botUsername: me.username ?? "inspectra_bot" };
}

export async function stopTelegramBotForUser(userId: string): Promise<boolean> {
  const existing = runningBots.get(userId);
  if (!existing) return false;
  try {
    existing.bot.stop("manual-stop");
  } catch {
    // Ignore stop errors
  }
  runningBots.delete(userId);
  return true;
}

export function getTelegramBotStatus(userId: string): {
  running: boolean;
  botUsername: string | null;
  ownerChatId: string | null;
  startedAt: string | null;
} {
  const active = runningBots.get(userId);
  if (!active) {
    return {
      running: false,
      botUsername: null,
      ownerChatId: null,
      startedAt: null,
    };
  }
  return {
    running: true,
    botUsername: active.botUsername,
    ownerChatId: active.ownerChatId,
    startedAt: active.startedAt.toISOString(),
  };
}

export async function restoreEnabledTelegramBots(): Promise<void> {
  const configs = await TelegramConfigModel.find({ enabled: true }).select(
    "+encryptedBotToken +iv +authTag",
  );
  for (const cfg of configs) {
    try {
      const token = decryptSecret({
        ciphertext: cfg.encryptedBotToken,
        iv: cfg.iv,
        authTag: cfg.authTag,
      });
      await startTelegramBotForUser(String(cfg.userId), token, cfg.ownerChatId);
    } catch (err) {
      await TelegramConfigModel.updateOne(
        { _id: cfg._id },
        { $set: { enabled: false, lastError: String(err) } },
      );
    }
  }
}

export async function stopAllTelegramBots(): Promise<void> {
  for (const userId of [...runningBots.keys()]) {
    await stopTelegramBotForUser(userId);
  }
}
