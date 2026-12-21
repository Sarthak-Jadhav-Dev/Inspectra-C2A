import path from "node:path";
import { SandboxManager, createSandboxSession } from "./manager";
import {
  resolveDefaultRuntime,
  type SandboxConfig,
  type SandboxInfo,
  type SandboxRuntime,
} from "./types";

const REAPER_INTERVAL_MS = 60_000;
const chatSandboxes = new Map<string, SandboxManager>();
let reaperTimer: ReturnType<typeof setInterval> | null = null;

export interface SandboxRuntimeSettings {
  defaultRuntime: SandboxRuntime;
  defaultImage: string;
  dockerNetwork: string;
  dockerMemory: string;
  dockerCpus: string;
  idleTtlMs: number;
}

const runtimeSettings: SandboxRuntimeSettings = {
  defaultRuntime: resolveDefaultRuntime(),
  defaultImage: process.env.SANDBOX_DOCKER_IMAGE ?? "oven/bun:1-alpine",
  dockerNetwork: process.env.SANDBOX_DOCKER_NETWORK ?? "none",
  dockerMemory: process.env.SANDBOX_DOCKER_MEMORY ?? "1g",
  dockerCpus: process.env.SANDBOX_DOCKER_CPUS ?? "1.0",
  idleTtlMs: Number(process.env.SANDBOX_IDLE_TTL_MS ?? 20 * 60 * 1000),
};

export function getSandboxRuntimeSettings(): SandboxRuntimeSettings {
  return { ...runtimeSettings };
}

export function updateSandboxRuntimeSettings(
  patch: Partial<SandboxRuntimeSettings>,
): SandboxRuntimeSettings {
  if (patch.defaultRuntime === "temp" || patch.defaultRuntime === "docker") {
    runtimeSettings.defaultRuntime = patch.defaultRuntime;
  }
  if (patch.defaultImage && patch.defaultImage.trim()) {
    runtimeSettings.defaultImage = patch.defaultImage.trim();
  }
  if (patch.dockerNetwork && patch.dockerNetwork.trim()) {
    runtimeSettings.dockerNetwork = patch.dockerNetwork.trim();
  }
  if (patch.dockerMemory && patch.dockerMemory.trim()) {
    runtimeSettings.dockerMemory = patch.dockerMemory.trim();
  }
  if (patch.dockerCpus && patch.dockerCpus.trim()) {
    runtimeSettings.dockerCpus = patch.dockerCpus.trim();
  }
  if (
    typeof patch.idleTtlMs === "number" &&
    Number.isFinite(patch.idleTtlMs) &&
    patch.idleTtlMs >= 60_000
  ) {
    runtimeSettings.idleTtlMs = Math.round(patch.idleTtlMs);
  }
  return getSandboxRuntimeSettings();
}

function ensureReaper(): void {
  if (reaperTimer) return;
  reaperTimer = setInterval(() => {
    const now = Date.now();
    for (const [chatId, sbx] of chatSandboxes.entries()) {
      if (now - sbx.lastUsedTimestamp >= sbx.idleTtlMs) {
        sbx.cleanup();
        chatSandboxes.delete(chatId);
      }
    }
    if (chatSandboxes.size === 0 && reaperTimer) {
      clearInterval(reaperTimer);
      reaperTimer = null;
    }
  }, REAPER_INTERVAL_MS);
  reaperTimer.unref?.();
}

export interface AcquiredSandbox {
  sandbox: SandboxManager;
  persistent: boolean;
  reused: boolean;
}

/**
 * Returns a persistent 1-to-1 sandbox for a given `chatId` (auto-reaped after idle TTL),
 * or an ephemeral per-request sandbox when no `chatId` is provided.
 */
export function acquireSandbox(
  config?: Partial<SandboxConfig>,
): AcquiredSandbox {
  const desiredRuntime = config?.runtime ?? runtimeSettings.defaultRuntime;
  const resolvedConfig: Partial<SandboxConfig> = {
    dockerImage: runtimeSettings.defaultImage,
    dockerNetwork: runtimeSettings.dockerNetwork,
    dockerMemory: runtimeSettings.dockerMemory,
    dockerCpus: runtimeSettings.dockerCpus,
    idleTtlMs: runtimeSettings.idleTtlMs,
    ...config,
    runtime: desiredRuntime,
  };

  const chatId = resolvedConfig.chatId?.trim();
  if (!chatId) {
    return {
      sandbox: createSandboxSession(resolvedConfig),
      persistent: false,
      reused: false,
    };
  }

  const desiredSource = path.resolve(resolvedConfig.sourcePath ?? process.cwd());
  const existing = chatSandboxes.get(chatId);

  if (
    existing &&
    existing.sourcePath === desiredSource &&
    existing.runtime === desiredRuntime &&
    (desiredRuntime !== "docker" ||
      existing.dockerImage === resolvedConfig.dockerImage)
  ) {
    existing.touch();
    existing.captureBaseline();
    return {
      sandbox: existing,
      persistent: true,
      reused: true,
    };
  }

  if (existing) {
    existing.cleanup();
    chatSandboxes.delete(chatId);
  }

  const sandbox = createSandboxSession({
    ...resolvedConfig,
    chatId,
    sourcePath: desiredSource,
    runtime: desiredRuntime,
    keepOnExit: true,
  });

  chatSandboxes.set(chatId, sandbox);
  ensureReaper();

  return {
    sandbox,
    persistent: true,
    reused: false,
  };
}

export function releaseSandbox(acquired: AcquiredSandbox): void {
  if (!acquired.persistent) {
    acquired.sandbox.cleanup();
  } else {
    acquired.sandbox.touch();
  }
}

export function resetChatSandbox(chatId: string): SandboxInfo | null {
  const sbx = chatSandboxes.get(chatId);
  if (!sbx) return null;
  sbx.reset();
  return sbx.getInfo();
}

export function destroyChatSandbox(chatId: string): boolean {
  const sbx = chatSandboxes.get(chatId);
  if (!sbx) return false;
  sbx.cleanup();
  chatSandboxes.delete(chatId);
  return true;
}

export function listActiveSandboxes(): SandboxInfo[] {
  return [...chatSandboxes.values()].map((sbx) => sbx.getInfo());
}

export function cleanupAllSandboxes(): number {
  const count = chatSandboxes.size;
  for (const [chatId, sbx] of chatSandboxes.entries()) {
    sbx.cleanup();
    chatSandboxes.delete(chatId);
  }
  if (reaperTimer) {
    clearInterval(reaperTimer);
    reaperTimer = null;
  }
  return count;
}
