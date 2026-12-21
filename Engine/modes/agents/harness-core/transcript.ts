import fs from "node:fs";
import path from "node:path";

export interface TranscriptEvent {
  timestamp: string;
  chatId: string;
  type:
    | "route"
    | "context"
    | "tool_call"
    | "tool_result"
    | "todo_update"
    | "verification"
    | "diff"
    | "message"
    | "error"
    | "done";
  payload: unknown;
}

function transcriptPath(chatId: string): string {
  const safe = chatId.replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0, 80) || "default";
  return path.resolve(process.cwd(), ".inspectra-state", "transcripts", `${safe}.jsonl`);
}

export function appendTranscript(
  chatId: string,
  type: TranscriptEvent["type"],
  payload: unknown,
): TranscriptEvent {
  const event: TranscriptEvent = {
    timestamp: new Date().toISOString(),
    chatId,
    type,
    payload,
  };
  try {
    const file = transcriptPath(chatId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(event)}\n`, "utf8");
  } catch {
    // Non-fatal: never interrupt agent execution if transcript write fails
  }
  return event;
}

export function readTranscript(chatId: string, limit: number = 200): TranscriptEvent[] {
  const file = transcriptPath(chatId);
  if (!fs.existsSync(file)) return [];
  try {
    const lines = fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter(Boolean);
    return lines
      .slice(-Math.max(1, limit))
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as TranscriptEvent];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}
