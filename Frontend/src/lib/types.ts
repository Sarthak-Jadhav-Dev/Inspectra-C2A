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
    runtime?: SandboxRuntime;
    containerName?: string;
    verification?: {
      allPassed: boolean;
      summary: string;
      checks: Array<{
        name: string;
        command: string;
        passed: boolean;
        exitCode: number | null;
        durationMs: number;
        output: string;
      }>;
    };
    compaction?: {
      triggered: boolean;
      tokensBefore: number;
      tokensAfter: number;
      compactedTurns: number;
    };
    todos?: {
      chatId: string;
      goal?: string;
      items: Array<{
        id: string;
        title: string;
        status: "pending" | "in_progress" | "completed" | "blocked";
        notes?: string;
      }>;
    };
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

export type SandboxRuntime = "temp" | "docker";

export interface SandboxRuntimeSettings {
  defaultRuntime: SandboxRuntime;
  defaultImage: string;
  dockerNetwork: string;
  dockerMemory: string;
  dockerCpus: string;
  idleTtlMs: number;
}

export interface DockerStatus {
  available: boolean;
  version: string | null;
  error?: string;
}

export interface SandboxInfo {
  id: string;
  runtime: SandboxRuntime;
  chatId?: string;
  containerName?: string;
  sourcePath: string;
  path: string;
  lastUsedAt: string;
  idleTtlMs: number;
}

export interface DockerImageInfo {
  id: string;
  repository: string;
  tag: string;
  size: string;
  createdSince: string;
  ref: string;
}

export interface RecommendedImage {
  image: string;
  label: string;
  note: string;
}

export interface DockerContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  createdAt: string;
  ports: string;
}

export interface SandboxesOverview {
  settings: SandboxRuntimeSettings;
  docker: DockerStatus;
  defaultRuntime: SandboxRuntime;
  dockerAvailable: boolean;
  sandboxes: SandboxInfo[];
  containers: DockerContainerInfo[];
}

export interface SandboxImagesResponse {
  docker: DockerStatus;
  recommended: RecommendedImage[];
  images: DockerImageInfo[];
}

export type ByokProvider =
  | "openrouter"
  | "openai"
  | "anthropic"
  | "google"
  | "custom";

export interface ProviderCatalogEntry {
  id: ByokProvider;
  label: string;
  defaultModel: string;
  placeholderKey: string;
  requiresBaseUrl?: boolean;
  models: string[];
}

export interface CloudByokKey {
  id: string;
  label: string;
  provider: ByokProvider;
  model: string;
  baseUrl: string | null;
  keyPreview: string;
  isDefault: boolean;
  storage: "cloud";
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalByokKey {
  id: string;
  label: string;
  provider: ByokProvider;
  model: string;
  apiKey: string;
  baseUrl: string | null;
  keyPreview: string;
  storage: "local";
  createdAt: string;
}

export interface ByokRuntimePayload {
  provider: ByokProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export interface TelegramStatus {
  configured: boolean;
  enabled: boolean;
  running: boolean;
  botUsername: string | null;
  ownerChatId: string | null;
  tokenPreview: string | null;
  activeProjectId: string | null;
  lastError: string | null;
  lastActiveAt: string | null;
  startedAt: string | null;
}

export interface EngineMetrics {
  timestamp: string;
  host: {
    platform: string;
    arch: string;
    cpuCount: number;
    loadAvg: [number, number, number];
    totalMemBytes: number;
    freeMemBytes: number;
    usedMemBytes: number;
    usedMemPct: number;
    uptimeSec: number;
  };
  cgroup: {
    version: "v2" | "v1";
    limitBytes: number;
    usedBytes: number;
    usedPct: number;
  } | null;
  process: {
    pid: number;
    uptimeSec: number;
    cpuPct: number;
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    externalBytes: number;
  };
  sandboxes: {
    activeCount: number;
    dockerAvailable: boolean;
    containers: Array<{
      id: string;
      name: string;
      cpuPct: string;
      memUsage: string;
      memPct: string;
      netIO: string;
      blockIO: string;
      pids: string;
    }>;
  };
}
