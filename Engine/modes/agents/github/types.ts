export interface GithubConfig {
  token?: string;
  owner?: string;
  repo?: string;
  apiBaseUrl: string;
  cwd: string;
}

export interface GitCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export interface GithubIssueSummary {
  number: number;
  title: string;
  state: string;
  url: string;
  author: string;
  labels: string[];
  body?: string | null;
}

export interface GithubPullRequestSummary {
  number: number;
  title: string;
  state: string;
  url: string;
  author: string;
  head: string;
  base: string;
  body?: string | null;
}

export interface GithubRunOptions {
  goal: string;
  owner?: string;
  repo?: string;
  cwd?: string;
  chatId?: string;
  useSandbox?: boolean;
  maxSteps?: number;
  onStepFinish?: (info: {
    toolCalls: ReadonlyArray<{ toolName: string; input: unknown }>;
  }) => void;
}

export const defaultGithubConfig = (cwd: string = process.cwd()): GithubConfig => ({
  token: process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN,
  owner: process.env.GITHUB_OWNER,
  repo: process.env.GITHUB_REPO,
  apiBaseUrl: process.env.GITHUB_API_URL ?? "https://api.github.com",
  cwd,
});
