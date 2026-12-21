import fs from "node:fs";
import path from "node:path";
import { tool } from "ai";
import { z } from "zod";
import {
  SeenContentCache,
  formatLineNumbered,
  formatToolError,
  truncateHeadTail,
} from "../harness-core/output-hygiene";
import { applyTargetedEdit } from "../harness-core/patch-edit";
import type { SandboxManager } from "./manager";

export interface SandboxToolOptions {
  seenCache?: SeenContentCache;
  onToolEvent?: (event: {
    tool: string;
    phase: "start" | "end";
    summary?: string;
    error?: string;
  }) => void;
  onCodeModified?: (filePath: string) => void | Promise<void>;
}

export function createSandboxTools(
  sandbox: SandboxManager,
  options: SandboxToolOptions = {},
) {
  const seenCache = options.seenCache ?? new SeenContentCache();

  const searchInSandbox = (
    rootRel: string,
    pattern: string,
    contentContains?: string,
    maxResults: number = 50,
  ) => {
    const rootAbs = sandbox.resolveSafe(rootRel);
    if (!fs.existsSync(rootAbs)) {
      throw new Error(`Search root not found in sandbox: ${rootRel}`);
    }
    const escaped = pattern
      .replace(/\\/g, "/")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "§§")
      .replace(/\*/g, "[^/\\\\]*")
      .replace(/§§/g, ".*")
      .replace(/\?/g, ".");
    const re = new RegExp(`^${escaped}$`, "i");

    const matches: Array<{ path: string; line?: number; snippet?: string }> = [];
    const walk = (dir: string) => {
      if (matches.length >= maxResults) return;
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (matches.length >= maxResults) return;
        const full = path.join(dir, ent.name);
        const rel = path.relative(sandbox.path, full).split(path.sep).join("/");
        if (
          rel.includes("node_modules") ||
          rel.startsWith(".git") ||
          ent.name.startsWith(".env")
        ) {
          continue;
        }
        if (ent.isDirectory()) {
          walk(full);
        } else if (re.test(rel) || re.test(ent.name)) {
          if (contentContains) {
            try {
              const raw = fs.readFileSync(full, "utf8");
              const lines = raw.split(/\r?\n/);
              for (let i = 0; i < lines.length; i++) {
                if (lines[i]?.includes(contentContains)) {
                  matches.push({
                    path: rel,
                    line: i + 1,
                    snippet: (lines[i] ?? "").trim().slice(0, 140),
                  });
                  if (matches.length >= maxResults) return;
                }
              }
            } catch {
              // Skip binary/unreadable files
            }
          } else {
            matches.push({ path: rel });
          }
        }
      }
    };

    if (fs.statSync(rootAbs).isDirectory()) walk(rootAbs);
    return { totalReturned: matches.length, maxResults, matches };
  };

  return {
    sandbox_read_file: tool({
      description:
        "Read a file inside the isolated sandbox with line numbers. Supports optional startLine/endLine ranges and deduplicates identical re-reads in the same session.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Path relative to sandbox root"),
        startLine: z.number().int().positive().optional(),
        endLine: z.number().int().positive().optional(),
        force: z
          .boolean()
          .optional()
          .default(false)
          .describe("Set true to bypass session deduplication"),
      }),
      execute: async ({ path: p, startLine, endLine, force }) => {
        try {
          const content = sandbox.readFile(p);
          const cacheKey = `${p}:${startLine ?? 1}:${endLine ?? "end"}`;
          const numbered = formatLineNumbered(p, content, { startLine, endLine });

          if (!force) {
            const check = seenCache.checkAndRecord(cacheKey, numbered.text);
            if (check.duplicate) {
              return JSON.stringify({
                ok: true,
                path: p,
                unchanged: true,
                hash: check.hash,
                totalLines: numbered.totalLines,
                note: `Already shown unchanged in this session (read #${check.previousReads + 1}). Pass force: true if you need the full text again.`,
              });
            }
          }

          return JSON.stringify({ ok: true, ...numbered }, null, 2);
        } catch (err) {
          return formatToolError("sandbox_read_file", err);
        }
      },
    }),

    sandbox_edit_file: tool({
      description:
        "Apply a targeted string-replacement edit inside the sandbox (preferred over full-file overwrite). Fails cleanly if oldText is missing or ambiguous.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Path relative to sandbox root"),
        oldText: z.string().min(1).describe("Exact existing snippet to replace"),
        newText: z.string().describe("Replacement snippet"),
        replaceAll: z.boolean().optional().default(false),
        dryRun: z
          .boolean()
          .optional()
          .default(false)
          .describe("Preview unified diff without writing to sandbox"),
      }),
      execute: async ({ path: p, oldText, newText, replaceAll, dryRun }) => {
        try {
          const original = sandbox.readFile(p);
          const result = applyTargetedEdit(p, original, oldText, newText, replaceAll);

          if (dryRun) {
            return JSON.stringify(
              {
                ok: true,
                dryRun: true,
                path: p,
                replacements: result.replacements,
                diff: truncateHeadTail(result.diff, { maxLines: 120 }).text,
              },
              null,
              2,
            );
          }

          sandbox.writeFile(p, result.updated);
          seenCache.invalidate(p);
          await options.onCodeModified?.(p);

          return JSON.stringify(
            {
              ok: true,
              path: p,
              replacements: result.replacements,
              diff: truncateHeadTail(result.diff, { maxLines: 120 }).text,
            },
            null,
            2,
          );
        } catch (err) {
          return formatToolError("sandbox_edit_file", err);
        }
      },
    }),

    sandbox_write_file: tool({
      description:
        "Create a new file (or explicitly overwrite when overwrite=true) inside the isolated sandbox. Prefer sandbox_edit_file for modifying existing files.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Path relative to sandbox root"),
        content: z.string().describe("Full file content"),
        overwrite: z.boolean().optional().default(false),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, content, overwrite, dryRun }) => {
        try {
          const abs = sandbox.resolveSafe(p);
          const exists = fs.existsSync(abs);
          if (exists && !overwrite) {
            return formatToolError(
              "sandbox_write_file",
              new Error(
                `File already exists: ${p}. Use sandbox_edit_file for targeted edits or pass overwrite: true.`,
              ),
            );
          }
          if (dryRun) {
            return JSON.stringify({
              ok: true,
              dryRun: true,
              path: p,
              action: exists ? "overwrite" : "create",
              bytes: Buffer.byteLength(content, "utf8"),
            });
          }
          const msg = sandbox.writeFile(p, content);
          seenCache.invalidate(p);
          await options.onCodeModified?.(p);
          return JSON.stringify({ ok: true, message: msg });
        } catch (err) {
          return formatToolError("sandbox_write_file", err);
        }
      },
    }),

    sandbox_delete_file: tool({
      description:
        "Delete a file inside the isolated sandbox. Supports dryRun preview before deleting.",
      inputSchema: z.object({
        path: z.string().min(1).describe("Path relative to sandbox root"),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, dryRun }) => {
        try {
          if (dryRun) {
            const abs = sandbox.resolveSafe(p);
            return JSON.stringify({
              ok: true,
              dryRun: true,
              path: p,
              exists: fs.existsSync(abs),
            });
          }
          const msg = sandbox.deleteFile(p);
          seenCache.invalidate(p);
          await options.onCodeModified?.(p);
          return JSON.stringify({ ok: true, message: msg });
        } catch (err) {
          return formatToolError("sandbox_delete_file", err);
        }
      },
    }),

    sandbox_list_files: tool({
      description: "List files and directories inside the sandbox.",
      inputSchema: z.object({
        path: z.string().default("."),
        recursive: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, recursive }) => {
        try {
          const out = sandbox.listFiles(p, recursive);
          const trunc = truncateHeadTail(out, { maxLines: 200, maxChars: 10_000 });
          return JSON.stringify({
            ok: true,
            path: p,
            truncated: trunc.truncated,
            omittedLines: trunc.omittedLines,
            entries: trunc.text,
          });
        } catch (err) {
          return formatToolError("sandbox_list_files", err);
        }
      },
    }),

    sandbox_search_files: tool({
      description:
        'Search files in the sandbox by glob pattern (e.g. "*.ts", "**/*.tsx") with optional content substring filter.',
      inputSchema: z.object({
        root: z.string().default("."),
        pattern: z.string().min(1),
        contentContains: z.string().optional(),
        maxResults: z.number().int().min(1).max(200).optional().default(50),
      }),
      execute: async ({ root, pattern, contentContains, maxResults }) => {
        try {
          const res = searchInSandbox(root, pattern, contentContains, maxResults);
          return JSON.stringify({ ok: true, ...res }, null, 2);
        } catch (err) {
          return formatToolError("sandbox_search_files", err);
        }
      },
    }),

    sandbox_exec: tool({
      description:
        "Execute a shell command inside the isolated sandbox directory (tests, builds, linters, scripts). Output is head+tail truncated.",
      inputSchema: z.object({
        command: z.string().min(1).describe("Shell command to run inside the sandbox"),
        timeoutMs: z.number().int().positive().max(300_000).optional(),
        dryRun: z.boolean().optional().default(false),
      }),
      execute: async ({ command, timeoutMs, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            command,
            cwd: sandbox.path,
            runtime: sandbox.runtime,
          });
        }
        try {
          const res = sandbox.exec(command, timeoutMs);
          const stdout = truncateHeadTail(res.stdout, { maxLines: 120, maxChars: 8_000 });
          const stderr = truncateHeadTail(res.stderr, { maxLines: 80, maxChars: 6_000 });
          return JSON.stringify(
            {
              ok: res.exitCode === 0 && !res.timedOut,
              command: res.command,
              exitCode: res.exitCode,
              timedOut: res.timedOut,
              durationMs: res.durationMs,
              stdout: stdout.text,
              stdoutTruncated: stdout.truncated,
              stderr: stderr.text,
              stderrTruncated: stderr.truncated,
            },
            null,
            2,
          );
        } catch (err) {
          return formatToolError("sandbox_exec", err, { command });
        }
      },
    }),

    sandbox_diff: tool({
      description:
        "Show the unified diff of all changes made inside the sandbox compared to the baseline snapshot.",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const diff = sandbox.formatDiff();
          const trunc = truncateHeadTail(diff, { maxLines: 250, maxChars: 14_000 });
          return trunc.text;
        } catch (err) {
          return formatToolError("sandbox_diff", err);
        }
      },
    }),

    sandbox_reset: tool({
      description:
        "Reset the sandbox back to a clean copy of the original workspace.",
      inputSchema: z.object({
        confirm: z
          .boolean()
          .default(false)
          .describe("Must be true to wipe current sandbox changes"),
      }),
      execute: async ({ confirm }) => {
        if (!confirm) {
          return JSON.stringify({
            ok: false,
            error: "Reset requires confirm: true because it discards all sandbox edits.",
          });
        }
        try {
          sandbox.reset();
          seenCache.clear();
          return JSON.stringify({
            ok: true,
            message: "Sandbox reset to original workspace snapshot.",
          });
        } catch (err) {
          return formatToolError("sandbox_reset", err);
        }
      },
    }),
  };
}
