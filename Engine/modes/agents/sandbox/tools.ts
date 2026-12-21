import { tool } from "ai";
import { z } from "zod";
import type { SandboxManager } from "./manager";

export function createSandboxTools(sandbox: SandboxManager) {
  return {
    sandbox_exec: tool({
      description:
        "Execute a shell command inside the isolated sandbox directory (safe to run tests, builds, linters, scripts).",
      inputSchema: z.object({
        command: z.string().describe("Shell command to run inside the sandbox"),
        timeoutMs: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Optional timeout in milliseconds"),
      }),
      execute: async ({ command, timeoutMs }) => {
        const res = sandbox.exec(command, timeoutMs);
        return JSON.stringify(res, null, 2);
      },
    }),
    sandbox_read_file: tool({
      description: "Read a file inside the sandbox directory.",
      inputSchema: z.object({
        path: z.string().describe("Path relative to sandbox root"),
      }),
      execute: async ({ path: p }) => sandbox.readFile(p),
    }),
    sandbox_write_file: tool({
      description:
        "Create or overwrite a file directly inside the isolated sandbox (does not affect the real workspace until approved).",
      inputSchema: z.object({
        path: z.string().describe("Path relative to sandbox root"),
        content: z.string().describe("Full file content"),
      }),
      execute: async ({ path: p, content }) => sandbox.writeFile(p, content),
    }),
    sandbox_delete_file: tool({
      description: "Delete a file inside the isolated sandbox.",
      inputSchema: z.object({
        path: z.string().describe("Path relative to sandbox root"),
      }),
      execute: async ({ path: p }) => sandbox.deleteFile(p),
    }),
    sandbox_list_files: tool({
      description: "List files and directories inside the sandbox.",
      inputSchema: z.object({
        path: z.string().default("."),
        recursive: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, recursive }) => sandbox.listFiles(p, recursive),
    }),
    sandbox_diff: tool({
      description:
        "Show the unified diff of all changes made inside the sandbox compared to the original workspace.",
      inputSchema: z.object({}),
      execute: async () => sandbox.formatDiff(),
    }),
    sandbox_reset: tool({
      description:
        "Reset the sandbox back to a clean copy of the original workspace.",
      inputSchema: z.object({}),
      execute: async () => {
        sandbox.reset();
        return "Sandbox reset to original workspace snapshot.";
      },
    }),
  };
}
