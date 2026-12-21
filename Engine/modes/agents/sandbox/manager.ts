import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type { actionTracker } from "../action_tracker";
import { formatPatch } from "../diff-view";
import { checkCommandPolicy } from "../harness-core/safety-policy";
import type { ActionLog } from "../types";
import { DockerSandboxAdapter, sanitizeContainerName } from "./docker-runtime";
import {
  defaultSandboxConfig,
  type SandboxCommandResult,
  type SandboxConfig,
  type SandboxFileChange,
  type SandboxInfo,
  type SandboxRuntime,
} from "./types";

const MAX_FILE_READ_BYTES = 2 * 1024 * 1024;

function normalizePosix(rel: string): string {
  return path.posix.normalize(rel.split(path.sep).join("/")).replace(/^\.\//, "");
}

function isExcludedPath(relPath: string, patterns: string[]): boolean {
  const norm = normalizePosix(relPath);
  if (!norm || norm === ".") return false;
  const segments = norm.split("/");
  const base = segments[segments.length - 1] ?? "";

  for (const pat of patterns) {
    if (pat === "*.log" && base.endsWith(".log")) return true;
    if (pat === ".env*" && base.startsWith(".env")) return true;
    if (pat.includes("*")) continue;
    if (segments.includes(pat) || norm === pat || norm.startsWith(`${pat}/`)) {
      return true;
    }
  }
  return false;
}

function collectFiles(root: string, excludePatterns: string[]): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  if (!fs.existsSync(root)) return files;

  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      const rel = normalizePosix(path.relative(root, full));
      if (isExcludedPath(rel, excludePatterns)) continue;
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        try {
          files.set(rel, fs.readFileSync(full));
        } catch {
          // Skip unreadable files
        }
      }
    }
  };

  walk(root);
  return files;
}

function copyFilteredDir(
  src: string,
  dest: string,
  excludePatterns: string[],
  rootSrc: string = src,
): void {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const ent of entries) {
    const srcFull = path.join(src, ent.name);
    const destFull = path.join(dest, ent.name);
    const rel = normalizePosix(path.relative(rootSrc, srcFull));
    if (isExcludedPath(rel, excludePatterns)) continue;
    if (ent.isDirectory()) {
      copyFilteredDir(srcFull, destFull, excludePatterns, rootSrc);
    } else if (ent.isFile()) {
      fs.copyFileSync(srcFull, destFull);
    }
  }
}

export class SandboxManager {
  readonly id: string;
  readonly runtime: SandboxRuntime;
  readonly chatId?: string;
  readonly sourcePath: string;
  readonly path: string;
  readonly excludePatterns: string[];
  readonly timeoutMs: number;
  readonly maxOutputBytes: number;
  readonly keepOnExit: boolean;
  readonly idleTtlMs: number;
  readonly dockerImage: string;
  readonly dockerNetwork: string;
  readonly dockerMemory: string;
  readonly dockerCpus: string;

  private initialized = false;
  private baseline = new Map<string, Buffer>();
  private docker?: DockerSandboxAdapter;
  private lastUsedAt = Date.now();

  constructor(config?: Partial<SandboxConfig>) {
    const defaults = defaultSandboxConfig(config?.sourcePath ?? process.cwd());
    this.runtime = config?.runtime ?? defaults.runtime ?? "temp";
    this.chatId = config?.chatId;
    this.id = config?.id ?? `sbx-${crypto.randomBytes(4).toString("hex")}`;
    this.sourcePath = path.resolve(defaults.sourcePath);
    const baseDir = config?.baseDir ?? path.join(os.tmpdir(), "inspectra-sandboxes");
    this.path = path.resolve(baseDir, this.id);
    this.excludePatterns = config?.excludePatterns ?? defaults.excludePatterns;
    this.timeoutMs = config?.timeoutMs ?? defaults.timeoutMs;
    this.maxOutputBytes = config?.maxOutputBytes ?? defaults.maxOutputBytes;
    this.keepOnExit = config?.keepOnExit ?? false;
    this.idleTtlMs = config?.idleTtlMs ?? defaults.idleTtlMs ?? 20 * 60 * 1000;
    this.dockerImage = config?.dockerImage ?? defaults.dockerImage ?? "oven/bun:1-alpine";
    this.dockerNetwork = config?.dockerNetwork ?? defaults.dockerNetwork ?? "none";
    this.dockerMemory = config?.dockerMemory ?? defaults.dockerMemory ?? "1g";
    this.dockerCpus = config?.dockerCpus ?? defaults.dockerCpus ?? "1.0";
  }

  get containerName(): string | undefined {
    return this.docker?.containerName;
  }

  get lastUsedTimestamp(): number {
    return this.lastUsedAt;
  }

  touch(): void {
    this.lastUsedAt = Date.now();
  }

  getInfo(): SandboxInfo {
    return {
      id: this.id,
      runtime: this.runtime,
      chatId: this.chatId,
      containerName: this.containerName,
      sourcePath: this.sourcePath,
      path: this.path,
      lastUsedAt: new Date(this.lastUsedAt).toISOString(),
      idleTtlMs: this.idleTtlMs,
    };
  }

