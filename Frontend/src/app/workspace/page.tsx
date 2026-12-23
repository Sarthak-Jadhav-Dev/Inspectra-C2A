"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  Box,
  Check,
  FolderGit2,
  FolderPlus,
  GitBranch,
  KeyRound,
  ListChecks,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { DiffView } from "@/components/DiffView";
import { MetricsPanel } from "@/components/MetricsPanel";
import { ModelsTab } from "@/components/ModelsTab";
import { SandboxesTab } from "@/components/SandboxesTab";
import { TelegramTab } from "@/components/TelegramTab";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  getActiveByokRef,
  loadLocalByokKeys,
  setActiveByokRef,
} from "@/lib/byok";
import type {
  ApiKeyInfo,
  Chat,
  ChatMessage,
  CloudByokKey,
  GitCommandResult,
  GithubIssue,
  GithubPR,
  HarnessMode,
  LocalByokKey,
  PendingApproval,
  Plan,
  Project,
  ProviderCatalogEntry,
} from "@/lib/types";

type Tab = "chat" | "approvals" | "sandboxes" | "keys" | "telegram" | "github" | "stats";

const MODE_META: Record<
  HarnessMode,
  { label: string; badge: string; icon: typeof Search }
> = {
  ask: { label: "Ask", badge: "bg-[#eff6ff] text-[#1d4ed8]", icon: Search },
  plan: { label: "Plan", badge: "bg-[#f5f3ff] text-[#6d28d9]", icon: ListChecks },
  sandbox: { label: "Sandbox", badge: "bg-[#f0fdf4] text-[#15803d]", icon: Box },
  github: {
    label: "GitHub",
    badge: "bg-[#fff7ed] text-[#c2410c]",
    icon: GitBranch,
  },
};

