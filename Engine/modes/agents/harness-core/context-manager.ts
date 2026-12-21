import fs from "node:fs";
import path from "node:path";
import { truncateHeadTail } from "./output-hygiene";

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
  mode?: string;
}

export interface ContextLayers {
  /** Layer A: Static identity, tool specs, verification prompt, AGENTS.md memory */
  system: string;
  /** Layer B: Persisted scratchpad / TODO list & pinned facts */
  workingMemory: string;
  /** Layer C: Turn-by-turn conversation history (compacted when over threshold) */
  conversationHistory: string;
  /** Layer D: On-demand retrieved snippets (not preloaded) */
  retrievedContent: string;
}

export interface CompactionStats {
  triggered: boolean;
  tokensBefore: number;
  tokensAfter: number;
  thresholdTokens: number;
  compactedTurns: number;
  keptTurns: number;
}

export interface BuiltContext {
  layers: ContextLayers;
  systemPrompt: string;
  userPrompt: string;
  compaction: CompactionStats;
  agentsMdLoaded: boolean;
}

/** Simple deterministic token estimate (~4 chars/token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Loads lightweight project memory (`AGENTS.md` or `CLAUDE.md`) from the
 * workspace root (walking up one level if needed, e.g. Engine -> Inspectra).
 */
export function loadProjectMemory(codebasePath: string): {
  content: string;
  filePath: string | null;
} {
  const candidates = ["AGENTS.md", "CLAUDE.md"];
  const dirs = [path.resolve(codebasePath), path.resolve(codebasePath, "..")];

  for (const dir of dirs) {
    for (const file of candidates) {
      const full = path.join(dir, file);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        try {
          const raw = fs.readFileSync(full, "utf8");
          const trunc = truncateHeadTail(raw, { maxLines: 120, maxChars: 4_500 });
          return { content: trunc.text, filePath: full };
        } catch {
          return { content: "", filePath: null };
        }
      }
    }
  }
  return { content: "", filePath: null };
}

function summarizeOlderTurns(turns: ConversationTurn[]): string {
  if (turns.length === 0) return "";
  const bullets: string[] = [];
  for (const t of turns) {
    const firstLine = (t.content.split(/\r?\n/).find((l) => l.trim()) ?? "")
      .trim()
      .slice(0, 180);
    const prefix = t.role === "user" ? "User asked" : `Assistant (${t.mode ?? "reply"})`;
    if (firstLine) bullets.push(`- ${prefix}: ${firstLine}`);
  }
  return `Compacted history summary (${turns.length} earlier turn(s)):\n${bullets.join("\n")}`;
}

export interface BuildContextOptions {
  baseInstructions: string;
  codebasePath: string;
  currentGoal: string;
  pinnedFacts?: string[];
  workingMemory?: string;
  history?: ConversationTurn[];
  retrievedSnippets?: Array<{ source: string; content: string }>;
  contextWindowTokens?: number;
  compactionThreshold?: number;
  keepRecentTurns?: number;
  chatId?: string;
}

