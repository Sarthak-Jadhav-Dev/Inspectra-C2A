"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Power, RefreshCw, Send, Trash2 } from "lucide-react";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import type { TelegramStatus } from "@/lib/types";

const COMMAND_GROUPS = [
  {
    title: "Projects",
    items: [
      { cmd: "/newproject <name> <path> [owner/repo]", desc: "Create or open a project in MongoDB" },
      { cmd: "/projects", desc: "List projects with inline switch buttons" },
      { cmd: "/use <name-or-id>", desc: "Switch active project" },
    ],
  },
  {
    title: "AI Prompts",
    items: [
      { cmd: "<any plain text>", desc: "Auto-route through Inspectra Harness" },
      { cmd: "/ask <question>", desc: "Read-only codebase answer" },
      { cmd: "/plan <goal>", desc: "Draft a 1–15 step blueprint" },
      { cmd: "/sandbox <task>", desc: "Run coding task in isolated sandbox" },
    ],
  },
  {
    title: "Approvals",
    items: [
      { cmd: "/approvals", desc: "Review pending diffs with Approve / Reject buttons" },
    ],
  },
  {
    title: "GitHub & Git",
    items: [
      { cmd: "/gitstatus", desc: "Branch and working tree status" },
      { cmd: "/gitdiff [staged]", desc: "View unstaged or staged diff" },
      { cmd: "/gitlog [limit]", desc: "Recent commits" },
      { cmd: "/gitbranch <name>", desc: "Create & checkout branch" },
      { cmd: "/gitcommit <message>", desc: "Prepare commit (dryRun first)" },
      { cmd: "/gitpush [branch]", desc: "Prepare push (dryRun first)" },
      { cmd: "/issues [open|closed|all]", desc: "List GitHub issues" },
      { cmd: "/prs [open|closed|all]", desc: "List GitHub pull requests" },
      { cmd: "/gh <prompt>", desc: "Run any GitHub Agent task" },
    ],
  },
];

