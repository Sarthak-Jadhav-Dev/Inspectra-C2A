export type HarnessMode = "ask" | "plan" | "sandbox" | "github";

export interface User {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  providers: {
    google: boolean;
    github: boolean;
    githubUsername: string | null;
  };
  lastLoginAt: string | null;
}

export interface Project {
  _id: string;
  name: string;
  path: string;
  description?: string;
  repoOwner?: string;
  repoName?: string;
  lastOpenedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Chat {
  _id: string;
  userId: string;
  projectId?: string;
  title: string;
  lastMode?: HarnessMode | "agent";
  createdAt: string;
  updatedAt: string;
}

export interface RouteDecision {
  mode: HarnessMode;
  confidence: number;
  reasoning: string;
  suggestedTools: string[];
}

export interface PlanStep {
  id: string;
  title: string;
  description: string;
  hints?: string[];
  complexity?: "low" | "medium" | "high";
}

export interface Plan {
  goal: string;
  researchSummary?: string;
  steps: PlanStep[];
}

export interface SandboxFileChange {
  path: string;
  type: "added" | "modified" | "deleted";
  before?: string;
  after?: string;
}

export interface ChatMessage {
  _id: string;
  chatId: string;
  role: "user" | "assistant";
  content: string;
  mode?: HarnessMode;
  routeDecision?: RouteDecision;
  sandboxId?: string;
  approvalId?: string;
  changes?: SandboxFileChange[];
  metadata?: {
    plan?: Plan;
    applied?: boolean;
    errors?: string[];
  };
  createdAt: string;
}

export interface ApprovalItem {
  id: string;
  label: string;
  path: string;
  actionIds: string[];
  kinds: string[];
  patch: string | null;
}

export interface PendingApproval {
  id: string;
  createdAt: string;
  source: string;
  codebasePath: string;
  summary: string;
  sandboxId?: string;
  items: ApprovalItem[];
}

export interface GitCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export interface GithubIssue {
  number: number;
  title: string;
  state: string;
  url: string;
  author: string;
  labels: string[];
}

export interface GithubPR {
  number: number;
  title: string;
  state: string;
  url: string;
  author: string;
  head: string;
  base: string;
}

export interface ApiKeyInfo {
  hash: string;
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  usage: number;
  usageDaily: number;
  usageWeekly: number;
  usageMonthly: number;
}
