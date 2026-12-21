import path from "node:path";
import { SandboxManager, createSandboxSession } from "./manager";
import { resolveDefaultRuntime, type SandboxConfig, type SandboxInfo } from "./types";

const REAPER_INTERVAL_MS = 60_000;
const chatSandboxes = new Map<string, SandboxManager>();
let reaperTimer: ReturnType<typeof setInterval> | null = null;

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
  const chatId = config?.chatId?.trim();
  if (!chatId) {
    return {
      sandbox: createSandboxSession(config),
      persistent: false,
      reused: false,
    };
  }

  const desiredSource = path.resolve(config?.sourcePath ?? process.cwd());
  const desiredRuntime = config?.runtime ?? resolveDefaultRuntime();
  const existing = chatSandboxes.get(chatId);

  if (
    existing &&
    existing.sourcePath === desiredSource &&
    existing.runtime === desiredRuntime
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
    ...config,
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

export function cleanupAllSandboxes(): void {
  for (const [chatId, sbx] of chatSandboxes.entries()) {
    sbx.cleanup();
    chatSandboxes.delete(chatId);
  }
  if (reaperTimer) {
    clearInterval(reaperTimer);
    reaperTimer = null;
  }
}