  init(): this {
    if (this.initialized) {
      this.touch();
      return this;
    }

    if (fs.existsSync(this.path)) {
      fs.rmSync(this.path, { recursive: true, force: true });
    }
    copyFilteredDir(this.sourcePath, this.path, this.excludePatterns);
    this.baseline = collectFiles(this.path, this.excludePatterns);

    if (this.runtime === "docker") {
      const name = sanitizeContainerName(this.chatId ?? this.id);
      this.docker = new DockerSandboxAdapter({
        containerName: name,
        hostWorkspacePath: this.path,
        image: this.dockerImage,
        network: this.dockerNetwork,
        memory: this.dockerMemory,
        cpus: this.dockerCpus,
        maxOutputBytes: this.maxOutputBytes,
      });
      try {
        this.docker.start();
      } catch (err) {
        fs.rmSync(this.path, { recursive: true, force: true });
        this.docker = undefined;
        throw err;
      }
    }

    this.initialized = true;
    this.touch();
    return this;
  }

  captureBaseline(): void {
    this.ensureInit();
    this.baseline = collectFiles(this.path, this.excludePatterns);
    this.touch();
  }

  private ensureInit(): void {
    if (!this.initialized) {
      throw new Error(`Sandbox ${this.id} has not been initialized. Call init() first.`);
    }
  }

