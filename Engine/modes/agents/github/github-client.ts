import { spawnSync } from "node:child_process";
import {
  defaultGithubConfig,
  type GitCommandResult,
  type GithubConfig,
  type GithubIssueSummary,
  type GithubPullRequestSummary,
} from "./types";

function runGit(args: string[], cwd: string): GitCommandResult {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    command: `git ${args.join(" ")}`,
    exitCode: result.status,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? (result.error ? String(result.error.message) : "")).trim(),
  };
}

export class GithubClient {
  readonly config: GithubConfig;

  constructor(config?: Partial<GithubConfig>) {
    const defaults = defaultGithubConfig(config?.cwd ?? process.cwd());
    this.config = {
      ...defaults,
      ...config,
    };
  }

  private resolveRepo(owner?: string, repo?: string): { owner: string; repo: string } {
    const resolvedOwner = owner ?? this.config.owner;
    const resolvedRepo = repo ?? this.config.repo;
    if (resolvedOwner && resolvedRepo) {
      return { owner: resolvedOwner, repo: resolvedRepo };
    }
    const remote = runGit(["remote", "get-url", "origin"], this.config.cwd);
    if (remote.exitCode === 0 && remote.stdout) {
      const match = remote.stdout.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
      if (match?.[1] && match?.[2]) {
        return { owner: match[1], repo: match[2] };
      }
    }
    throw new Error(
      "Could not determine GitHub owner/repo. Provide owner & repo or configure GITHUB_OWNER/GITHUB_REPO or a git origin remote.",
    );
  }

  private async request<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Inspectra-GitHub-Agent",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.config.token) {
      headers.Authorization = `Bearer ${this.config.token}`;
    }
    if (init.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(`${this.config.apiBaseUrl}${endpoint}`, {
      ...init,
      headers,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`GitHub API ${res.status} ${res.statusText}: ${text.slice(0, 500)}`);
    }
    return text ? (JSON.parse(text) as T) : ({} as T);
  }

  gitStatus(): GitCommandResult {
    return runGit(["status", "--short", "--branch"], this.config.cwd);
  }

  gitDiff(staged: boolean = false): GitCommandResult {
    return runGit(staged ? ["diff", "--staged"] : ["diff"], this.config.cwd);
  }

  gitLog(limit: number = 10): GitCommandResult {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    return runGit(["log", `-n`, String(safeLimit), "--oneline"], this.config.cwd);
  }

  gitCreateBranch(branchName: string, checkout: boolean = true): GitCommandResult {
    return runGit(
      checkout ? ["checkout", "-b", branchName] : ["branch", branchName],
      this.config.cwd,
    );
  }

  gitCommit(message: string, stageAll: boolean = false): GitCommandResult {
    if (stageAll) {
      const addRes = runGit(["add", "-A"], this.config.cwd);
      if (addRes.exitCode !== 0) return addRes;
    }
    return runGit(["commit", "-m", message], this.config.cwd);
  }

  gitPush(remote: string = "origin", branch?: string): GitCommandResult {
    const args = ["push", remote];
    if (branch) args.push(branch);
    return runGit(args, this.config.cwd);
  }

  gitClone(repoUrl: string, targetDir: string): GitCommandResult {
    return runGit(["clone", repoUrl, targetDir], this.config.cwd);
  }

  async getRepo(owner?: string, repo?: string): Promise<Record<string, unknown>> {
    const r = this.resolveRepo(owner, repo);
    return this.request<Record<string, unknown>>(`/repos/${r.owner}/${r.repo}`);
  }

  async listIssues(
    state: "open" | "closed" | "all" = "open",
    limit: number = 20,
    owner?: string,
    repo?: string,
  ): Promise<GithubIssueSummary[]> {
    const r = this.resolveRepo(owner, repo);
    const data = await this.request<Array<Record<string, any>>>(
      `/repos/${r.owner}/${r.repo}/issues?state=${state}&per_page=${Math.min(limit, 100)}`,
    );
    return data
      .filter((item) => !item.pull_request)
      .map((item) => ({
        number: Number(item.number),
        title: String(item.title ?? ""),
        state: String(item.state ?? ""),
        url: String(item.html_url ?? ""),
        author: String(item.user?.login ?? ""),
        labels: Array.isArray(item.labels)
          ? item.labels.map((l: any) => String(l?.name ?? l))
          : [],
        body: item.body ?? null,
      }));
  }

  async createIssue(
    title: string,
    body?: string,
    labels?: string[],
    owner?: string,
    repo?: string,
  ): Promise<GithubIssueSummary> {
    const r = this.resolveRepo(owner, repo);
    const item = await this.request<Record<string, any>>(
      `/repos/${r.owner}/${r.repo}/issues`,
      {
        method: "POST",
        body: JSON.stringify({ title, body, labels }),
      },
    );
    return {
      number: Number(item.number),
      title: String(item.title ?? ""),
      state: String(item.state ?? ""),
      url: String(item.html_url ?? ""),
      author: String(item.user?.login ?? ""),
      labels: Array.isArray(item.labels)
        ? item.labels.map((l: any) => String(l?.name ?? l))
        : [],
      body: item.body ?? null,
    };
  }

  async listPullRequests(
    state: "open" | "closed" | "all" = "open",
    limit: number = 20,
    owner?: string,
    repo?: string,
  ): Promise<GithubPullRequestSummary[]> {
    const r = this.resolveRepo(owner, repo);
    const data = await this.request<Array<Record<string, any>>>(
      `/repos/${r.owner}/${r.repo}/pulls?state=${state}&per_page=${Math.min(limit, 100)}`,
    );
    return data.map((item) => ({
      number: Number(item.number),
      title: String(item.title ?? ""),
      state: String(item.state ?? ""),
      url: String(item.html_url ?? ""),
      author: String(item.user?.login ?? ""),
      head: String(item.head?.ref ?? ""),
      base: String(item.base?.ref ?? ""),
      body: item.body ?? null,
    }));
  }

  async createPullRequest(
    title: string,
    head: string,
    base: string = "main",
    body?: string,
    owner?: string,
    repo?: string,
  ): Promise<GithubPullRequestSummary> {
    const r = this.resolveRepo(owner, repo);
    const item = await this.request<Record<string, any>>(
      `/repos/${r.owner}/${r.repo}/pulls`,
      {
        method: "POST",
        body: JSON.stringify({ title, head, base, body }),
      },
    );
    return {
      number: Number(item.number),
      title: String(item.title ?? ""),
      state: String(item.state ?? ""),
      url: String(item.html_url ?? ""),
      author: String(item.user?.login ?? ""),
      head: String(item.head?.ref ?? ""),
      base: String(item.base?.ref ?? ""),
      body: item.body ?? null,
    };
  }

  async createIssueComment(
    issueNumber: number,
    body: string,
    owner?: string,
    repo?: string,
  ): Promise<{ id: number; url: string }> {
    const r = this.resolveRepo(owner, repo);
    const item = await this.request<Record<string, any>>(
      `/repos/${r.owner}/${r.repo}/issues/${issueNumber}/comments`,
      {
        method: "POST",
        body: JSON.stringify({ body }),
      },
    );
    return {
      id: Number(item.id),
      url: String(item.html_url ?? ""),
    };
  }
}
