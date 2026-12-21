import fs from "node:fs";
import path from "node:path";
import { tool } from "ai";
import { z } from "zod";

export type TodoStatus = "pending" | "in_progress" | "completed" | "blocked";

export interface TodoItem {
  id: string;
  title: string;
  status: TodoStatus;
  notes?: string;
}

export interface TodoListState {
  chatId: string;
  goal?: string;
  items: TodoItem[];
  updatedAt: string;
}

const memoryStore = new Map<string, TodoListState>();

function todoFilePath(chatId: string): string {
  const safe = chatId.replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0, 80) || "default";
  return path.resolve(process.cwd(), ".inspectra-state", "todos", `${safe}.json`);
}

export function getTodoState(chatId: string): TodoListState {
  const cached = memoryStore.get(chatId);
  if (cached) return cached;

  const file = todoFilePath(chatId);
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as TodoListState;
      memoryStore.set(chatId, parsed);
      return parsed;
    } catch {
      // Fall through to empty state
    }
  }

  return {
    chatId,
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveTodoState(state: TodoListState): TodoListState {
  const updated: TodoListState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  memoryStore.set(state.chatId, updated);
  try {
    const file = todoFilePath(state.chatId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(updated, null, 2), "utf8");
  } catch {
    // Keep in-memory state even if disk write fails
  }
  return updated;
}

export function formatTodoForContext(chatId: string): string {
  const state = getTodoState(chatId);
  if (state.items.length === 0) return "";
  const lines = state.items.map(
    (item) => `- [${item.status}] ${item.id}: ${item.title}${item.notes ? ` (${item.notes})` : ""}`,
  );
  return `Persisted TODO List (${state.items.length} item(s)):\n${lines.join("\n")}`;
}

export function createTodoTools(
  chatId: string,
  onUpdate?: (state: TodoListState) => void,
) {
  return {
    todo_read: tool({
      description: "Read the persistent TODO/task list for this chat session.",
      inputSchema: z.object({}),
      execute: async () => JSON.stringify(getTodoState(chatId), null, 2),
    }),
    todo_write: tool({
      description:
        "Create or replace the persistent TODO plan for a multi-step task. Call this before starting complex edits.",
      inputSchema: z.object({
        goal: z.string().optional(),
        items: z
          .array(
            z.object({
              id: z.string().min(1),
              title: z.string().min(1),
              status: z.enum(["pending", "in_progress", "completed", "blocked"]),
              notes: z.string().optional(),
            }),
          )
          .min(1)
          .max(30),
      }),
      execute: async ({ goal, items }) => {
        const next = saveTodoState({
          chatId,
          goal: goal ?? getTodoState(chatId).goal,
          items,
          updatedAt: new Date().toISOString(),
        });
        onUpdate?.(next);
        return JSON.stringify({ ok: true, state: next }, null, 2);
      },
    }),
    todo_update: tool({
      description: "Update the status or notes of one TODO item by id.",
      inputSchema: z.object({
        id: z.string().min(1),
        status: z.enum(["pending", "in_progress", "completed", "blocked"]),
        notes: z.string().optional(),
      }),
      execute: async ({ id, status, notes }) => {
        const current = getTodoState(chatId);
        const found = current.items.find((i) => i.id === id);
        if (!found) {
          return JSON.stringify({
            ok: false,
            error: `TODO item not found: ${id}`,
          });
        }
        const items = current.items.map((item) =>
          item.id === id
            ? { ...item, status, ...(notes !== undefined ? { notes } : {}) }
            : item,
        );
        const next = saveTodoState({ ...current, items });
        onUpdate?.(next);
        return JSON.stringify({ ok: true, state: next }, null, 2);
      },
    }),
  };
}
