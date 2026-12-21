"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Box,
  Check,
  Download,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import type {
  DockerContainerInfo,
  DockerImageInfo,
  DockerStatus,
  Project,
  RecommendedImage,
  SandboxInfo,
  SandboxRuntime,
  SandboxRuntimeSettings,
} from "@/lib/types";

interface SandboxesTabProps {
  activeProject: Project | null;
  activeChatId: string | null;
}

function formatIdleAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ${diffMin % 60}m ago`;
}

export function SandboxesTab({ activeProject, activeChatId }: SandboxesTabProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [docker, setDocker] = useState<DockerStatus>({
    available: false,
    version: null,
  });
  const [settings, setSettings] = useState<SandboxRuntimeSettings | null>(null);
  const [sandboxes, setSandboxes] = useState<SandboxInfo[]>([]);
  const [containers, setContainers] = useState<DockerContainerInfo[]>([]);
  const [images, setImages] = useState<DockerImageInfo[]>([]);
  const [recommended, setRecommended] = useState<RecommendedImage[]>([]);

  // Config form state
  const [cfgRuntime, setCfgRuntime] = useState<SandboxRuntime>("temp");
  const [cfgImage, setCfgImage] = useState("oven/bun:1-alpine");
  const [cfgNetwork, setCfgNetwork] = useState("none");
  const [cfgMemory, setCfgMemory] = useState("1g");
  const [cfgCpus, setCfgCpus] = useState("1.0");
  const [cfgTtlMinutes, setCfgTtlMinutes] = useState(20);
  const [savingConfig, setSavingConfig] = useState(false);

  // Pull image state
  const [pullInput, setPullInput] = useState("");
  const [pulling, setPulling] = useState<string | null>(null);

  // Create manual sandbox state
  const [showCreate, setShowCreate] = useState(false);
  const [newChatId, setNewChatId] = useState(activeChatId ?? "");
  const [newRuntime, setNewRuntime] = useState<SandboxRuntime>("temp");
  const [creating, setCreating] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (activeChatId && !newChatId) {
      setNewChatId(activeChatId);
    }
  }, [activeChatId, newChatId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, imgRes] = await Promise.all([
        api.engine.sandboxes.overview(),
        api.engine.sandboxes.images(),
      ]);
      setDocker(ov.docker);
      setSettings(ov.settings);
      setSandboxes(ov.sandboxes);
      setContainers(ov.containers);
      setImages(imgRes.images);
      setRecommended(imgRes.recommended);

      setCfgRuntime(ov.settings.defaultRuntime);
      setCfgImage(ov.settings.defaultImage);
      setCfgNetwork(ov.settings.dockerNetwork);
      setCfgMemory(ov.settings.dockerMemory);
      setCfgCpus(ov.settings.dockerCpus);
      setCfgTtlMinutes(Math.max(1, Math.round(ov.settings.idleTtlMs / 60_000)));
      setNewRuntime(ov.settings.defaultRuntime);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sandbox state");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function flashNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 4000);
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    try {
      const res = await api.engine.sandboxes.updateConfig({
        defaultRuntime: cfgRuntime,
        defaultImage: cfgImage.trim() || "oven/bun:1-alpine",
        dockerNetwork: cfgNetwork.trim() || "none",
        dockerMemory: cfgMemory.trim() || "1g",
        dockerCpus: cfgCpus.trim() || "1.0",
        idleTtlMs: Math.max(1, cfgTtlMinutes) * 60_000,
      });
      setSettings(res.settings);
      flashNotice("Sandbox runtime configuration updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save configuration");
    } finally {
      setSavingConfig(false);
    }
  }

  async function handlePullImage(imageName: string) {
    const trimmed = imageName.trim();
    if (!trimmed) return;
    setPulling(trimmed);
    setError(null);
    try {
      await api.engine.sandboxes.pullImage(trimmed);
      setPullInput("");
      flashNotice(`Pulled image ${trimmed}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to pull ${trimmed}`);
    } finally {
      setPulling(null);
    }
  }

  async function handleRemoveImage(ref: string) {
    setBusyKey(`img:${ref}`);
    setError(null);
    try {
      await api.engine.sandboxes.removeImage(ref, false);
      flashNotice(`Removed image ${ref}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to remove ${ref}`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSetDefaultImage(ref: string) {
    setBusyKey(`def:${ref}`);
    setError(null);
    try {
      const res = await api.engine.sandboxes.updateConfig({ defaultImage: ref });
      setSettings(res.settings);
      setCfgImage(res.settings.defaultImage);
      flashNotice(`Default image set to ${ref}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update default image");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateSandbox(e: FormEvent) {
    e.preventDefault();
    const id = newChatId.trim() || `manual-${Date.now()}`;
    setCreating(true);
    setError(null);
    try {
      const res = await api.engine.sandboxes.create({
        chatId: id,
        sourcePath: activeProject?.path,
        runtime: newRuntime,
        dockerImage: newRuntime === "docker" ? cfgImage : undefined,
      });
      setShowCreate(false);
      flashNotice(
        res.reused
          ? `Reused existing sandbox ${res.sandbox.id}.`
          : `Started ${res.sandbox.runtime} sandbox ${res.sandbox.id}.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create sandbox");
    } finally {
      setCreating(false);
    }
  }

  async function handleResetSandbox(chatId: string) {
    setBusyKey(`reset:${chatId}`);
    setError(null);
    try {
      await api.engine.sandboxes.reset(chatId);
      flashNotice(`Reset sandbox for chat ${chatId}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset sandbox");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDestroySandbox(chatId: string) {
    setBusyKey(`del:${chatId}`);
    setError(null);
    try {
      await api.engine.sandboxes.destroy(chatId);
      flashNotice(`Destroyed sandbox for chat ${chatId}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to destroy sandbox");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCleanupAll() {
    setBusyKey("cleanup-all");
    setError(null);
    try {
      const res = await api.engine.sandboxes.cleanupAll();
      flashNotice(`Cleaned up ${res.removed} active sandbox(es).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clean up sandboxes");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleContainerAction(
    name: string,
    action: "start" | "stop" | "remove",
  ) {
    setBusyKey(`ctr:${action}:${name}`);
    setError(null);
    try {
      if (action === "start") {
        await api.engine.sandboxes.startContainer(name);
        flashNotice(`Started container ${name}.`);
      } else if (action === "stop") {
        await api.engine.sandboxes.stopContainer(name);
        flashNotice(`Stopped container ${name}.`);
      } else {
        await api.engine.sandboxes.removeContainer(name, true);
        flashNotice(`Removed container ${name}.`);
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Container ${action} failed`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePruneContainers() {
    setBusyKey("prune");
    setError(null);
    try {
      await api.engine.sandboxes.pruneContainers();
      flashNotice("Pruned stopped Inspectra containers.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to prune containers");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-[#121212]">
              Sandboxes <span className="italic font-normal">& images.</span>
            </h1>
            <p className="mt-1.5 text-[14px] text-[#6f6e6a]">
              Configure isolated runtimes, manage 1-to-1 chat sandboxes, and pull or
              remove Docker base images.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New sandbox
            </button>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] disabled:opacity-70 cursor-pointer"
            >
              {loading ? (
                <PulseDots size="sm" label="Refreshing sandboxes" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-[13px] text-[#b91c1c]"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] px-4 py-3 text-[13px] text-[#15803d] flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {loading && !settings ? (
          <div className="rounded-3xl bg-white border border-[#ebe9e4] p-12 flex flex-col items-center justify-center gap-3">
            <PulseDots label="Loading sandbox and container state" />
            <p className="text-[13.5px] text-[#6f6e6a]">
              Checking runtime status and active sandboxes…
            </p>
          </div>
        ) : (
          <>
            {/* Optional manual sandbox drawer */}
            {showCreate && (
              <form
                onSubmit={handleCreateSandbox}
                className="rounded-3xl bg-white border border-[#ebe9e4] p-6 shadow-[0_14px_30px_-24px_rgba(40,35,25,0.2)]"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-[15px] font-medium">Spin up a sandbox</h2>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="text-[12.5px] text-[#6f6e6a] hover:text-[#141414] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1">
                      Chat / Session ID
                    </label>
                    <input
                      value={newChatId}
                      onChange={(e) => setNewChatId(e.target.value)}
                      placeholder="e.g. chat-demo"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1">
                      Runtime
                    </label>
                    <select
                      value={newRuntime}
                      onChange={(e) => setNewRuntime(e.target.value as SandboxRuntime)}
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 text-[13px] focus:outline-none focus:border-[#141414]"
                    >
                      <option value="temp">Temp Folder (fast local)</option>
                      <option value="docker">Docker Container (isolated)</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={creating}
                      className="w-full h-10 rounded-full bg-[#141414] text-white text-[13px] font-medium flex items-center justify-center gap-2 hover:bg-[#2a2a2a] disabled:opacity-60 cursor-pointer"
                    >
                      {creating ? (
                        <PulseDots size="sm" tone="light" label="Creating sandbox" />
                      ) : (
                        <>
                          <Box className="w-3.5 h-3.5" /> Launch sandbox
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-[12px] text-[#8b8a87] font-mono">
                  Source: {activeProject?.path ?? "Engine default workspace"}
                </p>
              </form>
            )}

            {/* Runtime Configuration Sheet */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] p-6 shadow-[0_14px_30px_-24px_rgba(40,35,25,0.18)]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#f1efea]">
                <div>
                  <h2 className="text-[16px] font-medium text-[#141414]">
                    Runtime configuration
                  </h2>
                  <p className="text-[13px] text-[#6f6e6a] mt-0.5">
                    Applies to all new sandboxes created by the Harness.
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11.5px] font-medium ${
                    docker.available
                      ? "bg-[#f0fdf4] text-[#15803d]"
                      : "bg-[#fff7ed] text-[#c2410c]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      docker.available ? "bg-[#15803d]" : "bg-[#c2410c]"
                    }`}
                  />
                  {docker.available
                    ? `Docker ${docker.version ?? "ready"}`
                    : "Docker unavailable"}
                </span>
              </div>

              <form onSubmit={handleSaveConfig} className="pt-5 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Default runtime
                    </label>
                    <div className="grid grid-cols-2 rounded-full bg-[#f5f3ee] p-1">
                      {(["temp", "docker"] as const).map((rt) => (
                        <button
                          key={rt}
                          type="button"
                          onClick={() => setCfgRuntime(rt)}
                          className={`h-8 rounded-full text-[12.5px] font-medium transition-all cursor-pointer ${
                            cfgRuntime === rt
                              ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                              : "text-[#6f6e6a] hover:text-[#141414]"
                          }`}
                        >
                          {rt === "temp" ? "Temp Folder" : "Docker"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Default base image
                    </label>
                    <input
                      value={cfgImage}
                      onChange={(e) => setCfgImage(e.target.value)}
                      placeholder="oven/bun:1-alpine"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Idle TTL (minutes)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={cfgTtlMinutes}
                      onChange={(e) =>
                        setCfgTtlMinutes(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] tabular-nums focus:outline-none focus:border-[#141414]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Docker network
                    </label>
                    <select
                      value={cfgNetwork}
                      onChange={(e) => setCfgNetwork(e.target.value)}
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                    >
                      <option value="none">none (isolated)</option>
                      <option value="bridge">bridge (network enabled)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Memory limit
                    </label>
                    <input
                      value={cfgMemory}
                      onChange={(e) => setCfgMemory(e.target.value)}
                      placeholder="1g"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      CPU limit
                    </label>
                    <input
                      value={cfgCpus}
                      onChange={(e) => setCfgCpus(e.target.value)}
                      placeholder="1.0"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] tabular-nums focus:outline-none focus:border-[#141414]"
                    />
                  </div>
                </div>

                {!docker.available && (
                  <p className="text-[12.5px] text-[#9a3412] bg-[#fff7ed] border border-[#fed7aa] rounded-xl px-3.5 py-2.5">
                    Docker CLI/daemon isn&apos;t running on the Engine host. You can still
                    save your preferred Docker settings now; execution stays on{" "}
                    <code className="font-mono">temp</code> until Docker is available.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center justify-center gap-2 h-10 rounded-full bg-[#141414] px-5 text-[13px] font-medium text-white hover:bg-[#2a2a2a] disabled:opacity-60 cursor-pointer"
                  >
                    {savingConfig ? (
                      <PulseDots size="sm" tone="light" label="Saving configuration" />
                    ) : (
                      "Save configuration"
                    )}
                  </button>
                </div>
              </form>
            </section>

            {/* Active 1-to-1 Chat Sandboxes */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#ebe9e4] bg-[#fbfaf7]">
                <div>
                  <h2 className="text-[15.5px] font-medium text-[#141414]">
                    Active 1-to-1 sandboxes ({sandboxes.length})
                  </h2>
                  <p className="text-[12.5px] text-[#6f6e6a]">
                    Warm sandboxes mapped per chat ID; auto-reaped after idle TTL.
                  </p>
                </div>
                {sandboxes.length > 0 && (
                  <button
                    type="button"
                    disabled={busyKey === "cleanup-all"}
                    onClick={handleCleanupAll}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ebe9e4] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                  >
                    {busyKey === "cleanup-all" ? (
                      <PulseDots size="sm" label="Cleaning up sandboxes" />
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" /> Cleanup all
                      </>
                    )}
                  </button>
                )}
              </div>

              {sandboxes.length === 0 ? (
                <div className="px-6 py-10 text-center text-[13.5px] text-[#8b8a87]">
                  No active chat sandboxes right now. Send a coding prompt or click{" "}
                  <strong className="font-medium text-[#5c5a56]">New sandbox</strong>.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#f1efea] text-[11.5px] text-[#6f6e6a]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Sandbox / Chat</th>
                        <th className="px-4 py-3 font-medium">Runtime</th>
                        <th className="px-4 py-3 font-medium">Source</th>
                        <th className="px-4 py-3 font-medium">Last used</th>
                        <th className="px-6 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1efea]">
                      {sandboxes.map((s) => {
                        const cid = s.chatId ?? s.id;
                        return (
                          <tr key={s.id} className="hover:bg-[#fbfaf7]/60">
                            <td className="px-6 py-3.5">
                              <div className="font-mono text-[12.5px] font-medium text-[#141414]">
                                {s.id}
                              </div>
                              <div className="font-mono text-[11px] text-[#8b8a87]">
                                {s.containerName ?? s.chatId ?? "ephemeral"}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-medium uppercase ${
                                  s.runtime === "docker"
                                    ? "bg-[#eff6ff] text-[#1d4ed8]"
                                    : "bg-[#f0fdf4] text-[#15803d]"
                                }`}
                              >
                                {s.runtime}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#5c5a56] max-w-60 truncate">
                              {s.sourcePath}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#6f6e6a] tabular-nums">
                              {formatIdleAge(s.lastUsedAt)}
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyKey === `reset:${cid}`}
                                  onClick={() => handleResetSandbox(cid)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#3a3936] hover:bg-[#f1efea] cursor-pointer"
                                  title="Reset sandbox to clean workspace snapshot"
                                >
                                  <RotateCcw className="w-3 h-3" /> Reset
                                </button>
                                <button
                                  type="button"
                                  disabled={busyKey === `del:${cid}`}
                                  onClick={() => handleDestroySandbox(cid)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Destroy
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Docker Container Images */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] overflow-hidden">
              <div className="px-6 py-5 border-b border-[#ebe9e4] bg-[#fbfaf7] space-y-4">
                <div>
                  <h2 className="text-[15.5px] font-medium text-[#141414]">
                    Docker container images ({images.length})
                  </h2>
                  <p className="text-[12.5px] text-[#6f6e6a]">
                    Base images stay cached across tasks — only container layers are
                    removed.
                  </p>
                </div>

                {/* Pull bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handlePullImage(pullInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    value={pullInput}
                    onChange={(e) => setPullInput(e.target.value)}
                    placeholder="Image tag to pull (e.g. node:22-alpine)"
                    className="flex-1 h-10 rounded-full border border-[#e4e1db] bg-white px-4 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                  />
                  <button
                    type="submit"
                    disabled={!!pulling || !pullInput.trim() || !docker.available}
                    className="inline-flex items-center justify-center gap-2 h-10 rounded-full bg-[#141414] px-5 text-[13px] font-medium text-white hover:bg-[#2a2a2a] disabled:opacity-45 cursor-pointer"
                  >
                    {pulling ? (
                      <PulseDots size="sm" tone="light" label={`Pulling ${pulling}`} />
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" /> Pull image
                      </>
                    )}
                  </button>
                </form>

                {/* Recommended quick-pull chips */}
                <div className="flex flex-wrap gap-2">
                  {recommended.map((rec) => (
                    <button
                      key={rec.image}
                      type="button"
                      disabled={!!pulling || !docker.available}
                      onClick={() => handlePullImage(rec.image)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#e4e1db] px-3 py-1 text-[12px] text-[#3a3936] hover:bg-[#f1efea] disabled:opacity-50 cursor-pointer"
                      title={rec.note}
                    >
                      <span className="font-mono">{rec.image}</span>
                      {settings?.defaultImage === rec.image && (
                        <span className="rounded-full bg-[#f0fdf4] px-1.5 text-[10px] text-[#15803d]">
                          default
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {!docker.available ? (
                <div className="px-6 py-10 text-center text-[13.5px] text-[#8b8a87]">
                  Start Docker Engine/Desktop on the host running{" "}
                  <code className="font-mono">Engine/</code> to inspect, pull, or remove
                  container images.
                </div>
              ) : images.length === 0 ? (
                <div className="px-6 py-10 text-center text-[13.5px] text-[#8b8a87]">
                  No Docker images found on host yet. Pull one of the recommended images
                  above.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#f1efea] text-[11.5px] text-[#6f6e6a]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Repository</th>
                        <th className="px-4 py-3 font-medium">Tag</th>
                        <th className="px-4 py-3 font-medium">ID</th>
                        <th className="px-4 py-3 font-medium">Size</th>
                        <th className="px-4 py-3 font-medium">Created</th>
                        <th className="px-6 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1efea]">
                      {images.map((img) => {
                        const isDefault = settings?.defaultImage === img.ref;
                        return (
                          <tr key={`${img.id}-${img.tag}`} className="hover:bg-[#fbfaf7]/60">
                            <td className="px-6 py-3.5 font-mono text-[12.5px] font-medium text-[#141414]">
                              {img.repository}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-[#5c5a56]">
                              {img.tag}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#8b8a87]">
                              {img.id.slice(0, 12)}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] tabular-nums">
                              {img.size}
                            </td>
                            <td className="px-4 py-3.5 text-[12px] text-[#6f6e6a]">
                              {img.createdSince}
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {isDefault ? (
                                  <span className="rounded-full bg-[#f0fdf4] px-2.5 py-1 font-mono text-[11px] font-medium text-[#15803d]">
                                    Default
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyKey === `def:${img.ref}`}
                                    onClick={() => handleSetDefaultImage(img.ref)}
                                    className="rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#3a3936] hover:bg-[#f1efea] cursor-pointer"
                                  >
                                    Use default
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyKey === `img:${img.ref}`}
                                  onClick={() => handleRemoveImage(img.ref)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Inspectra Docker Containers */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#ebe9e4] bg-[#fbfaf7]">
                <div>
                  <h2 className="text-[15.5px] font-medium text-[#141414]">
                    Docker containers ({containers.length})
                  </h2>
                  <p className="text-[12.5px] text-[#6f6e6a]">
                    Containers labeled <code className="font-mono">inspectra.sandbox=true</code>.
                  </p>
                </div>
                {docker.available && containers.length > 0 && (
                  <button
                    type="button"
                    disabled={busyKey === "prune"}
                    onClick={handlePruneContainers}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ebe9e4] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#3a3936] hover:bg-[#f1efea] cursor-pointer"
                  >
                    Prune stopped
                  </button>
                )}
              </div>

              {!docker.available ? (
                <div className="px-6 py-8 text-center text-[13.5px] text-[#8b8a87]">
                  Docker unavailable.
                </div>
              ) : containers.length === 0 ? (
                <div className="px-6 py-8 text-center text-[13.5px] text-[#8b8a87]">
                  No Inspectra containers exist on the host right now.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#f1efea] text-[11.5px] text-[#6f6e6a]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Name</th>
                        <th className="px-4 py-3 font-medium">Image</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-6 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1efea]">
                      {containers.map((c) => {
                        const running = c.state.toLowerCase() === "running";
                        return (
                          <tr key={c.id} className="hover:bg-[#fbfaf7]/60">
                            <td className="px-6 py-3.5 font-mono text-[12.5px] font-medium text-[#141414]">
                              {c.name}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-[#5c5a56]">
                              {c.image}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                                  running
                                    ? "bg-[#f0fdf4] text-[#15803d]"
                                    : "bg-[#f5f3ee] text-[#6f6e6a]"
                                }`}
                              >
                                {c.status}
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {running ? (
                                  <button
                                    type="button"
                                    disabled={busyKey === `ctr:stop:${c.name}`}
                                    onClick={() => handleContainerAction(c.name, "stop")}
                                    className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#3a3936] hover:bg-[#f1efea] cursor-pointer"
                                  >
                                    <Square className="w-3 h-3" /> Stop
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyKey === `ctr:start:${c.name}`}
                                    onClick={() => handleContainerAction(c.name, "start")}
                                    className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#15803d] hover:bg-[#f0fdf4] cursor-pointer"
                                  >
                                    <Play className="w-3 h-3" /> Start
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyKey === `ctr:remove:${c.name}`}
                                  onClick={() => handleContainerAction(c.name, "remove")}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

export default SandboxesTab;