export default function WorkspacePage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();

  const [tab, setTab] = useState<Tab>("chat");
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [showAddProject, setShowAddProject] = useState(false);
  const [projName, setProjName] = useState("");
  const [projPath, setProjPath] = useState("");
  const [projRepoOwner, setProjRepoOwner] = useState("");
  const [projRepoName, setProjRepoName] = useState("");

  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [overrideMode, setOverrideMode] = useState<HarnessMode | "auto">("auto");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);

  const [gitStatus, setGitStatus] = useState<GitCommandResult | null>(null);
  const [gitDiff, setGitDiff] = useState<GitCommandResult | null>(null);
  const [gitLog, setGitLog] = useState<GitCommandResult | null>(null);
  const [issues, setIssues] = useState<GithubIssue[]>([]);
  const [prs, setPrs] = useState<GithubPR[]>([]);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [githubLoading, setGithubLoading] = useState(false);

  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [approvalsLoading, setApprovalsLoading] = useState(false);

  const [providers, setProviders] = useState<ProviderCatalogEntry[]>([]);
  const [cloudByokKeys, setCloudByokKeys] = useState<CloudByokKey[]>([]);
  const [localByokKeys, setLocalByokKeys] = useState<LocalByokKey[]>([]);
  const [activeByokRef, setActiveByokRefState] = useState<string | null>(null);
  const [byokLoading, setByokLoading] = useState(false);

  const activeProject = projects.find((p) => p._id === activeProjectId) ?? null;

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/auth");
    }
  }, [authLoading, user, router]);

  const loadProjects = useCallback(async () => {
    const res = await api.projects.list();
    setProjects(res.projects);
    setActiveProjectId((prev) =>
      prev && res.projects.some((p) => p._id === prev)
        ? prev
        : (res.projects[0]?._id ?? null),
    );
  }, []);

  const loadChats = useCallback(async (projectId?: string | null) => {
    const res = await api.chats.list(projectId ?? undefined);
    setChats(res.chats);
    setActiveChatId((prev) =>
      prev && res.chats.some((c) => c._id === prev)
        ? prev
        : (res.chats[0]?._id ?? null),
    );
  }, []);

  const loadApprovals = useCallback(async () => {
    setApprovalsLoading(true);
    try {
      const res = await api.engine.approvals();
      setApprovals(res.approvals);
    } catch {
      // Engine may be offline
    } finally {
      setApprovalsLoading(false);
    }
  }, []);

  const loadByok = useCallback(async () => {
    setByokLoading(true);
    setLocalByokKeys(loadLocalByokKeys());
    setActiveByokRefState(getActiveByokRef());
    try {
      const [cloudRes, provRes] = await Promise.allSettled([
        api.keys.list(),
        api.engine.modelProviders(),
      ]);
      if (cloudRes.status === "fulfilled") {
        setCloudByokKeys(cloudRes.value.keys);
        if (!getActiveByokRef()) {
          const def = cloudRes.value.keys.find((k) => k.isDefault);
          if (def) {
            setActiveByokRef(`cloud:${def.id}`);
            setActiveByokRefState(`cloud:${def.id}`);
          }
        }
      }
      if (provRes.status === "fulfilled") {
        setProviders(provRes.value.providers);
      }
    } finally {
      setByokLoading(false);
    }
  }, []);

  const handleSelectActiveByok = useCallback(async (ref: string | null) => {
    setActiveByokRef(ref);
    setActiveByokRefState(ref);
    if (ref?.startsWith("cloud:")) {
      const id = ref.slice("cloud:".length);
      try {
        await api.keys.select(id);
      } catch {
        // Non-fatal
      }
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadProjects();
    void loadApprovals();
    void loadByok();
  }, [user, loadProjects, loadApprovals, loadByok]);

  useEffect(() => {
    if (!user) return;
    void loadChats(activeProjectId);
  }, [user, activeProjectId, loadChats]);

  useEffect(() => {
    if (!user || !activeChatId) {
      setMessages([]);
      return;
    }
    api.chats
      .get(activeChatId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [user, activeChatId]);

  const loadGithub = useCallback(async () => {
    setGithubLoading(true);
    setGithubError(null);
    const cwd = activeProject?.path;
    const owner = activeProject?.repoOwner;
    const repo = activeProject?.repoName;
    try {
      const [st, df, lg] = await Promise.all([
        api.engine.gitStatus(cwd),
        api.engine.gitDiff(cwd),
        api.engine.gitLog(cwd, 12),
      ]);
      setGitStatus(st);
      setGitDiff(df);
      setGitLog(lg);
      try {
        const [iss, pr] = await Promise.all([
          api.engine.githubIssues({ cwd, owner, repo }),
          api.engine.githubPrs({ cwd, owner, repo }),
        ]);
        setIssues(iss.issues);
        setPrs(pr.pullRequests);
      } catch {
        setIssues([]);
        setPrs([]);
      }
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : "Failed to load git info");
    } finally {
      setGithubLoading(false);
    }
  }, [activeProject]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const res = await api.engine.statsKeys();
      setKeys(res.keys);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : "Failed to load stats");
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (tab === "approvals") void loadApprovals();
    if (tab === "github") void loadGithub();
    if (tab === "stats") void loadStats();
  }, [tab, user, loadApprovals, loadGithub, loadStats]);

  async function handleAddProject(e: FormEvent) {
    e.preventDefault();
    if (!projName.trim() || !projPath.trim()) return;
    const res = await api.projects.open({
      name: projName.trim(),
      path: projPath.trim(),
      repoOwner: projRepoOwner.trim() || undefined,
      repoName: projRepoName.trim() || undefined,
    });
    setProjName("");
    setProjPath("");
    setProjRepoOwner("");
    setProjRepoName("");
    setShowAddProject(false);
    await loadProjects();
    setActiveProjectId(res.project._id);
  }

  async function handleDeleteProject(id: string) {
    await api.projects.remove(id);
    await loadProjects();
  }

  async function handleNewChat() {
    const res = await api.chats.create({
      title: "New Chat",
      projectId: activeProjectId ?? undefined,
    });
    await loadChats(activeProjectId);
    setActiveChatId(res.chat._id);
    setTab("chat");
  }

  async function handleDeleteChat(id: string) {
    await api.chats.remove(id);
    await loadChats(activeProjectId);
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || sending) return;
    setChatError(null);
    setSending(true);
    try {
      let chatId = activeChatId;
      if (!chatId) {
        const created = await api.chats.create({
          title: trimmed.slice(0, 60),
          projectId: activeProjectId ?? undefined,
        });
        chatId = created.chat._id;
        setActiveChatId(chatId);
      }

      let byokKeyId: string | undefined;
      let byokConfig:
        | {
            provider: LocalByokKey["provider"];
            model: string;
            apiKey: string;
            baseUrl?: string;
          }
        | undefined;

      if (activeByokRef?.startsWith("cloud:")) {
        byokKeyId = activeByokRef.slice("cloud:".length);
      } else if (activeByokRef?.startsWith("local:")) {
        const localId = activeByokRef.slice("local:".length);
        const found = localByokKeys.find((k) => k.id === localId);
        if (found) {
          byokConfig = {
            provider: found.provider,
            model: found.model,
            apiKey: found.apiKey,
            ...(found.baseUrl ? { baseUrl: found.baseUrl } : {}),
          };
        }
      }

      const res = await api.chats.sendMessage(chatId, {
        query: trimmed,
        overrideMode: overrideMode === "auto" ? undefined : overrideMode,
        ...(byokKeyId ? { byokKeyId } : {}),
        ...(byokConfig ? { byokConfig } : {}),
      });

      setQuery("");
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      await loadChats(activeProjectId);
      await loadApprovals();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to send query");
    } finally {
      setSending(false);
    }
  }

  async function handleExecutePlan(plan: Plan) {
    setSending(true);
    setChatError(null);
    try {
      await api.engine.executePlan({
        plan,
        codebasePath: activeProject?.path,
      });
      await loadApprovals();
      setTab("approvals");
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to execute plan");
    } finally {
      setSending(false);
    }
  }

  async function handleApprove(id: string) {
    setApprovalBusy(id);
    try {
      await api.engine.approve(id);
      await loadApprovals();
    } finally {
      setApprovalBusy(null);
    }
  }

  async function handleReject(id: string) {
    setApprovalBusy(id);
    try {
      await api.engine.reject(id);
      await loadApprovals();
    } finally {
      setApprovalBusy(null);
    }
  }

  if (authLoading || !user) {
    return (
      <main className="min-h-screen bg-[#fbfaf7] flex flex-col items-center justify-center gap-3">
        <PulseDots label="Loading workspace" />
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#fbfaf7] text-[#141414] flex flex-col">
      {/* Top nav bar matching Hero pill grammar */}
      <header className="sticky top-0 z-20 h-16 border-b border-[#ebe9e4] bg-[#fbfaf7]/95 backdrop-blur px-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href="/"
            className="text-[20px] font-semibold tracking-[-0.035em] text-[#121212] shrink-0"
          >
            Inspectra<sup className="text-[10px] font-medium ml-0.5">°</sup>
          </Link>
          {activeProject && (
            <div className="hidden sm:flex items-center gap-2 rounded-full bg-white px-3 py-1 border border-[#ebe9e4] text-[12.5px] min-w-0">
              <FolderGit2 className="w-3.5 h-3.5 text-[#6f6e6a] shrink-0" />
              <span className="font-medium truncate">{activeProject.name}</span>
              <span className="font-mono text-[11px] text-[#8b8a87] truncate max-w-50">
                {activeProject.path}
              </span>
            </div>
          )}
        </div>

        <nav className="flex items-center rounded-full bg-[#f5f3ee] p-1 border border-[#ebe9e4]">
          {(
            [
              ["chat", "Chat", MessageSquare],
              ["approvals", "Approvals", ShieldAlert],
              ["sandboxes", "Sandboxes", Box],
              ["keys", "Keys", KeyRound],
              ["telegram", "Telegram", Send],
              ["github", "GitHub", GitBranch],
              ["stats", "Stats", Activity],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex items-center gap-1.5 h-8 px-3.5 rounded-full text-[13px] font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-[#6f6e6a] hover:text-[#141414]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{label}</span>
                {key === "approvals" && approvals.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#c2410c] px-1.5 py-0.2 font-mono text-[10px] text-white tabular-nums">
                    {approvals.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex flex-col items-end">
            <span className="text-[13px] font-medium leading-tight">
              {user.name}
            </span>
            <span className="text-[11px] text-[#8b8a87] leading-tight">
              {user.email}
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace("/");
            }}
            title="Sign out"
            className="grid h-9 w-9 place-items-center rounded-full border border-[#ebe9e4] bg-white text-[#5c5a56] hover:text-[#141414] hover:bg-[#f1efea] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar: Projects + Chats */}
        <aside
          data-lenis-prevent
          className="hidden lg:flex w-68 shrink-0 flex-col border-r border-[#ebe9e4] bg-[#f8f6f2] p-4 gap-6 overflow-y-auto"
        >
          {/* Projects */}
          <div>
            <div className="flex items-center justify-between mb-2.5 px-1">
              <span className="text-[12px] font-medium text-[#6f6e6a]">
                Projects
              </span>
              <button
                type="button"
                onClick={() => setShowAddProject((v) => !v)}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-[#ebe9e4] text-[#5c5a56] cursor-pointer"
                title="Open project"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showAddProject && (
              <form
                onSubmit={handleAddProject}
                className="mb-3 rounded-2xl bg-white border border-[#ebe9e4] p-3 space-y-2"
              >
                <input
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Project name"
                  className="w-full h-8 rounded-lg border border-[#e4e1db] bg-[#fbfaf7] px-2.5 text-[12.5px] focus:outline-none focus:border-[#141414]"
                />
                <input
                  required
                  value={projPath}
                  onChange={(e) => setProjPath(e.target.value)}
                  placeholder="Local path (e.g. D:/repo)"
                  className="w-full h-8 rounded-lg border border-[#e4e1db] bg-[#fbfaf7] px-2.5 font-mono text-[11.5px] focus:outline-none focus:border-[#141414]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={projRepoOwner}
                    onChange={(e) => setProjRepoOwner(e.target.value)}
                    placeholder="Owner (opt)"
                    className="w-full h-8 rounded-lg border border-[#e4e1db] bg-[#fbfaf7] px-2 text-[11.5px] focus:outline-none focus:border-[#141414]"
                  />
                  <input
                    value={projRepoName}
                    onChange={(e) => setProjRepoName(e.target.value)}
                    placeholder="Repo (opt)"
                    className="w-full h-8 rounded-lg border border-[#e4e1db] bg-[#fbfaf7] px-2 text-[11.5px] focus:outline-none focus:border-[#141414]"
                  />
                </div>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="submit"
                    className="flex-1 h-8 rounded-full bg-[#141414] text-white text-[12px] font-medium cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddProject(false)}
                    className="h-8 px-3 rounded-full border border-[#ebe9e4] text-[12px] text-[#5c5a56] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {projects.length === 0 ? (
                <p className="px-2 py-2 text-[12.5px] text-[#8b8a87]">
                  No projects opened yet.
                </p>
              ) : (
                projects.map((p) => (
                  <div
                    key={p._id}
                    className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                      p._id === activeProjectId
                        ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.05),inset_0_0_0_1px_#ebe9e4]"
                        : "text-[#5c5a56] hover:bg-[#f1efea]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveProjectId(p._id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="font-mono text-[10.5px] text-[#8b8a87] truncate">
                        {p.path}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(p._id)}
                      className="opacity-0 group-hover:opacity-100 text-[#8b8a87] hover:text-[#b91c1c] cursor-pointer"
                      title="Remove project"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Chats */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between mb-2.5 px-1">
              <span className="text-[12px] font-medium text-[#6f6e6a]">
                Conversations
              </span>
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2a2a2a] cursor-pointer"
              >
                <Plus className="w-3 h-3" /> New
              </button>
            </div>
            <div className="space-y-1 overflow-y-auto">
              {chats.length === 0 ? (
                <p className="px-2 py-2 text-[12.5px] text-[#8b8a87]">
                  Start a chat by sending any query.
                </p>
              ) : (
                chats.map((c) => (
                  <div
                    key={c._id}
                    className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                      c._id === activeChatId
                        ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.05),inset_0_0_0_1px_#ebe9e4]"
                        : "text-[#5c5a56] hover:bg-[#f1efea]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChatId(c._id);
                        setTab("chat");
                      }}
                      className="flex-1 text-left truncate cursor-pointer"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteChat(c._id)}
                      className="opacity-0 group-hover:opacity-100 text-[#8b8a87] hover:text-[#b91c1c] cursor-pointer"
                      title="Delete chat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        {/* Main Workspace Canvas */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {tab === "chat" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
                <div className="mx-auto max-w-3xl space-y-5">
                  {messages.length === 0 ? (
                    <div className="py-16 text-center">
                      <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-[-0.04em] text-[#121212]">
                        Ask, plan, <span className="italic font-normal">or build.</span>
                      </h1>
                      <p className="mt-3 text-[15px] text-[#6f6e6a] max-w-md mx-auto">
                        Every query is automatically routed by the Harness into Ask,
                        Plan, Sandbox, or GitHub — nothing hits disk without approval.
                      </p>
                      <div className="mt-8 flex flex-wrap justify-center gap-2">
                        {[
                          "How does authentication work in this project?",
                          "Plan a refactor for the approval flow",
                          "Fix failing tests in the sandbox",
                          "Show open pull requests and git status",
                        ].map((sample) => (
                          <button
                            key={sample}
                            type="button"
                            onClick={() => setQuery(sample)}
                            className="rounded-full bg-white px-4 py-2 text-[13px] text-[#3a3936] border border-[#ebe9e4] hover:bg-[#f5f3ee] transition-colors cursor-pointer"
                          >
                            {sample}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m._id}
                        className={
                          m.role === "user"
                            ? "flex justify-end"
                            : "flex justify-start"
                        }
                      >
                        <div
                          className={
                            m.role === "user"
                              ? "max-w-[82%] rounded-[20px] bg-[#141414] px-5 py-3.5 text-[14.5px] leading-relaxed text-white"
                              : "w-full rounded-[22px] bg-white border border-[#ebe9e4] p-5 shadow-[0_12px_28px_-24px_rgba(40,35,25,0.2)]"
                          }
                        >
                          {m.role === "assistant" && m.routeDecision && (
                            <div className="flex flex-wrap items-center gap-2 mb-3 pb-3 border-b border-[#f1efea]">
                              <span
                                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase ${
                                  MODE_META[m.routeDecision.mode]?.badge ??
                                  "bg-[#f5f3ee] text-[#141414]"
                                }`}
                              >
                                {m.routeDecision.mode}
                              </span>
                              <span className="font-mono text-[11px] text-[#8b8a87] tabular-nums">
                                {(m.routeDecision.confidence * 100).toFixed(0)}% conf
                              </span>
                              {m.sandboxId && (
                                <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5 font-mono text-[11px] text-[#5c5a56]">
                                  {m.sandboxId}
                                </span>
                              )}
                              <span className="text-[12px] text-[#6f6e6a]">
                                {m.routeDecision.reasoning}
                              </span>
                            </div>
                          )}

                          <div className="whitespace-pre-wrap text-[14.5px] leading-[1.65]">
                            {m.content}
                          </div>

                          {m.metadata?.plan && (
                            <div className="mt-4 rounded-xl bg-[#fbfaf7] border border-[#ebe9e4] p-4 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-medium text-[#141414]">
                                  Generated Plan ({m.metadata.plan.steps.length} steps)
                                </span>
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() => handleExecutePlan(m.metadata!.plan!)}
                                  className="rounded-full bg-[#141414] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#2a2a2a] cursor-pointer"
                                >
                                  Execute in Sandbox
                                </button>
                              </div>
                              <ol className="space-y-2">
                                {m.metadata.plan.steps.map((s, idx) => (
                                  <li
                                    key={s.id}
                                    className="rounded-lg bg-white border border-[#ebe9e4] px-3 py-2 text-[13px]"
                                  >
                                    <div className="font-medium text-[#141414]">
                                      {idx + 1}. {s.title}
                                    </div>
                                    <div className="text-[12.5px] text-[#6f6e6a] mt-0.5">
                                      {s.description}
                                    </div>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}

                          {m.metadata?.verification && (
                            <div
                              className={`mt-4 rounded-xl border px-4 py-2.5 text-[12.5px] font-mono ${
                                m.metadata.verification.allPassed
                                  ? "bg-[#f0fdf4] border-[#bbf7d0] text-[#15803d]"
                                  : "bg-[#fef2f2] border-[#fecaca] text-[#b91c1c]"
                              }`}
                            >
                              Verification: {m.metadata.verification.summary}
                            </div>
                          )}

                          {m.metadata?.todos && m.metadata.todos.items.length > 0 && (
                            <div className="mt-4 rounded-xl bg-[#fbfaf7] border border-[#ebe9e4] p-4">
                              <div className="text-[12.5px] font-medium text-[#141414] mb-2">
                                Task checklist ({m.metadata.todos.items.length})
                              </div>
                              <ul className="space-y-1.5 text-[12.5px]">
                                {m.metadata.todos.items.map((item) => (
                                  <li
                                    key={item.id}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span
                                      className={
                                        item.status === "completed"
                                          ? "line-through text-[#8b8a87]"
                                          : "text-[#3a3936]"
                                      }
                                    >
                                      {item.title}
                                    </span>
                                    <span className="font-mono text-[10.5px] rounded-full bg-white border border-[#ebe9e4] px-2 py-0.5 text-[#5c5a56]">
                                      {item.status}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {m.approvalId && (
                            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[#fff7ed] border border-[#fed7aa] px-4 py-2.5 text-[13px]">
                              <span className="text-[#9a3412]">
                                Sandbox changes staged ({m.changes?.length ?? 0} file
                                {(m.changes?.length ?? 0) === 1 ? "" : "s"}).
                              </span>
                              <button
                                type="button"
                                onClick={() => setTab("approvals")}
                                className="rounded-full bg-[#141414] px-3 py-1 text-[12px] font-medium text-white cursor-pointer"
                              >
                                Review diff
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  {sending && (
                    <div className="flex justify-start">
                      <div className="inline-flex items-center gap-3 rounded-[20px] bg-white border border-[#ebe9e4] px-5 py-3.5 text-[13.5px] text-[#5c5a56] shadow-[0_12px_28px_-24px_rgba(40,35,25,0.2)]">
                        <PulseDots size="sm" label="Routing and running query" />
                        <span>Routing through Harness…</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Composer */}
              <div className="border-t border-[#ebe9e4] bg-[#fbfaf7] px-6 py-4">
                <div className="mx-auto max-w-3xl">
                  {chatError && (
                    <div className="mb-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2 text-[13px] text-[#b91c1c]">
                      {chatError}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["auto", "ask", "plan", "sandbox", "github"] as const).map(
                        (m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setOverrideMode(m)}
                            className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                              overrideMode === m
                                ? "bg-[#141414] text-white"
                                : "bg-white text-[#5c5a56] border border-[#ebe9e4] hover:bg-[#f1efea]"
                            }`}
                          >
                            {m === "auto" ? "Auto-route" : MODE_META[m].label}
                          </button>
                        ),
                      )}
                    </div>
                    <select
                      aria-label="Active BYOK model"
                      value={activeByokRef ?? ""}
                      onChange={(e) =>
                        void handleSelectActiveByok(e.target.value || null)
                      }
                      className="h-7 max-w-52 rounded-full border border-[#ebe9e4] bg-white px-3 font-mono text-[11px] text-[#3a3936] focus:outline-none focus:border-[#141414] cursor-pointer"
                    >
                      <option value="">Default (Engine env)</option>
                      {cloudByokKeys.map((k) => (
                        <option key={k.id} value={`cloud:${k.id}`}>
                          [DB] {k.model}
                        </option>
                      ))}
                      {localByokKeys.map((k) => (
                        <option key={k.id} value={`local:${k.id}`}>
                          [Local] {k.model}
                        </option>
                      ))}
                    </select>
                  </div>
                  <form
                    onSubmit={handleSend}
                    className="flex items-center gap-2 rounded-full bg-white border border-[#e4e1db] p-1.5 pl-5 shadow-[0_10px_28px_-20px_rgba(40,35,25,0.28)]"
                  >
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Ask a question, draft a plan, or run a task in a sandbox…"
                      className="flex-1 bg-transparent text-[14.5px] text-[#141414] placeholder:text-[#8b8a87] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !query.trim()}
                      className="grid h-10 w-10 place-items-center rounded-full bg-[#141414] text-white hover:bg-[#2a2a2a] disabled:opacity-40 transition-colors cursor-pointer"
                      title="Send query"
                    >
                      {sending ? (
                        <PulseDots size="sm" tone="light" label="Sending query" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {tab === "approvals" && (
            <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
              <div className="mx-auto max-w-4xl">
                <div className="flex items-center justify-between gap-4 mb-6">
                  <div>
                    <h1 className="font-serif text-4xl font-medium tracking-[-0.03em]">
                      Sandbox <span className="italic font-normal">approvals.</span>
                    </h1>
                    <p className="text-[14px] text-[#6f6e6a] mt-1">
                      Review unified diffs before applying changes to your workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadApprovals}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>

                {approvalsLoading && approvals.length === 0 ? (
                  <div className="rounded-[22px] bg-white border border-[#ebe9e4] p-12 flex flex-col items-center justify-center gap-3">
                    <PulseDots label="Loading pending approvals" />
                    <p className="text-[13.5px] text-[#6f6e6a]">
                      Checking pending sandbox approvals…
                    </p>
                  </div>
                ) : approvals.length === 0 ? (
                  <div className="rounded-[22px] bg-white border border-[#ebe9e4] p-12 text-center">
                    <p className="text-[15px] text-[#5c5a56]">
                      No pending sandbox approvals right now.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {approvals.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-[22px] bg-white border border-[#ebe9e4] p-6 shadow-[0_14px_30px_-24px_rgba(40,35,25,0.2)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[12px] font-medium text-[#141414]">
                                {a.id}
                              </span>
                              <span className="rounded-full bg-[#f5f3ee] px-2.5 py-0.5 font-mono text-[11px] text-[#5c5a56]">
                                {a.source}
                              </span>
                              {a.sandboxId && (
                                <span className="rounded-full bg-[#f0fdf4] px-2.5 py-0.5 font-mono text-[11px] text-[#15803d]">
                                  {a.sandboxId}
                                </span>
                              )}
                            </div>
                            <p className="text-[14px] text-[#3a3936] mt-1.5">
                              {a.summary || "Staged sandbox changes ready for review."}
                            </p>
                            <p className="font-mono text-[11.5px] text-[#8b8a87] mt-1">
                              {a.codebasePath}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={approvalBusy === a.id}
                              onClick={() => handleReject(a.id)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#ebe9e4] bg-[#fbfaf7] px-4 py-2 text-[13px] font-medium text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                            <button
                              type="button"
                              disabled={approvalBusy === a.id}
                              onClick={() => handleApprove(a.id)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#2a2a2a] cursor-pointer"
                            >
                              {approvalBusy === a.id ? (
                                <PulseDots size="sm" tone="light" label="Applying changes" />
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Approve & apply
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-3">
                          {a.items.map((item) => (
                            <div key={item.id} className="space-y-1.5">
                              <div className="flex items-center justify-between text-[13px]">
                                <span className="font-mono font-medium text-[#141414]">
                                  {item.label}
                                </span>
                              </div>
                              {item.patch && <DiffView patch={item.patch} />}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "sandboxes" && (
            <SandboxesTab
              activeProject={activeProject}
              activeChatId={activeChatId}
            />
          )}

          {tab === "keys" && (
            <ModelsTab
              providers={providers}
              cloudKeys={cloudByokKeys}
              localKeys={localByokKeys}
              activeKeyRef={activeByokRef}
              loading={byokLoading}
              onSelectActive={handleSelectActiveByok}
              onLocalKeysChange={setLocalByokKeys}
              onRefreshCloudKeys={loadByok}
            />
          )}

          {tab === "telegram" && <TelegramTab />}

          {tab === "github" && (
            <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
              <div className="mx-auto max-w-4xl space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h1 className="font-serif text-4xl font-medium tracking-[-0.03em]">
                      GitHub <span className="italic font-normal">& git status.</span>
                    </h1>
                    <p className="text-[14px] text-[#6f6e6a] mt-1">
                      Inspect repository status, recent commits, issues, and pull requests.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadGithub}
                    disabled={githubLoading}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] disabled:opacity-70 cursor-pointer"
                  >
                    {githubLoading ? (
                      <PulseDots size="sm" label="Refreshing git status" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Refresh
                  </button>
                </div>

                {githubLoading && !gitStatus && (
                  <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-10 flex flex-col items-center justify-center gap-3">
                    <PulseDots label="Loading repository status" />
                    <p className="text-[13.5px] text-[#6f6e6a]">
                      Loading git status and GitHub data…
                    </p>
                  </div>
                )}

                {githubError && (
                  <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-[13px] text-[#b91c1c]">
                    {githubError}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-5">
                    <h2 className="text-[14px] font-medium mb-3">Git Status</h2>
                    <pre className="font-mono text-[12px] text-[#3a3936] bg-[#fbfaf7] border border-[#ebe9e4] rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">
                      {gitStatus?.stdout || gitStatus?.stderr || "No output"}
                    </pre>
                  </div>
                  <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-5">
                    <h2 className="text-[14px] font-medium mb-3">Recent Commits</h2>
                    <pre className="font-mono text-[12px] text-[#3a3936] bg-[#fbfaf7] border border-[#ebe9e4] rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">
                      {gitLog?.stdout || gitLog?.stderr || "No commits"}
                    </pre>
                  </div>
                </div>

                <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-5">
                  <h2 className="text-[14px] font-medium mb-3">Working Tree Diff</h2>
                  {gitDiff?.stdout ? (
                    <DiffView patch={gitDiff.stdout} />
                  ) : (
                    <p className="text-[13px] text-[#8b8a87]">
                      {gitDiff?.stderr || "Working tree is clean."}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-5">
                    <h2 className="text-[14px] font-medium mb-3">
                      Open Issues ({issues.length})
                    </h2>
                    {issues.length === 0 ? (
                      <p className="text-[13px] text-[#8b8a87]">No open issues loaded.</p>
                    ) : (
                      <ul className="space-y-2">
                        {issues.map((i) => (
                          <li key={i.number} className="text-[13px]">
                            <a
                              href={i.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium hover:underline"
                            >
                              #{i.number} {i.title}
                            </a>
                            <div className="text-[11.5px] text-[#8b8a87]">{i.author}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-[20px] bg-white border border-[#ebe9e4] p-5">
                    <h2 className="text-[14px] font-medium mb-3">
                      Open Pull Requests ({prs.length})
                    </h2>
                    {prs.length === 0 ? (
                      <p className="text-[13px] text-[#8b8a87]">No open PRs loaded.</p>
                    ) : (
                      <ul className="space-y-2">
                        {prs.map((p) => (
                          <li key={p.number} className="text-[13px]">
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium hover:underline"
                            >
                              #{p.number} {p.title}
                            </a>
                            <div className="font-mono text-[11px] text-[#8b8a87]">
                              {p.head} → {p.base}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "stats" && (
            <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
              <div className="mx-auto max-w-4xl">
                <MetricsPanel />

                <div className="flex items-center justify-between gap-4 mb-6">
                  <div>
                    <h1 className="font-serif text-4xl font-medium tracking-[-0.03em]">
                      OpenRouter <span className="italic font-normal">usage.</span>
                    </h1>
                    <p className="text-[14px] text-[#6f6e6a] mt-1">
                      API key activity fetched securely through the Backend proxy.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadStats}
                    disabled={statsLoading}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] disabled:opacity-70 cursor-pointer"
                  >
                    {statsLoading ? (
                      <PulseDots size="sm" label="Refreshing usage stats" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Refresh
                  </button>
                </div>

                {statsLoading && keys.length === 0 && (
                  <div className="mb-4 rounded-[22px] bg-white border border-[#ebe9e4] p-10 flex flex-col items-center justify-center gap-3">
                    <PulseDots label="Loading OpenRouter usage" />
                    <p className="text-[13.5px] text-[#6f6e6a]">
                      Loading API key usage…
                    </p>
                  </div>
                )}

                {statsError && (
                  <div className="mb-4 rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-[13px] text-[#b91c1c]">
                    {statsError}
                  </div>
                )}

                <div className="rounded-[22px] bg-white border border-[#ebe9e4] overflow-x-auto">
                  <table className="w-full text-left text-[13.5px]">
                    <thead className="border-b border-[#ebe9e4] bg-[#fbfaf7] text-[12px] text-[#6f6e6a]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Name</th>
                        <th className="px-5 py-3 font-medium">Usage</th>
                        <th className="px-5 py-3 font-medium">Daily</th>
                        <th className="px-5 py-3 font-medium">Weekly</th>
                        <th className="px-5 py-3 font-medium">Monthly</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1efea]">
                      {keys.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-5 py-8 text-center text-[#8b8a87]"
                          >
                            No API keys returned.
                          </td>
                        </tr>
                      ) : (
                        keys.map((k) => (
                          <tr key={k.hash}>
                            <td className="px-5 py-3 font-medium">{k.name}</td>
                            <td className="px-5 py-3 font-mono tabular-nums">
                              {k.usage}
                            </td>
                            <td className="px-5 py-3 font-mono tabular-nums">
                              {k.usageDaily}
                            </td>
                            <td className="px-5 py-3 font-mono tabular-nums">
                              {k.usageWeekly}
                            </td>
                            <td className="px-5 py-3 font-mono tabular-nums">
                              {k.usageMonthly}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