export function TelegramTab() {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [botToken, setBotToken] = useState("");
  const [ownerChatId, setOwnerChatId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await api.telegram.status();
      setStatus(s);
      if (s.ownerChatId) setOwnerChatId(s.ownerChatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Telegram status");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4000);
  }

  async function handleEnable(e: FormEvent) {
    e.preventDefault();
    if (!ownerChatId.trim()) {
      setError("Owner Chat ID is required.");
      return;
    }
    if (!status?.configured && !botToken.trim()) {
      setError("Bot Token from @BotFather is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.telegram.enable({
        botToken: botToken.trim() || undefined,
        ownerChatId: ownerChatId.trim(),
      });
      setStatus((prev) => ({
        ...prev,
        ...res,
        activeProjectId: prev?.activeProjectId ?? null,
        lastActiveAt: new Date().toISOString(),
        startedAt: new Date().toISOString(),
      }));
      setBotToken("");
      flash(`Telegram bot @${res.botUsername ?? "bot"} is live.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Telegram bot");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    setError(null);
    try {
      await api.telegram.disable();
      await loadStatus();
      flash("Telegram mode disabled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop bot");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError(null);
    try {
      await api.telegram.remove();
      setOwnerChatId("");
      setBotToken("");
      await loadStatus();
      flash("Removed saved Telegram credentials.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete config");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-[#121212]">
              Telegram <span className="italic font-normal">remote control.</span>
            </h1>
            <p className="mt-1.5 text-[14px] text-[#6f6e6a] max-w-[65ch]">
              Connect your @BotFather bot to create projects, switch repos, send
              Harness prompts, approve diffs, and control GitHub straight from your phone.
            </p>
          </div>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-medium border border-[#ebe9e4] hover:bg-[#f1efea] disabled:opacity-70 cursor-pointer"
          >
            {loading ? (
              <PulseDots size="sm" label="Refreshing Telegram status" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Refresh
          </button>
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

        {loading && !status ? (
          <div className="rounded-3xl bg-white border border-[#ebe9e4] p-12 flex justify-center">
            <PulseDots label="Loading Telegram status" />
          </div>
        ) : (
          <>
            {/* Connection & Toggle Sheet */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] p-6 shadow-[0_14px_30px_-24px_rgba(40,35,25,0.18)]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#f1efea]">
                <div>
                  <h2 className="text-[16px] font-medium text-[#141414]">
                    BotFather credentials
                  </h2>
                  <p className="text-[13px] text-[#6f6e6a] mt-0.5">
                    Your bot token is encrypted with AES-256-GCM before saving to MongoDB.
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11.5px] font-medium ${
                    status?.running
                      ? "bg-[#f0fdf4] text-[#15803d]"
                      : "bg-[#f5f3ee] text-[#6f6e6a]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      status?.running ? "bg-[#15803d]" : "bg-[#8b8a87]"
                    }`}
                  />
                  {status?.running
                    ? `Live · @${status.botUsername ?? "bot"}`
                    : "Offline"}
                </span>
              </div>

              {status?.lastError && (
                <div className="mt-4 rounded-xl bg-[#fff7ed] border border-[#fed7aa] px-3.5 py-2.5 text-[12.5px] text-[#9a3412]">
                  Last bot error: {status.lastError}
                </div>
              )}

              <form onSubmit={handleEnable} className="pt-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Bot Token (from @BotFather)
                    </label>
                    <input
                      type="password"
                      value={botToken}
                      onChange={(e) => setBotToken(e.target.value)}
                      placeholder={
                        status?.tokenPreview
                          ? `Saved (${status.tokenPreview}) — leave blank to keep`
                          : "123456789:AAH..."
                      }
                      autoComplete="off"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                      Owner Telegram Chat ID (from @userinfobot)
                    </label>
                    <input
                      required
                      value={ownerChatId}
                      onChange={(e) => setOwnerChatId(e.target.value)}
                      placeholder="e.g. 987654321"
                      className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] tabular-nums focus:outline-none focus:border-[#141414]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[12px] text-[#8b8a87]">
                    Only messages from your exact Owner Chat ID are accepted.
                  </p>
                  <div className="flex items-center gap-2">
                    {status?.configured && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleDelete}
                        className="inline-flex items-center gap-1.5 h-10 rounded-full border border-[#ebe9e4] bg-white px-4 text-[13px] font-medium text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                    {status?.running ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleDisable}
                        className="inline-flex items-center gap-2 h-10 rounded-full border border-[#e4e1db] bg-[#fbfaf7] px-5 text-[13px] font-medium text-[#141414] hover:bg-[#f1efea] cursor-pointer"
                      >
                        {busy ? (
                          <PulseDots size="sm" label="Stopping Telegram bot" />
                        ) : (
                          <>
                            <Power className="w-3.5 h-3.5" /> Turn off
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-2 h-10 rounded-full bg-[#141414] px-5 text-[13px] font-medium text-white hover:bg-[#2a2a2a] disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? (
                          <PulseDots size="sm" tone="light" label="Starting Telegram bot" />
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" /> Turn on Telegram mode
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </section>

            {/* Phone Command Reference */}
            <section className="rounded-3xl bg-white border border-[#ebe9e4] p-6">
              <h2 className="text-[16px] font-medium text-[#141414] mb-5">
                Commands available from your phone
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {COMMAND_GROUPS.map((group) => (
                  <div key={group.title} className="pt-4 border-t border-[#ebe9e4]">
                    <h3 className="text-[14px] font-medium text-[#141414] mb-3">
                      {group.title}
                    </h3>
                    <ul className="space-y-2.5">
                      {group.items.map((item) => (
                        <li key={item.cmd} className="text-[13px]">
                          <code className="font-mono text-[12px] text-[#141414] bg-[#f5f3ee] rounded-md px-1.5 py-0.5">
                            {item.cmd}
                          </code>
                          <div className="text-[12.5px] text-[#6f6e6a] mt-0.5">
                            {item.desc}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

export default TelegramTab;
