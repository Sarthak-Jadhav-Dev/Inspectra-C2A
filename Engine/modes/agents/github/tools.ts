import { tool } from "ai";
import { z } from "zod";
import { formatToolError, truncateHeadTail } from "../harness-core/output-hygiene";
import type { GithubClient } from "./github-client";

export function createGithubTools(client: GithubClient) {
  return {
    git_status: tool({
      description: "Check git status and current branch (read-only).",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          return JSON.stringify(client.gitStatus(), null, 2);
        } catch (err) {
          return formatToolError("git_status", err);
        }
      },
    }),
    git_diff: tool({
      description: "Inspect git diff for unstaged or staged changes (head+tail truncated).",
      inputSchema: z.object({
        staged: z.boolean().optional().default(false),
      }),
      execute: async ({ staged }) => {
        try {
          const res = client.gitDiff(staged);
          const trunc = truncateHeadTail(res.stdout, { maxLines: 220, maxChars: 12_000 });
          return JSON.stringify(
            { ...res, stdout: trunc.text, truncated: trunc.truncated },
            null,
            2,
          );
        } catch (err) {
          return formatToolError("git_diff", err);
        }
      },
    }),
    git_log: tool({
      description: "View recent git commits (oneline).",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional().default(10),
      }),
      execute: async ({ limit }) => {
        try {
          return JSON.stringify(client.gitLog(limit), null, 2);
        } catch (err) {
          return formatToolError("git_log", err);
        }
      },
    }),
    git_create_branch: tool({
      description: "Create (and optionally checkout) a new git branch. Defaults to dryRun=true.",
      inputSchema: z.object({
        branchName: z.string().min(1).describe("Name of the new branch"),
        checkout: z.boolean().optional().default(true),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ branchName, checkout, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "git_create_branch",
            branchName,
            checkout,
          });
        }
        try {
          return JSON.stringify(client.gitCreateBranch(branchName, checkout), null, 2);
        } catch (err) {
          return formatToolError("git_create_branch", err);
        }
      },
    }),
    git_commit: tool({
      description: "Create a git commit. Defaults to dryRun=true — pass dryRun=false only after confirmation.",
      inputSchema: z.object({
        message: z.string().min(1).describe("Commit message"),
        stageAll: z.boolean().optional().default(false),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ message, stageAll, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "git_commit",
            message,
            stageAll,
          });
        }
        try {
          return JSON.stringify(client.gitCommit(message, stageAll), null, 2);
        } catch (err) {
          return formatToolError("git_commit", err);
        }
      },
    }),
    git_push: tool({
      description: "Push commits to a remote repository. Defaults to dryRun=true — requires explicit dryRun=false.",
      inputSchema: z.object({
        remote: z.string().optional().default("origin"),
        branch: z.string().optional(),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ remote, branch, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "git_push",
            remote,
            branch: branch ?? "(current)",
          });
        }
        try {
          return JSON.stringify(client.gitPush(remote, branch), null, 2);
        } catch (err) {
          return formatToolError("git_push", err);
        }
      },
    }),
    github_get_repo: tool({
      description: "Fetch repository metadata from GitHub (read-only).",
      inputSchema: z.object({
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ owner, repo }) => {
        try {
          return JSON.stringify(await client.getRepo(owner, repo), null, 2);
        } catch (err) {
          return formatToolError("github_get_repo", err);
        }
      },
    }),
    github_list_issues: tool({
      description: "List GitHub issues for the repository (read-only).",
      inputSchema: z.object({
        state: z.enum(["open", "closed", "all"]).optional().default("open"),
        limit: z.number().int().min(1).max(100).optional().default(20),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ state, limit, owner, repo }) => {
        try {
          return JSON.stringify(
            await client.listIssues(state, limit, owner, repo),
            null,
            2,
          );
        } catch (err) {
          return formatToolError("github_list_issues", err);
        }
      },
    }),
    github_create_issue: tool({
      description: "Create a new GitHub issue. Defaults to dryRun=true.",
      inputSchema: z.object({
        title: z.string().min(1),
        body: z.string().optional(),
        labels: z.array(z.string()).optional(),
        owner: z.string().optional(),
        repo: z.string().optional(),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ title, body, labels, owner, repo, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "github_create_issue",
            title,
            labels,
          });
        }
        try {
          return JSON.stringify(
            await client.createIssue(title, body, labels, owner, repo),
            null,
            2,
          );
        } catch (err) {
          return formatToolError("github_create_issue", err);
        }
      },
    }),
    github_list_prs: tool({
      description: "List GitHub pull requests for the repository (read-only).",
      inputSchema: z.object({
        state: z.enum(["open", "closed", "all"]).optional().default("open"),
        limit: z.number().int().min(1).max(100).optional().default(20),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ state, limit, owner, repo }) => {
        try {
          return JSON.stringify(
            await client.listPullRequests(state, limit, owner, repo),
            null,
            2,
          );
        } catch (err) {
          return formatToolError("github_list_prs", err);
        }
      },
    }),
    github_create_pr: tool({
      description: "Create a new GitHub pull request. Defaults to dryRun=true.",
      inputSchema: z.object({
        title: z.string().min(1),
        head: z.string().min(1).describe("Source branch name"),
        base: z.string().optional().default("main"),
        body: z.string().optional(),
        owner: z.string().optional(),
        repo: z.string().optional(),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ title, head, base, body, owner, repo, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "github_create_pr",
            title,
            head,
            base,
          });
        }
        try {
          return JSON.stringify(
            await client.createPullRequest(title, head, base, body, owner, repo),
            null,
            2,
          );
        } catch (err) {
          return formatToolError("github_create_pr", err);
        }
      },
    }),
    github_comment_issue: tool({
      description: "Add a comment to a GitHub issue or pull request. Defaults to dryRun=true.",
      inputSchema: z.object({
        issueNumber: z.number().int().positive(),
        body: z.string().min(1),
        owner: z.string().optional(),
        repo: z.string().optional(),
        dryRun: z.boolean().optional().default(true),
      }),
      execute: async ({ issueNumber, body, owner, repo, dryRun }) => {
        if (dryRun) {
          return JSON.stringify({
            ok: true,
            dryRun: true,
            action: "github_comment_issue",
            issueNumber,
          });
        }
        try {
          return JSON.stringify(
            await client.createIssueComment(issueNumber, body, owner, repo),
            null,
            2,
          );
        } catch (err) {
          return formatToolError("github_comment_issue", err);
        }
      },
    }),
  };
}