export function buildLayeredContext(opts: BuildContextOptions): BuiltContext {
  const contextWindowTokens =
    opts.contextWindowTokens ?? Number(process.env.CONTEXT_WINDOW_TOKENS ?? 32_000);
  const compactionThreshold =
    opts.compactionThreshold ?? Number(process.env.CONTEXT_COMPACTION_THRESHOLD ?? 0.7);
  const thresholdTokens = Math.floor(contextWindowTokens * compactionThreshold);
  const keepRecentTurns = opts.keepRecentTurns ?? 6;

  // Layer A — System & project memory
  const memory = loadProjectMemory(opts.codebasePath);
  const verificationRules = [
    "Harness workflow rules:",
    "- Prefer targeted edits (sandbox_edit_file) over full-file overwrites.",
    "- For multi-step tasks, read/write the persistent TODO plan (todo_write/todo_update) and keep it updated.",
    "- Before declaring a coding task complete, verify changes (run relevant typecheck/test/lint or review sandbox_diff).",
    "- Report exact file paths, exit codes, and any errors concisely.",
  ].join("\n");

  const systemParts = [opts.baseInstructions, verificationRules];
  if (memory.content) {
    systemParts.push(
      `Project Memory (${path.basename(memory.filePath ?? "AGENTS.md")}):\n${memory.content}`,
    );
  }
  const system = systemParts.join("\n\n");

  // Layer B — Working memory (pinned facts + persisted TODO scratchpad)
  const workingParts: string[] = [];
  if (opts.pinnedFacts && opts.pinnedFacts.length > 0) {
    workingParts.push(
      `Pinned Facts:\n${opts.pinnedFacts.map((f) => `- ${f}`).join("\n")}`,
    );
  }
  if (opts.workingMemory?.trim()) {
    workingParts.push(opts.workingMemory.trim());
  }
  const workingMemory = workingParts.join("\n\n");

  // Layer D — Retrieved content (on-demand only)
  const retrievedContent = (opts.retrievedSnippets ?? [])
    .map((s) => `### ${s.source}\n${truncateHeadTail(s.content, { maxLines: 100, maxChars: 4_000 }).text}`)
    .join("\n\n");

  // Layer C — Conversation history with 70% threshold compaction
  const history = opts.history ?? [];
  const rawHistoryText = history
    .map((t) => `${t.role === "user" ? "User" : `Assistant (${t.mode ?? "reply"})`}: ${t.content}`)
    .join("\n\n");

  const tokensBefore = estimateTokens(
    [system, workingMemory, rawHistoryText, retrievedContent, opts.currentGoal].join("\n\n"),
  );

  let conversationHistory = rawHistoryText;
  let triggered = false;
  let compactedTurns = 0;
  let keptTurns = history.length;

  if (tokensBefore > thresholdTokens && history.length > keepRecentTurns) {
    triggered = true;
    const older = history.slice(0, history.length - keepRecentTurns);
    const recent = history.slice(history.length - keepRecentTurns);
    compactedTurns = older.length;
    keptTurns = recent.length;

    const summary = summarizeOlderTurns(older);
    const recentText = recent
      .map((t) => `${t.role === "user" ? "User" : `Assistant (${t.mode ?? "reply"})`}: ${truncateHeadTail(t.content, { maxLines: 60, maxChars: 2_500 }).text}`)
      .join("\n\n");

    conversationHistory = `${summary}\n\nRecent turns:\n${recentText}`;
  }

  const promptSections: string[] = [];
  if (workingMemory) promptSections.push(`## Working Memory\n${workingMemory}`);
  if (conversationHistory) promptSections.push(`## Conversation History\n${conversationHistory}`);
  if (retrievedContent) promptSections.push(`## Retrieved Context\n${retrievedContent}`);
  promptSections.push(`## Current User Request\n${opts.currentGoal.trim()}`);

  const userPrompt = promptSections.join("\n\n");
  const tokensAfter = estimateTokens(`${system}\n\n${userPrompt}`);

  const compaction: CompactionStats = {
    triggered,
    tokensBefore,
    tokensAfter,
    thresholdTokens,
    compactedTurns,
    keptTurns,
  };

  if (triggered || process.env.DEBUG_CONTEXT === "true") {
    logContextDebug(opts.chatId ?? "ephemeral", system, userPrompt, compaction);
  }

  return {
    layers: { system, workingMemory, conversationHistory, retrievedContent },
    systemPrompt: system,
    userPrompt,
    compaction,
    agentsMdLoaded: Boolean(memory.content),
  };
}

function logContextDebug(
  chatId: string,
  systemPrompt: string,
  userPrompt: string,
  compaction: CompactionStats,
): void {
  if (compaction.triggered) {
    console.info(
      `[context-manager] Compacted chat=${chatId}: ${compaction.compactedTurns} turns summarized, tokens ${compaction.tokensBefore} -> ${compaction.tokensAfter} (threshold ${compaction.thresholdTokens})`,
    );
  }
  if (process.env.DEBUG_CONTEXT === "true") {
    try {
      const dir = path.resolve(process.cwd(), ".inspectra-state", "debug-context");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${chatId.replace(/[^a-zA-Z0-9_.-]/g, "-")}-${Date.now()}.json`);
      fs.writeFileSync(
        file,
        JSON.stringify(
          { timestamp: new Date().toISOString(), chatId, compaction, systemPrompt, userPrompt },
          null,
          2,
        ),
        "utf8",
      );
    } catch {
      // Never break execution on debug logging failure
    }
  }
}
