import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import {
  isDockerAvailable,
  listActiveSandboxes,
  listInspectraContainers,
} from "../modes/agents/sandbox";

export interface CgroupMemoryMetrics {
  version: "v2" | "v1";
  limitBytes: number;
  usedBytes: number;
  usedPct: number;
}

export interface ContainerResourceStat {
  id: string;
  name: string;
  cpuPct: string;
  memUsage: string;
  memPct: string;
  netIO: string;
  blockIO: string;
  pids: string;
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
  cgroup: CgroupMemoryMetrics | null;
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
    containers: ContainerResourceStat[];
  };
}

let prevCpuUsage = process.cpuUsage();
let prevWallHr = process.hrtime.bigint();

function sampleProcessCpuPct(cpuCount: number): number {
  const nowHr = process.hrtime.bigint();
  const elapsedUs = Number(nowHr - prevWallHr) / 1000;
  const delta = process.cpuUsage(prevCpuUsage);

  prevCpuUsage = process.cpuUsage();
  prevWallHr = nowHr;

  if (elapsedUs <= 0) return 0;
  const totalCpuUs = delta.user + delta.system;
  const pct = (totalCpuUs / (elapsedUs * Math.max(1, cpuCount))) * 100;
  return Math.max(0, Math.min(100, Number(pct.toFixed(1))));
}

function readNumberFile(filePath: string): number | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw || raw === "max") return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

function readCgroupMemory(hostTotalBytes: number): CgroupMemoryMetrics | null {
  if (process.platform !== "linux") return null;

  // cgroup v2
  const v2Limit = readNumberFile("/sys/fs/cgroup/memory.max");
  const v2Used = readNumberFile("/sys/fs/cgroup/memory.current");
  if (v2Limit && v2Used !== null && v2Limit < hostTotalBytes * 2) {
    return {
      version: "v2",
      limitBytes: v2Limit,
      usedBytes: v2Used,
      usedPct: Number(((v2Used / v2Limit) * 100).toFixed(1)),
    };
  }

  // cgroup v1
  const v1Limit = readNumberFile("/sys/fs/cgroup/memory/memory.limit_in_bytes");
  const v1Used = readNumberFile("/sys/fs/cgroup/memory/memory.usage_in_bytes");
  if (v1Limit && v1Used !== null && v1Limit < hostTotalBytes * 2) {
    return {
      version: "v1",
      limitBytes: v1Limit,
      usedBytes: v1Used,
      usedPct: Number(((v1Used / v1Limit) * 100).toFixed(1)),
    };
  }

  return null;
}

function readDockerContainerStats(): ContainerResourceStat[] {
  const containers = listInspectraContainers();
  const runningNames = containers
    .filter((c) => c.state.toLowerCase() === "running" && c.name)
    .map((c) => c.name);

  if (runningNames.length === 0) return [];

  const res = spawnSync(
    "docker",
    ["stats", "--no-stream", "--format", "{{json .}}", ...runningNames],
    { encoding: "utf8", timeout: 10_000 },
  );
  if (res.status !== 0) return [];

  return (res.stdout ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const row = JSON.parse(line) as Record<string, string>;
        return [
          {
            id: row.ID ?? "",
            name: row.Name ?? "",
            cpuPct: row.CPUPerc ?? "0%",
            memUsage: row.MemUsage ?? "",
            memPct: row.MemPerc ?? "0%",
            netIO: row.NetIO ?? "",
            blockIO: row.BlockIO ?? "",
            pids: row.PIDs ?? "",
          },
        ];
      } catch {
        return [];
      }
    });
}

export function collectEngineMetrics(): EngineMetrics {
  const cpuCount = os.cpus().length || 1;
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
  const usedMemPct = Number(((usedMemBytes / Math.max(1, totalMemBytes)) * 100).toFixed(1));
  const load = os.loadavg();
  const mem = process.memoryUsage();
  const dockerAvailable = isDockerAvailable();

  return {
    timestamp: new Date().toISOString(),
    host: {
      platform: os.platform(),
      arch: os.arch(),
      cpuCount,
      loadAvg: [
        Number((load[0] ?? 0).toFixed(2)),
        Number((load[1] ?? 0).toFixed(2)),
        Number((load[2] ?? 0).toFixed(2)),
      ],
      totalMemBytes,
      freeMemBytes,
      usedMemBytes,
      usedMemPct,
      uptimeSec: Math.floor(os.uptime()),
    },
    cgroup: readCgroupMemory(totalMemBytes),
    process: {
      pid: process.pid,
      uptimeSec: Math.floor(process.uptime()),
      cpuPct: sampleProcessCpuPct(cpuCount),
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
    },
    sandboxes: {
      activeCount: listActiveSandboxes().length,
      dockerAvailable,
      containers: dockerAvailable ? readDockerContainerStats() : [],
    },
  };
}
