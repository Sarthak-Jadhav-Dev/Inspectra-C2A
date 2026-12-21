export type SandboxRuntime = "temp" | "docker";

export interface SandboxConfig {
  id?: string;
  sourcePath: string;
  baseDir?: string;
  excludePatterns: string[];
  timeoutMs: number;
  maxOutputBytes: number;
  keepOnExit?: boolean;
  runtime?: SandboxRuntime;
  chatId?: string;
  dockerImage?: string;
  dockerNetwork?: string;
  dockerMemory?: string;
  dockerCpus?: string;
  idleTtlMs?: number;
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

export interface SandboxCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export type SandboxChangeType = "added" | "modified" | "deleted";

export interface SandboxFileChange {
  path: string;
  type: SandboxChangeType;
  before?: string;
  after?: string;
}

export interface SandboxRunOptions {
  goal: string;
  sourcePath?: string;
  chatId?: string;
  runtime?: SandboxRuntime;
  excludePatterns?: string[];
  maxSteps?: number;
  timeoutMs?: number;
  keepSandbox?: boolean;
  onStepFinish?: (info: {
    toolCalls: ReadonlyArray<{ toolName: string; input: unknown }>;
  }) => void;
}

export interface SandboxRunResult {
  sandboxId: string;
  sandboxPath: string;
  runtime: SandboxRuntime;
  containerName?: string;
  summary: string;
  changes: SandboxFileChange[];
  applied: boolean;
  errors: string[];
}

export const resolveDefaultRuntime = (): SandboxRuntime =>
  process.env.SANDBOX_RUNTIME?.toLowerCase() === "docker" ? "docker" : "temp";

export const defaultSandboxConfig = (
  sourcePath: string = process.cwd(),
): SandboxConfig => ({
  sourcePath,
  excludePatterns: [
    "node_modules",
    ".git",
    "dist",
    "build",
    ".next",
    "*.log",
    ".env*",
  ],
  timeoutMs: Number(process.env.SANDBOX_TIMEOUT_MS ?? 30_000),
  maxOutputBytes: 1024 * 1024,
  keepOnExit: false,
  runtime: resolveDefaultRuntime(),
  dockerImage: process.env.SANDBOX_DOCKER_IMAGE ?? "oven/bun:1-alpine",
  dockerNetwork: process.env.SANDBOX_DOCKER_NETWORK ?? "none",
  dockerMemory: process.env.SANDBOX_DOCKER_MEMORY ?? "1g",
  dockerCpus: process.env.SANDBOX_DOCKER_CPUS ?? "1.0",
  idleTtlMs: Number(process.env.SANDBOX_IDLE_TTL_MS ?? 20 * 60 * 1000),
});