  resolveSafe(rel: string): string {
    const abs = path.resolve(this.path, rel);
    const relCheck = path.relative(this.path, abs);
    if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
      throw new Error(`Path escapes sandbox: ${rel}`);
    }
    return abs;
  }

  private resolveSourceSafe(rel: string): string {
    const abs = path.resolve(this.sourcePath, rel);
    const relCheck = path.relative(this.sourcePath, abs);
    if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
      throw new Error(`Path escapes workspace: ${rel}`);
    }
    return abs;
  }

  private assertNotExcluded(rel: string, op: string): void {
    if (isExcludedPath(rel, this.excludePatterns)) {
      throw new Error(`${op}: path is excluded by sandbox policy: ${rel}`);
    }
  }

  readFile(rel: string): string {
    this.ensureInit();
    this.touch();
    this.assertNotExcluded(rel, "sandbox_read_file");
    const abs = this.resolveSafe(rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`File not found in sandbox: ${rel}`);
    }
    const stat = fs.statSync(abs);
    if (stat.size > MAX_FILE_READ_BYTES) {
      throw new Error(`File too large in sandbox: ${rel}`);
    }
    return fs.readFileSync(abs, "utf8");
  }

  writeFile(rel: string, content: string): string {
    this.ensureInit();
    this.touch();
    this.assertNotExcluded(rel, "sandbox_write_file");
    const abs = this.resolveSafe(rel);
    const existed = fs.existsSync(abs);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    return `${existed ? "Updated" : "Created"} in sandbox: ${normalizePosix(rel)}`;
  }

  deleteFile(rel: string): string {
    this.ensureInit();
    this.touch();
    this.assertNotExcluded(rel, "sandbox_delete_file");
    const abs = this.resolveSafe(rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`File not found in sandbox: ${rel}`);
    }
    fs.rmSync(abs, { force: true });
    return `Deleted in sandbox: ${normalizePosix(rel)}`;
  }

  createFolder(rel: string): string {
    this.ensureInit();
    this.touch();
    this.assertNotExcluded(rel, "sandbox_create_folder");
    const abs = this.resolveSafe(rel);
    fs.mkdirSync(abs, { recursive: true });
    return `Created folder in sandbox: ${normalizePosix(rel)}`;
  }

  listFiles(rel: string = ".", recursive: boolean = false): string {
    this.ensureInit();
    this.touch();
    this.assertNotExcluded(rel, "sandbox_list_files");
    const abs = this.resolveSafe(rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Path not found in sandbox: ${rel}`);
    }

    const lines: string[] = [];
    const walk = (dir: string, prefix: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        const relP = normalizePosix(path.relative(this.path, full));
        if (isExcludedPath(relP, this.excludePatterns)) continue;
        if (ent.isDirectory()) {
          lines.push(`${prefix}${ent.name}/`);
          if (recursive) walk(full, `${prefix}${ent.name}/`);
        } else {
          lines.push(`${prefix}${ent.name}`);
        }
      }
    };

    if (fs.statSync(abs).isDirectory()) {
      walk(abs, "");
    } else {
      lines.push(normalizePosix(path.relative(this.path, abs)));
    }

    return lines.sort().join("\n") || "(empty)";
  }

  exec(command: string, timeoutMs?: number): SandboxCommandResult {
    this.ensureInit();
    this.touch();
    const policy = checkCommandPolicy(command, this.sourcePath);
    if (!policy.allowed) {
      return {
        command,
        exitCode: 126,
        stdout: "",
        stderr: policy.reason ?? "Command blocked by safety policy",
        timedOut: false,
        durationMs: 0,
      };
    }
    const effectiveTimeout = timeoutMs ?? this.timeoutMs;

    if (this.docker) {
      return this.docker.exec(command, effectiveTimeout);
    }

    const started = Date.now();
    const result = spawnSync(command, {
      shell: true,
      cwd: this.path,
      encoding: "utf8",
      timeout: effectiveTimeout,
      maxBuffer: this.maxOutputBytes,
    });
    const timedOut =
      (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
    return {
      command,
      exitCode: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? (result.error ? String(result.error.message) : ""),
      timedOut,
      durationMs: Date.now() - started,
    };
  }

  getChanges(): SandboxFileChange[] {
    this.ensureInit();
    this.touch();
    const current = collectFiles(this.path, this.excludePatterns);
    const changes: SandboxFileChange[] = [];

    for (const [rel, curBuf] of current.entries()) {
      const origBuf = this.baseline.get(rel);
      if (!origBuf) {
        changes.push({
          path: rel,
          type: "added",
          before: "",
          after: curBuf.toString("utf8"),
        });
      } else if (!curBuf.equals(origBuf)) {
        changes.push({
          path: rel,
          type: "modified",
          before: origBuf.toString("utf8"),
          after: curBuf.toString("utf8"),
        });
      }
    }

    for (const [rel, origBuf] of this.baseline.entries()) {
      if (!current.has(rel)) {
        changes.push({
          path: rel,
          type: "deleted",
          before: origBuf.toString("utf8"),
          after: "",
        });
      }
    }

    return changes.sort((a, b) => a.path.localeCompare(b.path));
  }

  formatDiff(): string {
    const changes = this.getChanges();
    if (changes.length === 0) return "(no changes in sandbox)";
    return changes
      .map((c) => formatPatch(c.path, c.before ?? "", c.after ?? ""))
      .join("\n");
  }

  syncToTracker(tracker: actionTracker): SandboxFileChange[] {
    const changes = this.getChanges();
    for (const c of changes) {
      if (c.type === "added") {
        tracker.log({
          type: "file_create",
          path: c.path,
          details: { after: c.after ?? "", toolName: "sandbox" },
          status: "pending",
        });
      } else if (c.type === "modified") {
        tracker.log({
          type: "file_modify",
          path: c.path,
          details: {
            before: c.before ?? "",
            after: c.after ?? "",
            toolName: "sandbox",
          },
          status: "pending",
        });
      } else if (c.type === "deleted") {
        tracker.log({
          type: "file_delete",
          path: c.path,
          details: { before: c.before ?? "", toolName: "sandbox" },
          status: "pending",
        });
      }
    }
    return changes;
  }

  applyChanges(changes?: SandboxFileChange[]): { errors: string[] } {
    this.ensureInit();
    const list = changes ?? this.getChanges();
    const errors: string[] = [];

    for (const c of list) {
      try {
        const target = this.resolveSourceSafe(c.path);
        if (c.type === "deleted") {
          fs.rmSync(target, { force: true });
        } else {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, c.after ?? "", "utf8");
        }
      } catch (e) {
        errors.push(`${c.path}: ${String(e)}`);
      }
    }

    return { errors };
  }

  applyApprovedFromTracker(tracker: actionTracker): { errors: string[] } {
    const errors: string[] = [];
    const all = [...tracker.getActions()];

    for (const a of all.filter(
      (x) => x.type === "folder_create" && x.status === "approved",
    )) {
      try {
        fs.mkdirSync(this.resolveSourceSafe(a.path), { recursive: true });
      } catch (e) {
        errors.push(String(e));
      }
    }

    const fileOps = all
      .filter(
        (a) =>
          (a.type === "file_create" ||
            a.type === "file_modify" ||
            a.type === "file_delete") &&
          a.status === "approved",
      )
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    const lastByPath = new Map<string, ActionLog>();
    for (const a of fileOps) {
      lastByPath.set(normalizePosix(a.path), a);
    }

    for (const [p, a] of lastByPath) {
      try {
        const target = this.resolveSourceSafe(p);
        if (a.type === "file_delete") {
          fs.rmSync(target, { force: true });
        } else {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, a.details.after ?? "", "utf8");
        }
      } catch (e) {
        errors.push(String(e));
      }
    }

    return { errors };
  }

  reset(): void {
    if (this.docker) {
      this.docker.destroy();
      this.docker = undefined;
    }
    this.initialized = false;
    this.init();
  }

  cleanup(): void {
    if (this.docker) {
      this.docker.destroy();
      this.docker = undefined;
    }
    if (fs.existsSync(this.path)) {
      fs.rmSync(this.path, { recursive: true, force: true });
    }
    this.initialized = false;
  }
}

export function createSandboxSession(
  config?: Partial<SandboxConfig>,
): SandboxManager {
  return new SandboxManager(config).init();
}

export async function withSandbox<T>(
  config: Partial<SandboxConfig> | undefined,
  fn: (sandbox: SandboxManager) => Promise<T>,
): Promise<T> {
  const sandbox = createSandboxSession(config);
  try {
    return await fn(sandbox);
  } finally {
    if (!sandbox.keepOnExit) {
      sandbox.cleanup();
    }
  }
}
