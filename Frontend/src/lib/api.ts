import type {
  ApiKeyInfo,
  ByokProvider,
  ByokRuntimePayload,
  Chat,
  ChatMessage,
  CloudByokKey,
  EngineMetrics,
  GitCommandResult,
  GithubIssue,
  GithubPR,
  HarnessMode,
  PendingApproval,
  Plan,
  Project,
  ProviderCatalogEntry,
  SandboxImagesResponse,
  SandboxInfo,
  SandboxRuntime,
  SandboxRuntimeSettings,
  SandboxesOverview,
  TelegramStatus,
  User,
} from "./types";

export const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "inspectra_jwt";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const msg =
      (data as { error?: string } | null)?.error ??
      `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, data);
  }

  return data as T;
}

export const api = {
  auth: {
    register: (body: { name: string; email: string; password: string }) =>
      apiFetch<{ token: string; user: User }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    login: (body: { email: string; password: string }) =>
      apiFetch<{ token: string; user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    me: () => apiFetch<{ user: User }>("/api/auth/me"),
    logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
    googleUrl: () => `${BACKEND_URL}/api/auth/google`,
    githubUrl: () => `${BACKEND_URL}/api/auth/github`,
  },

  projects: {
    list: () => apiFetch<{ projects: Project[] }>("/api/projects"),
    open: (body: {
      name: string;
      path: string;
      description?: string;
      repoOwner?: string;
      repoName?: string;
    }) =>
      apiFetch<{ project: Project }>("/api/projects", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    touch: (id: string) =>
      apiFetch<{ project: Project }>(`/api/projects/${id}/open`, {
        method: "POST",
      }),
    remove: (id: string) =>
      apiFetch<{ deleted: boolean }>(`/api/projects/${id}`, {
        method: "DELETE",
      }),
  },

  chats: {
    list: (projectId?: string) =>
      apiFetch<{ chats: Chat[] }>(
        projectId ? `/api/chats?projectId=${encodeURIComponent(projectId)}` : "/api/chats",
      ),
    create: (body: { title?: string; projectId?: string }) =>
      apiFetch<{ chat: Chat }>("/api/chats", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    get: (id: string) =>
      apiFetch<{ chat: Chat; messages: ChatMessage[] }>(`/api/chats/${id}`),
    sendMessage: (
      chatId: string,
      body: {
        query: string;
        overrideMode?: HarnessMode;
        autoApply?: boolean;
        maxSteps?: number;
        byokKeyId?: string;
        byokConfig?: ByokRuntimePayload;
      },
    ) =>
      apiFetch<{
        chat: Chat;
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
        engineResponse: Record<string, unknown>;
      }>(`/api/chats/${chatId}/messages`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      apiFetch<{ deleted: boolean }>(`/api/chats/${id}`, {
        method: "DELETE",
      }),
  },

  keys: {
    list: () => apiFetch<{ keys: CloudByokKey[] }>("/api/keys"),
    create: (body: {
      label: string;
      provider: ByokProvider;
      model: string;
      apiKey: string;
      baseUrl?: string;
      isDefault?: boolean;
    }) =>
      apiFetch<{ key: CloudByokKey }>("/api/keys", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    select: (id: string) =>
      apiFetch<{ key: CloudByokKey }>(`/api/keys/${id}/select`, {
        method: "POST",
      }),
    remove: (id: string) =>
      apiFetch<{ deleted: boolean }>(`/api/keys/${id}`, {
        method: "DELETE",
      }),
  },

  telegram: {
    status: () => apiFetch<TelegramStatus>("/api/telegram/status"),
    enable: (body: { botToken?: string; ownerChatId: string }) =>
      apiFetch<TelegramStatus>("/api/telegram/enable", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    disable: () =>
      apiFetch<{ enabled: boolean; running: boolean }>("/api/telegram/disable", {
        method: "POST",
      }),
    remove: () =>
      apiFetch<{ deleted: boolean }>("/api/telegram", {
        method: "DELETE",
      }),
  },

  engine: {
    modelProviders: () =>
      apiFetch<{ providers: ProviderCatalogEntry[] }>(
        "/api/engine/models/providers",
      ),
    approvals: () =>
      apiFetch<{ approvals: PendingApproval[] }>("/api/engine/approvals"),
    getApproval: (id: string) =>
      apiFetch<PendingApproval>(`/api/engine/approvals/${id}`),
    approve: (id: string, actionIds?: string[]) =>
      apiFetch<{ found: boolean; applied: boolean; errors: string[] }>(
        `/api/engine/approvals/${id}/approve`,
        {
          method: "POST",
          body: JSON.stringify(actionIds ? { actionIds } : {}),
        },
      ),
    reject: (id: string) =>
      apiFetch<{ rejected: boolean }>(`/api/engine/approvals/${id}/reject`, {
        method: "POST",
      }),
    executePlan: (body: {
      plan: Plan;
      selectedStepIds?: string[];
      codebasePath?: string;
    }) =>
      apiFetch<Record<string, unknown>>("/api/engine/plan/execute", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    gitStatus: (cwd?: string) =>
      apiFetch<GitCommandResult>(
        cwd
          ? `/api/engine/github/status?cwd=${encodeURIComponent(cwd)}`
          : "/api/engine/github/status",
      ),
    gitDiff: (cwd?: string, staged?: boolean) => {
      const params = new URLSearchParams();
      if (cwd) params.set("cwd", cwd);
      if (staged) params.set("staged", "true");
      const qs = params.toString();
      return apiFetch<GitCommandResult>(
        `/api/engine/github/diff${qs ? `?${qs}` : ""}`,
      );
    },
    gitLog: (cwd?: string, limit = 10) => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (cwd) params.set("cwd", cwd);
      return apiFetch<GitCommandResult>(`/api/engine/github/log?${params.toString()}`);
    },
    githubIssues: (opts?: { cwd?: string; owner?: string; repo?: string }) => {
      const params = new URLSearchParams();
      if (opts?.cwd) params.set("cwd", opts.cwd);
      if (opts?.owner) params.set("owner", opts.owner);
      if (opts?.repo) params.set("repo", opts.repo);
      const qs = params.toString();
      return apiFetch<{ issues: GithubIssue[] }>(
        `/api/engine/github/issues${qs ? `?${qs}` : ""}`,
      );
    },
    githubPrs: (opts?: { cwd?: string; owner?: string; repo?: string }) => {
      const params = new URLSearchParams();
      if (opts?.cwd) params.set("cwd", opts.cwd);
      if (opts?.owner) params.set("owner", opts.owner);
      if (opts?.repo) params.set("repo", opts.repo);
      const qs = params.toString();
      return apiFetch<{ pullRequests: GithubPR[] }>(
        `/api/engine/github/prs${qs ? `?${qs}` : ""}`,
      );
    },
    statsKeys: () => apiFetch<{ keys: ApiKeyInfo[] }>("/api/engine/stats/keys"),
    metrics: () => apiFetch<EngineMetrics>("/api/engine/metrics"),

    sandboxes: {
      overview: () => apiFetch<SandboxesOverview>("/api/engine/sandboxes"),
      updateConfig: (patch: Partial<SandboxRuntimeSettings>) =>
        apiFetch<{ settings: SandboxRuntimeSettings }>(
          "/api/engine/sandboxes/config",
          {
            method: "PATCH",
            body: JSON.stringify(patch),
          },
        ),
      create: (body: {
        chatId: string;
        sourcePath?: string;
        runtime?: SandboxRuntime;
        dockerImage?: string;
      }) =>
        apiFetch<{ reused: boolean; sandbox: SandboxInfo }>(
          "/api/engine/sandboxes",
          {
            method: "POST",
            body: JSON.stringify(body),
          },
        ),
      reset: (chatId: string) =>
        apiFetch<{ sandbox: SandboxInfo }>(
          `/api/engine/sandboxes/${encodeURIComponent(chatId)}/reset`,
          { method: "POST" },
        ),
      destroy: (chatId: string) =>
        apiFetch<{ chatId: string; destroyed: boolean }>(
          `/api/engine/sandboxes/${encodeURIComponent(chatId)}`,
          { method: "DELETE" },
        ),
      cleanupAll: () =>
        apiFetch<{ removed: number }>("/api/engine/sandboxes/cleanup", {
          method: "POST",
        }),
      images: () =>
        apiFetch<SandboxImagesResponse>("/api/engine/sandboxes/images"),
      pullImage: (image: string) =>
        apiFetch<{ image: string; stdout: string; stderr: string }>(
          "/api/engine/sandboxes/images/pull",
          {
            method: "POST",
            body: JSON.stringify({ image }),
          },
        ),
      removeImage: (image: string, force = false) =>
        apiFetch<{ removed: string; stdout: string }>(
          "/api/engine/sandboxes/images",
          {
            method: "DELETE",
            body: JSON.stringify({ image, force }),
          },
        ),
      startContainer: (name: string) =>
        apiFetch<{ name: string; status: string }>(
          `/api/engine/sandboxes/containers/${encodeURIComponent(name)}/start`,
          { method: "POST" },
        ),
      stopContainer: (name: string) =>
        apiFetch<{ name: string; status: string }>(
          `/api/engine/sandboxes/containers/${encodeURIComponent(name)}/stop`,
          { method: "POST" },
        ),
      removeContainer: (name: string, force = true) =>
        apiFetch<{ name: string; removed: boolean }>(
          `/api/engine/sandboxes/containers/${encodeURIComponent(name)}?force=${force}`,
          { method: "DELETE" },
        ),
      pruneContainers: () =>
        apiFetch<{ stdout: string }>("/api/engine/sandboxes/containers/prune", {
          method: "POST",
        }),
    },
  },
};
