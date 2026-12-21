import { tool } from "ai";
import { z } from "zod";
import type { ToolExecutor } from "./tool-executor";
import { formatLineNumbered, formatToolError, truncateHeadTail } from "./harness-core/output-hygiene";
import { applyTargetedEdit } from "./harness-core/patch-edit";

export async function createAgentTools(executor: ToolExecutor) {
  return {
    read_file: tool({
      description:
        "Read a file relative to the codebase root with line numbers and optional startLine/endLine range.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Relative path to the file"),
        startLine: z.number().int().positive().optional(),
        endLine: z.number().int().positive().optional(),
      }),
      execute: async ({ path: p, startLine, endLine }) => {
        try {
          const content = executor.readFile(p);
          return JSON.stringify(
            { ok: true, ...formatLineNumbered(p, content, { startLine, endLine }) },
            null,
            2,
          );
        } catch (err) {
          return formatToolError("read_file", err);
        }
      },
    }),
    create_file: tool({
      description: "Stage creation of a new file relative to the codebase root.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Relative path to the new file"),
        content: z.string().describe("Full file content"),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, content, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            path: p,
            bytes: Buffer.byteLength(content, "utf8"),
          });
        }
        try {
          return executor.createFile(p, content);
        } catch (err) {
          return formatToolError("create_file", err);
        }
      },
    }),
    edit_file: tool({
      description:
        "Stage a targeted str_replace edit on an existing file (preferred over full-file overwrite).",
      inputSchema: z.object({
        path: z.string().min(1),
        oldText: z.string().min(1),
        newText: z.string(),
        replaceAll: z.boolean().optional().default(false),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, oldText, newText, replaceAll, dryRun }) => {
        try {
          const before = executor.getEffectiveText(p);
          if (before === undefined) {
            throw new Error(`edit_file: file not found: ${p}`);
          }
          const patched = applyTargetedEdit(p, before, oldText, newText, replaceAll);
          if (dryRun) {
            return JSON.stringify({
              ok: true,
              dryRun: true,
              path: p,
              replacements: patched.replacements,
              diff: truncateHeadTail(patched.diff, { maxLines: 120 }).text,
            });
          }
          executor.modifyFile(p, patched.updated);
          return JSON.stringify({
            ok: true,
            path: p,
            replacements: patched.replacements,
            diff: truncateHeadTail(patched.diff, { maxLines: 120 }).text,
          });
        } catch (err) {
          return formatToolError("edit_file", err);
        }
      },
    }),
    delete_file: tool({
      description: "Stage deletion of an existing file relative to the codebase root.",
      inputSchema: z.object({
        path: z.string().min(1),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({ ok: true, dryRun: true, path: p });
        }
        try {
          return executor.deleteFile(p);
        } catch (err) {
          return formatToolError("delete_file", err);
        }
      },
    }),
    create_folder: tool({
      description: "Stage creation of a directory tree (pending approval).",
      inputSchema: z.object({
        path: z.string().min(1).describe("Relative directory path"),
      }),
      execute: async ({ path: p }) => executor.createFolder(p),
    }),
    list_files: tool({
      description: "List files and directories under a path.",
      inputSchema: z.object({
        path: z.string().default("."),
        recursive: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, recursive }) =>
        truncateHeadTail(executor.listFiles(p, recursive), { maxLines: 200 }).text,
    }),
    search_files: tool({
      description:
        'Find files matching a glob pattern (e.g. "*.ts", "**/*.md"). Optional content substring filter.',
      inputSchema: z.object({
        root: z.string().default(".").describe("Directory to search, relative to root"),
        pattern: z.string().min(1).describe("Glob-like pattern using * and **"),
        content_contains: z.string().optional(),
      }),
      execute: async ({ root, pattern, content_contains }) =>
        truncateHeadTail(executor.searchFiles(root, pattern, content_contains), {
          maxLines: 150,
        }).text,
    }),
    analyze_codebase: tool({
      description: "Summarize structure: file counts, size, extensions. Read-only.",
      inputSchema: z.object({
        path: z.string().default("."),
      }),
      execute: async ({ path: p }) => executor.analyzeCodebase(p),
    }),
    execute_shell: tool({
      description:
        "Queue a shell command to run in the workspace after user approval. Defaults to dryRun=false.",
      inputSchema: z.object({
        command: z.string().min(1).describe("Single command; runs with shell: true"),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ command, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({ ok: true, dryRun: true, command });
        }
        try {
          return executor.queueShell(command);
        } catch (err) {
          return formatToolError("execute_shell", err, { command });
        }
      },
    }),
    list_skills: tool({
      description:
        "List absolute paths to SKILL.md files under configured skill directories.",
      inputSchema: z.object({}),
      execute: async () => executor.listSkills(),
    }),
    read_skill: tool({
      description: "Read a SKILL.md file returned by list_skills.",
      inputSchema: z.object({
        path: z.string().min(1),
      }),
      execute: async ({ path: p }) =>
        truncateHeadTail(executor.readSkill(p), { maxLines: 250 }).text,
    }),
  };
}
