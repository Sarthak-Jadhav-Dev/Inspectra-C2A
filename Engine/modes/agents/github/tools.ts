import { tool } from "ai";
import { z } from "zod";
import type { GithubClient } from "./github-client";

export function createGithubTools(client: GithubClient) {
  return {
    git_status: tool({
      description: "Check git status and current branch.",
      inputSchema: z.object({}),
      execute: async () => JSON.stringify(client.gitStatus(), null, 2),
    }),
    git_diff: tool({
      description: "Inspect git diff for unstaged or staged changes.",
      inputSchema: z.object({
        staged: z.boolean().optional().default(false),
      }),
      execute: async ({ staged }) => JSON.stringify(client.gitDiff(staged), null, 2),
    }),
    git_log: tool({
      description: "View recent git commits (oneline).",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional().default(10),
      }),
      execute: async ({ limit }) => JSON.stringify(client.gitLog(limit), null, 2),
    }),
    git_create_branch: tool({
      description: "Create (and optionally checkout) a new git branch.",
      inputSchema: z.object({
        branchName: z.string().describe("Name of the new branch"),
        checkout: z.boolean().optional().default(true),
      }),
      execute: async ({ branchName, checkout }) =>
        JSON.stringify(client.gitCreateBranch(branchName, checkout), null, 2),
    }),
    git_commit: tool({
      description: "Create a git commit with the specified message.",
      inputSchema: z.object({
        message: z.string().describe("Commit message"),
        stageAll: z.boolean().optional().default(false),
      }),
      execute: async ({ message, stageAll }) =>
        JSON.stringify(client.gitCommit(message, stageAll), null, 2),
    }),
    git_push: tool({
      description: "Push commits to a remote repository.",
      inputSchema: z.object({
        remote: z.string().optional().default("origin"),
        branch: z.string().optional(),
      }),
      execute: async ({ remote, branch }) =>
        JSON.stringify(client.gitPush(remote, branch), null, 2),
    }),
    github_get_repo: tool({
      description: "Fetch repository metadata from GitHub.",
      inputSchema: z.object({
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ owner, repo }) =>
        JSON.stringify(await client.getRepo(owner, repo), null, 2),
    }),
    github_list_issues: tool({
      description: "List GitHub issues for the repository.",
      inputSchema: z.object({
        state: z.enum(["open", "closed", "all"]).optional().default("open"),
        limit: z.number().int().min(1).max(100).optional().default(20),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ state, limit, owner, repo }) =>
        JSON.stringify(await client.listIssues(state, limit, owner, repo), null, 2),
    }),
    github_create_issue: tool({
      description: "Create a new GitHub issue.",
      inputSchema: z.object({
        title: z.string(),
        body: z.string().optional(),
        labels: z.array(z.string()).optional(),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ title, body, labels, owner, repo }) =>
        JSON.stringify(
          await client.createIssue(title, body, labels, owner, repo),
          null,
          2,
        ),
    }),
    github_list_prs: tool({
      description: "List GitHub pull requests for the repository.",
      inputSchema: z.object({
        state: z.enum(["open", "closed", "all"]).optional().default("open"),
        limit: z.number().int().min(1).max(100).optional().default(20),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ state, limit, owner, repo }) =>
        JSON.stringify(
          await client.listPullRequests(state, limit, owner, repo),
          null,
          2,
        ),
    }),
    github_create_pr: tool({
      description: "Create a new GitHub pull request.",
      inputSchema: z.object({
        title: z.string(),
        head: z.string().describe("Source branch name"),
        base: z.string().optional().default("main"),
        body: z.string().optional(),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ title, head, base, body, owner, repo }) =>
        JSON.stringify(
          await client.createPullRequest(title, head, base, body, owner, repo),
          null,
          2,
        ),
    }),
    github_comment_issue: tool({
      description: "Add a comment to a GitHub issue or pull request.",
      inputSchema: z.object({
        issueNumber: z.number().int().positive(),
        body: z.string(),
        owner: z.string().optional(),
        repo: z.string().optional(),
      }),
      execute: async ({ issueNumber, body, owner, repo }) =>
        JSON.stringify(
          await client.createIssueComment(issueNumber, body, owner, repo),
          null,
          2,
        ),
    }),
  };
}
