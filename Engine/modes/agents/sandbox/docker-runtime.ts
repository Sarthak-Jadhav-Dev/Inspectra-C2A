import { spawnSync } from "node:child_process";
import type { SandboxCommandResult } from "./types";

const SAFE_IMAGE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/:@-]{0,127}$/;
const SAFE_CONTAINER_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

export const RECOMMENDED_IMAGES = [
  { image: "oven/bun:1-alpine", label: "Bun 1 Alpine", note: "Fast TS/JS runtime (default)" },
  { image: "node:22-alpine", label: "Node 22 Alpine", note: "Standard Node.js LTS" },
  { image: "python:3.12-alpine", label: "Python 3.12 Alpine", note: "Lightweight Python" },
  { image: "golang:1.23-alpine", label: "Go 1.23 Alpine", note: "Go toolchain" },
] as const;

export interface DockerStatus {
  available: boolean;
  version: string | null;
  error?: string;
}

export interface DockerImageInfo {
  id: string;
  repository: string;
  tag: string;
  size: string;
  createdSince: string;
  ref: string;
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

export interface DockerAdapterOptions {
  containerName: string;
  hostWorkspacePath: string;
  image: string;
  network: string;
  memory: string;
  cpus: string;
  maxOutputBytes: number;
}

export function sanitizeContainerName(raw: string): string {
  const safe = raw.toLowerCase().replace(/[^a-z0-9_.-]/g, "-").slice(0, 48);
  return `inspectra-sbx-${safe || "session"}`;
}

function assertValidImage(image: string): string {
  const trimmed = image.trim();
  if (!SAFE_IMAGE_RE.test(trimmed) || trimmed.startsWith("-")) {
    throw new Error(`Invalid Docker image reference: ${image}`);
  }
  return trimmed;
}

function assertValidContainer(nameOrId: string): string {
  const trimmed = nameOrId.trim();
  if (!SAFE_CONTAINER_RE.test(trimmed) || trimmed.startsWith("-")) {
    throw new Error(`Invalid Docker container name or ID: ${nameOrId}`);
  }
  return trimmed;
}

function parseJsonLines<T>(output: string): T[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
}

export function getDockerStatus(): DockerStatus {
  const res = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
    encoding: "utf8",
    timeout: 5_000,
  });
  if (res.status === 0) {
    return {
      available: true,
      version: (res.stdout ?? "").trim() || "unknown",
    };
  }
  return {
    available: false,
    version: null,
    error: (res.stderr || res.error?.message || "Docker CLI/daemon unavailable").trim(),
  };
}

export function isDockerAvailable(): boolean {
  return getDockerStatus().available;
}

export function listDockerImages(): DockerImageInfo[] {
  if (!isDockerAvailable()) return [];
  const res = spawnSync("docker", ["images", "--format", "{{json .}}"], {
    encoding: "utf8",
    timeout: 10_000,
  });
  if (res.status !== 0) {
    throw new Error((res.stderr || "Failed to list Docker images").trim());
  }

  const rows = parseJsonLines<Record<string, string>>(res.stdout ?? "");
  return rows.map((r) => {
    const repository = r.Repository ?? "<none>";
    const tag = r.Tag ?? "<none>";
    return {
      id: r.ID ?? "",
      repository,
      tag,
      size: r.Size ?? "",
      createdSince: r.CreatedSince ?? "",
      ref: tag && tag !== "<none>" ? `${repository}:${tag}` : r.ID ?? repository,
    };
  });
}

export function pullDockerImage(image: string): {
  image: string;
  stdout: string;
  stderr: string;
} {
  const safeImage = assertValidImage(image);
  if (!isDockerAvailable()) {
    throw new Error(
      "Docker CLI/daemon is not available. Start Docker Desktop/Engine to pull images.",
    );
  }
  const res = spawnSync("docker", ["pull", safeImage], {
    encoding: "utf8",
    timeout: 5 * 60 * 1000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(
      `Failed to pull image ${safeImage}: ${(res.stderr || res.stdout || "").trim()}`,
    );
  }
  return {
    image: safeImage,
    stdout: (res.stdout ?? "").trim(),
    stderr: (res.stderr ?? "").trim(),
  };
}

export function removeDockerImage(
  imageOrId: string,
  force: boolean = false,
): { removed: string; stdout: string } {
  const safeRef = assertValidImage(imageOrId);
  if (!isDockerAvailable()) {
    throw new Error("Docker CLI/daemon is not available.");
  }
  const args = force ? ["rmi", "-f", safeRef] : ["rmi", safeRef];
  const res = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 30_000,
  });
  if (res.status !== 0) {
    throw new Error(
      `Failed to remove image ${safeRef}: ${(res.stderr || res.stdout || "").trim()}`,
    );
  }
  return {
    removed: safeRef,
    stdout: (res.stdout ?? "").trim(),
  };
}

