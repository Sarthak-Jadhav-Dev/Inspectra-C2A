import { spawnSync } from "node:child_process";
import type { SandboxCommandResult } from "./types";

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

export function isDockerAvailable(): boolean {
  const res = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
    encoding: "utf8",
    timeout: 5_000,
  });
  return res.status === 0;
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
