import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { ChatModel } from "../models/Chat.ts";
import { MessageModel } from "../models/Message.ts";
import { ProjectModel } from "../models/Project.ts";
import { UserKeyModel } from "../models/UserKey.ts";
import { callEngine } from "../services/engineProxy.ts";
import { decryptSecret } from "../utils/crypto.ts";

const createChatSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  projectId: z.string().optional(),
});

const byokConfigSchema = z.object({
  provider: z.enum(["openrouter", "openai", "anthropic", "google", "custom"]),
  model: z.string().min(1),
  apiKey: z.string().min(1),
  baseUrl: z.string().url().optional(),
});

const sendMessageSchema = z.object({
  query: z.string().min(1),
  overrideMode: z.enum(["ask", "plan", "sandbox", "github"]).optional(),
  autoApply: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
  byokKeyId: z.string().optional(),
  byokConfig: byokConfigSchema.optional(),
});

async function resolveByokForUser(
  userId: string,
  parsed: z.infer<typeof sendMessageSchema>,
) {
  // 1. Local browser key sent directly per-request (never persisted in MongoDB)
  if (parsed.byokConfig) {
    return parsed.byokConfig;
  }

  // 2. Specific encrypted MongoDB key OR user's default encrypted key
  const filter = parsed.byokKeyId
    ? { _id: parsed.byokKeyId, userId }
    : { userId, isDefault: true };

  const keyDoc = await UserKeyModel.findOne(filter).select(
    "+encryptedKey +iv +authTag",
  );
  if (!keyDoc) return undefined;

  const apiKey = decryptSecret({
    ciphertext: keyDoc.encryptedKey,
    iv: keyDoc.iv,
    authTag: keyDoc.authTag,
  });

  keyDoc.lastUsedAt = new Date();
  await keyDoc.save();

  return {
    provider: keyDoc.provider,
    model: keyDoc.model,
    apiKey,
    ...(keyDoc.baseUrl ? { baseUrl: keyDoc.baseUrl } : {}),
  };
}

export const chatsRouter = Router();
chatsRouter.use(requireAuth);

// List chats for the user (optionally filtered by projectId)
chatsRouter.get("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const filter: Record<string, unknown> = { userId: req.user!.sub };
    if (typeof req.query.projectId === "string" && req.query.projectId) {
      filter.projectId = req.query.projectId;
    }
    const chats = await ChatModel.find(filter).sort({ updatedAt: -1 });
    res.json({ chats });
  } catch (err) {
    next(err);
  }
});

// Create a new chat
chatsRouter.post("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createChatSchema.parse(req.body);
    let projectId: string | undefined;
    if (parsed.projectId) {
      const project = await ProjectModel.findOne({
        _id: parsed.projectId,
        userId: req.user!.sub,
      });
      if (!project) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      projectId = project.id;
    }

    const chat = await ChatModel.create({
      userId: req.user!.sub,
      projectId,
      title: parsed.title ?? "New Chat",
    });
    res.status(201).json({ chat });
  } catch (err) {
    next(err);
  }
});

// Get chat with messages
chatsRouter.get("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const chat = await ChatModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!chat) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }
    const messages = await MessageModel.find({
      chatId: chat._id,
      userId: req.user!.sub,
    }).sort({ createdAt: 1 });
    res.json({ chat, messages });
  } catch (err) {
    next(err);
  }
});

// Send a query in a chat -> stores query, proxies to Engine /api/harness with Engine JWT, stores response
chatsRouter.post("/:id/messages", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = sendMessageSchema.parse(req.body);
    const chat = await ChatModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!chat) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }

    let codebasePath: string | undefined;
    if (chat.projectId) {
      const project = await ProjectModel.findOne({
        _id: chat.projectId,
        userId: req.user!.sub,
      });
      if (project) {
        codebasePath = project.path;
        project.lastOpenedAt = new Date();
        await project.save();
      }
    }

    const recentMessages = await MessageModel.find({
      chatId: chat._id,
      userId: req.user!.sub,
    })
      .sort({ createdAt: -1 })
      .limit(24);
    const history = recentMessages
      .reverse()
      .map((m) => ({
        role: m.role,
        content: m.content,
        mode: m.mode,
      }));

    const userMessage = await MessageModel.create({
      chatId: chat._id,
      userId: req.user!.sub,
      projectId: chat.projectId,
      role: "user",
      content: parsed.query,
    });

    const byok = await resolveByokForUser(req.user!.sub, parsed);

    const engineRes = await callEngine<Record<string, any>>({
      user: { id: req.user!.sub, email: req.user!.email },
      method: "POST",
      path: "/api/harness",
      body: {
        query: parsed.query,
        codebasePath,
        chatId: chat.id,
        overrideMode: parsed.overrideMode,
        autoApply: parsed.autoApply,
        maxSteps: parsed.maxSteps,
        history,
        ...(byok ? { byok } : {}),
      },
    });

    if (engineRes.status >= 400) {
      res.status(engineRes.status).json({
        userMessage,
        error: engineRes.data?.error ?? "Engine request failed",
        details: engineRes.data,
      });
      return;
    }

    const data = engineRes.data ?? {};
    const assistantMessage = await MessageModel.create({
      chatId: chat._id,
      userId: req.user!.sub,
      projectId: chat.projectId,
      role: "assistant",
      content: String(data.summary ?? ""),
      mode: data.decision?.mode,
      routeDecision: data.decision,
      sandboxId: data.sandboxId,
      approvalId: data.approval?.id,
      changes: Array.isArray(data.changes) ? data.changes : undefined,
      metadata: {
        plan: data.plan,
        applied: data.applied,
        errors: data.errors,
        runtime: data.runtime,
        containerName: data.containerName,
        verification: data.verification,
        compaction: data.compaction,
        todos: data.todos,
      },
    });

    if (chat.title === "New Chat") {
      chat.title = parsed.query.slice(0, 60);
    }
    if (data.decision?.mode) {
      chat.lastMode = data.decision.mode;
    }
    await chat.save();

    res.status(201).json({
      chat,
      userMessage,
      assistantMessage,
      engineResponse: data,
    });
  } catch (err) {
    next(err);
  }
});

// Read persistent TODO state for a chat
chatsRouter.get("/:id/todos", async (req: AuthenticatedRequest, res, next) => {
  try {
    const chat = await ChatModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!chat) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }
    const engineRes = await callEngine({
      user: { id: req.user!.sub, email: req.user!.email },
      method: "GET",
      path: `/api/todos/${encodeURIComponent(chat.id)}`,
    });
    res.status(engineRes.status).json(engineRes.data);
  } catch (err) {
    next(err);
  }
});

// Read session transcript events for a chat
chatsRouter.get("/:id/transcript", async (req: AuthenticatedRequest, res, next) => {
  try {
    const chat = await ChatModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!chat) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }
    const engineRes = await callEngine({
      user: { id: req.user!.sub, email: req.user!.email },
      method: "GET",
      path: `/api/transcripts/${encodeURIComponent(chat.id)}`,
    });
    res.status(engineRes.status).json(engineRes.data);
  } catch (err) {
    next(err);
  }
});

// Delete chat and its messages
chatsRouter.delete("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const chat = await ChatModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!chat) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }
    await MessageModel.deleteMany({ chatId: chat._id, userId: req.user!.sub });
    // Best-effort cleanup of the 1-to-1 sandbox/container for this chat
    void callEngine({
      user: { id: req.user!.sub, email: req.user!.email },
      method: "DELETE",
      path: `/api/sandboxes/${encodeURIComponent(chat.id)}`,
    }).catch(() => undefined);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
