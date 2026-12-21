export interface SandboxConfig {
  id?: string;
  sourcePath: string;
  baseDir?: string;
  excludePatterns: string[];
  timeoutMs: number;
  maxOutputBytes: number;
  keepOnExit?: boolean;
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
  summary: string;
  changes: SandboxFileChange[];
  applied: boolean;
  errors: string[];
}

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
  timeoutMs: 30_000,
  maxOutputBytes: 1024 * 1024,
  keepOnExit: false,
});