export function listInspectraContainers(): DockerContainerInfo[] {
  if (!isDockerAvailable()) return [];
  const res = spawnSync(
    "docker",
    [
      "ps",
      "-a",
      "--filter",
      "label=inspectra.sandbox=true",
      "--format",
      "{{json .}}",
    ],
    {
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  if (res.status !== 0) {
    throw new Error((res.stderr || "Failed to list Docker containers").trim());
  }

  const rows = parseJsonLines<Record<string, string>>(res.stdout ?? "");
  return rows.map((r) => ({
    id: r.ID ?? "",
    name: r.Names ?? "",
    image: r.Image ?? "",
    status: r.Status ?? "",
    state: r.State ?? "",
    createdAt: r.CreatedAt ?? "",
    ports: r.Ports ?? "",
  }));
}

export function startDockerContainer(nameOrId: string): { name: string; status: string } {
  const safe = assertValidContainer(nameOrId);
  if (!isDockerAvailable()) throw new Error("Docker CLI/daemon is not available.");
  const res = spawnSync("docker", ["start", safe], {
    encoding: "utf8",
    timeout: 15_000,
  });
  if (res.status !== 0) {
    throw new Error(`Failed to start container ${safe}: ${(res.stderr || "").trim()}`);
  }
  return { name: safe, status: "started" };
}

export function stopDockerContainer(nameOrId: string): { name: string; status: string } {
  const safe = assertValidContainer(nameOrId);
  if (!isDockerAvailable()) throw new Error("Docker CLI/daemon is not available.");
  const res = spawnSync("docker", ["stop", safe], {
    encoding: "utf8",
    timeout: 20_000,
  });
  if (res.status !== 0) {
    throw new Error(`Failed to stop container ${safe}: ${(res.stderr || "").trim()}`);
  }
  return { name: safe, status: "stopped" };
}

export function removeDockerContainer(
  nameOrId: string,
  force: boolean = true,
): { name: string; removed: boolean } {
  const safe = assertValidContainer(nameOrId);
  if (!isDockerAvailable()) throw new Error("Docker CLI/daemon is not available.");
  const args = force ? ["rm", "-f", safe] : ["rm", safe];
  const res = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 15_000,
  });
  if (res.status !== 0) {
    throw new Error(`Failed to remove container ${safe}: ${(res.stderr || "").trim()}`);
  }
  return { name: safe, removed: true };
}

export function pruneInspectraContainers(): { stdout: string } {
  if (!isDockerAvailable()) throw new Error("Docker CLI/daemon is not available.");
  const res = spawnSync(
    "docker",
    ["container", "prune", "-f", "--filter", "label=inspectra.sandbox=true"],
    {
      encoding: "utf8",
      timeout: 20_000,
    },
  );
  if (res.status !== 0) {
    throw new Error(`Failed to prune containers: ${(res.stderr || "").trim()}`);
  }
  return { stdout: (res.stdout ?? "").trim() };
}

export class DockerSandboxAdapter {
  readonly containerName: string;
  private started = false;

  constructor(private readonly opts: DockerAdapterOptions) {
    this.containerName = opts.containerName;
  }

  start(): void {
    if (this.started) return;

    if (!isDockerAvailable()) {
      throw new Error(
        "SANDBOX_RUNTIME=docker is enabled, but Docker CLI/daemon is not available. Start Docker or set SANDBOX_RUNTIME=temp.",
      );
    }

    // Remove any stale container with the same name before launching
    spawnSync("docker", ["rm", "-f", this.containerName], {
      encoding: "utf8",
      timeout: 10_000,
    });

    const args = [
      "run",
      "-d",
      "--name",
      this.containerName,
      "--label",
      "inspectra.sandbox=true",
      "--network",
      this.opts.network,
      "--memory",
      this.opts.memory,
      "--cpus",
      this.opts.cpus,
      "--pids-limit",
      "256",
      "-w",
      "/workspace",
      "-v",
      `${this.opts.hostWorkspacePath}:/workspace`,
      this.opts.image,
      "tail",
      "-f",
      "/dev/null",
    ];

    const res = spawnSync("docker", args, {
      encoding: "utf8",
      timeout: 60_000,
    });

    if (res.status !== 0) {
      throw new Error(
        `Failed to start Docker sandbox container (${this.containerName}): ${(res.stderr || res.stdout || "").trim()}`,
      );
    }

    this.started = true;
  }

  exec(command: string, timeoutMs: number): SandboxCommandResult {
    const startedAt = Date.now();
    const res = spawnSync(
      "docker",
      ["exec", "-w", "/workspace", this.containerName, "sh", "-c", command],
      {
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: this.opts.maxOutputBytes,
      },
    );

    const timedOut =
      (res.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";

    return {
      command,
      exitCode: res.status,
      stdout: res.stdout ?? "",
      stderr: res.stderr ?? (res.error ? String(res.error.message) : ""),
      timedOut,
      durationMs: Date.now() - startedAt,
    };
  }

  destroy(): void {
    // Removes only the container layer — base image stays cached for fast reuse.
    spawnSync("docker", ["rm", "-f", this.containerName], {
      encoding: "utf8",
      timeout: 10_000,
    });
    this.started = false;
  }
}
