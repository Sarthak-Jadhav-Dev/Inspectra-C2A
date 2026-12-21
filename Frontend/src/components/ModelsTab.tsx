"use client";

import { useState, type FormEvent } from "react";
import { Check, Database, HardDrive, KeyRound, Plus, Trash2 } from "lucide-react";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import { addLocalByokKey, removeLocalByokKey } from "@/lib/byok";
import type {
  ByokProvider,
  CloudByokKey,
  LocalByokKey,
  ProviderCatalogEntry,
} from "@/lib/types";

interface ModelsTabProps {
  providers: ProviderCatalogEntry[];
  cloudKeys: CloudByokKey[];
  localKeys: LocalByokKey[];
  activeKeyRef: string | null;
  loading: boolean;
  onSelectActive: (ref: string | null) => Promise<void> | void;
  onLocalKeysChange: (keys: LocalByokKey[]) => void;
  onRefreshCloudKeys: () => Promise<void>;
}

const FALLBACK_PROVIDERS: ProviderCatalogEntry[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    defaultModel: "openrouter/free",
    placeholderKey: "sk-or-v1-...",
    models: [
      "openrouter/free",
      "openrouter/auto",
      "anthropic/claude-3.7-sonnet",
      "openai/gpt-4o",
      "google/gemini-2.5-pro",
    ],
  },
  {
    id: "openai",
    label: "ChatGPT (OpenAI)",
    defaultModel: "gpt-4.1",
    placeholderKey: "sk-...",
    models: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini", "o3-mini"],
  },
  {
    id: "anthropic",
    label: "Claude (Anthropic)",
    defaultModel: "claude-sonnet-4-20250514",
    placeholderKey: "sk-ant-...",
    models: [
      "claude-sonnet-4-20250514",
      "claude-3-7-sonnet-20250219",
      "claude-3-5-haiku-20241022",
    ],
  },
  {
    id: "google",
    label: "Gemini (Google)",
    defaultModel: "gemini-2.5-flash",
    placeholderKey: "AIza...",
    models: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
  },
  {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    defaultModel: "llama3.1",
    placeholderKey: "sk-...",
    requiresBaseUrl: true,
    models: [],
  },
];

export function ModelsTab({
  providers,
  cloudKeys,
  localKeys,
  activeKeyRef,
  loading,
  onSelectActive,
  onLocalKeysChange,
  onRefreshCloudKeys,
}: ModelsTabProps) {
  const catalog = providers.length > 0 ? providers : FALLBACK_PROVIDERS;
  const [provider, setProvider] = useState<ByokProvider>("openrouter");
  const [label, setLabel] = useState("");
  const [model, setModel] = useState("openrouter/free");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [storage, setStorage] = useState<"local" | "cloud">("cloud");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedCatalog =
    catalog.find((p) => p.id === provider) ?? catalog[0]!;

  function handleProviderChange(nextId: ByokProvider) {
    setProvider(nextId);
    const meta = catalog.find((p) => p.id === nextId);
    if (meta) {
      setModel(meta.defaultModel);
    }
    setError(null);
  }

  function flashNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 4000);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!apiKey.trim() || !model.trim()) return;
    if (selectedCatalog.requiresBaseUrl && !baseUrl.trim()) {
      setError("Base URL is required for custom OpenAI-compatible endpoints.");
      return;
    }

    setSaving(true);
    setError(null);
    const effectiveLabel =
      label.trim() || `${selectedCatalog.label} · ${model.trim()}`;

    try {
      if (storage === "local") {
        const added = addLocalByokKey({
          label: effectiveLabel,
          provider,
          model: model.trim(),
          apiKey: apiKey.trim(),
          baseUrl: baseUrl.trim() || undefined,
        });
        onLocalKeysChange([added, ...localKeys]);
        await onSelectActive(`local:${added.id}`);
        flashNotice(`Saved "${added.label}" in browser localStorage.`);
      } else {
        const res = await api.keys.create({
          label: effectiveLabel,
          provider,
          model: model.trim(),
          apiKey: apiKey.trim(),
          baseUrl: baseUrl.trim() || undefined,
          isDefault: true,
        });
        await onRefreshCloudKeys();
        await onSelectActive(`cloud:${res.key.id}`);
        flashNotice(
          `Encrypted "${res.key.label}" with AES-256-GCM and saved to MongoDB.`,
        );
      }

      setLabel("");
      setApiKey("");
      setBaseUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save API key");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCloud(id: string) {
    setBusyId(`cloud:${id}`);
    setError(null);
    try {
      await api.keys.remove(id);
      if (activeKeyRef === `cloud:${id}`) {
        await onSelectActive(null);
      }
      await onRefreshCloudKeys();
      flashNotice("Removed encrypted key from MongoDB.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete key");
    } finally {
      setBusyId(null);
    }
  }

  function handleDeleteLocal(id: string) {
    const remaining = removeLocalByokKey(id);
    onLocalKeysChange(remaining);
    if (activeKeyRef === `local:${id}`) {
      void onSelectActive(null);
    }
    flashNotice("Removed local browser key.");
  }

  const allProfiles = [
    ...cloudKeys.map((k) => ({ ...k, ref: `cloud:${k.id}` })),
    ...localKeys.map((k) => ({ ...k, ref: `local:${k.id}`, isDefault: false })),
  ];

  return (
    <div data-lenis-prevent className="flex-1 overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-[#121212]">
            Models <span className="italic font-normal">& BYOK keys.</span>
          </h1>
          <p className="mt-1.5 text-[14px] text-[#6f6e6a] max-w-[65ch]">
            Bring your own API key from OpenRouter, ChatGPT, Claude, Gemini, or any
            OpenAI-compatible server. Store keys locally in your browser or encrypted
            at rest in MongoDB (AES-256-GCM).
          </p>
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

        {/* Add BYOK profile sheet */}
        <section className="rounded-3xl bg-white border border-[#ebe9e4] p-6 shadow-[0_14px_30px_-24px_rgba(40,35,25,0.18)]">
          <div className="flex items-center gap-2 pb-4 border-b border-[#f1efea]">
            <Plus className="w-4 h-4 text-[#141414]" />
            <h2 className="text-[16px] font-medium text-[#141414]">
              Add provider & API key
            </h2>
          </div>

          <form onSubmit={handleSave} className="pt-5 space-y-5">
            {/* Operator selector pills */}
            <div>
              <label className="block text-[12px] text-[#6f6e6a] mb-2">
                Operator / Provider
              </label>
              <div className="flex flex-wrap gap-2">
                {catalog.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleProviderChange(p.id)}
                    className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                      provider === p.id
                        ? "bg-[#141414] text-white"
                        : "bg-[#fbfaf7] text-[#3a3936] border border-[#e4e1db] hover:bg-[#f1efea]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                  Model name / endpoint
                </label>
                <input
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={selectedCatalog.defaultModel}
                  className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                />
                {selectedCatalog.models.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {selectedCatalog.models.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setModel(m)}
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] border cursor-pointer ${
                          model === m
                            ? "bg-[#141414] text-white border-[#141414]"
                            : "bg-white text-[#5c5a56] border-[#ebe9e4] hover:bg-[#f1efea]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                  API key
                </label>
                <input
                  required
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={selectedCatalog.placeholderKey}
                  autoComplete="off"
                  className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                />
                <div className="mt-2">
                  <label className="block text-[11.5px] text-[#8b8a87] mb-1">
                    Profile label (optional)
                  </label>
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={`e.g. Personal ${selectedCatalog.label}`}
                    className="w-full h-9 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 text-[12.5px] focus:outline-none focus:border-[#141414]"
                  />
                </div>
              </div>
            </div>

            {selectedCatalog.requiresBaseUrl && (
              <div>
                <label className="block text-[12px] text-[#6f6e6a] mb-1.5">
                  Custom Base URL (OpenAI-compatible)
                </label>
                <input
                  required
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="http://localhost:11434/v1"
                  className="w-full h-10 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3 font-mono text-[12.5px] focus:outline-none focus:border-[#141414]"
                />
              </div>
            )}

            {/* Storage choice */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setStorage("cloud")}
                className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                  storage === "cloud"
                    ? "bg-[#fbfaf7] border-[#141414]"
                    : "bg-white border-[#ebe9e4] hover:bg-[#fbfaf7]"
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#141414]">
                  <Database className="w-4 h-4" />
                  Encrypted MongoDB Server
                </div>
                <p className="text-[12px] text-[#6f6e6a] mt-1">
                  Encrypted with AES-256-GCM before saving. Synced across your sessions;
                  plaintext is never returned to the browser.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStorage("local")}
                className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                  storage === "local"
                    ? "bg-[#fbfaf7] border-[#141414]"
                    : "bg-white border-[#ebe9e4] hover:bg-[#fbfaf7]"
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#141414]">
                  <HardDrive className="w-4 h-4" />
                  Local Browser Only
                </div>
                <p className="text-[12px] text-[#6f6e6a] mt-1">
                  Stored strictly in this browser&apos;s <code className="font-mono">localStorage</code>.
                  Never written to MongoDB; sent per request in memory.
                </p>
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !apiKey.trim() || !model.trim()}
                className="inline-flex items-center justify-center gap-2 h-10 rounded-full bg-[#141414] px-6 text-[13px] font-medium text-white hover:bg-[#2a2a2a] disabled:opacity-50 cursor-pointer"
              >
                {saving ? (
                  <PulseDots size="sm" tone="light" label="Saving API key" />
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    Save & activate key
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Saved keys list */}
        <section className="rounded-3xl bg-white border border-[#ebe9e4] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[#ebe9e4] bg-[#fbfaf7]">
            <div>
              <h2 className="text-[15.5px] font-medium text-[#141414]">
                Saved profiles ({allProfiles.length})
              </h2>
              <p className="text-[12.5px] text-[#6f6e6a]">
                Select which provider and model powers your Harness chat requests.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSelectActive(null)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium border cursor-pointer ${
                activeKeyRef === null
                  ? "bg-[#141414] text-white border-[#141414]"
                  : "bg-white text-[#5c5a56] border-[#ebe9e4] hover:bg-[#f1efea]"
              }`}
            >
              Server default
            </button>
          </div>

          {loading && allProfiles.length === 0 ? (
            <div className="px-6 py-10 flex justify-center">
              <PulseDots label="Loading saved API keys" />
            </div>
          ) : allProfiles.length === 0 ? (
            <div className="px-6 py-10 text-center text-[13.5px] text-[#8b8a87]">
              No BYOK keys saved yet. Add one above or continue with the Engine server
              default.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#f1efea] text-[11.5px] text-[#6f6e6a]">
                  <tr>
                    <th className="px-6 py-3 font-medium">Profile</th>
                    <th className="px-4 py-3 font-medium">Operator / Model</th>
                    <th className="px-4 py-3 font-medium">Key</th>
                    <th className="px-4 py-3 font-medium">Storage</th>
                    <th className="px-6 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1efea]">
                  {allProfiles.map((p) => {
                    const isActive = activeKeyRef === p.ref;
                    return (
                      <tr key={p.ref} className="hover:bg-[#fbfaf7]/60">
                        <td className="px-6 py-3.5 font-medium text-[#141414]">
                          {p.label}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-mono text-[12px] text-[#141414]">
                            {p.model}
                          </div>
                          <div className="text-[11px] uppercase text-[#8b8a87]">
                            {p.provider}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#6f6e6a]">
                          {p.keyPreview}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                              p.storage === "cloud"
                                ? "bg-[#f5f3ff] text-[#6d28d9]"
                                : "bg-[#eff6ff] text-[#1d4ed8]"
                            }`}
                          >
                            {p.storage === "cloud" ? (
                              <>
                                <Database className="w-3 h-3" /> Encrypted DB
                              </>
                            ) : (
                              <>
                                <HardDrive className="w-3 h-3" /> Local
                              </>
                            )}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isActive ? (
                              <span className="rounded-full bg-[#f0fdf4] px-2.5 py-1 font-mono text-[11px] font-medium text-[#15803d]">
                                Active
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void onSelectActive(p.ref)}
                                className="rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#3a3936] hover:bg-[#f1efea] cursor-pointer"
                              >
                                Use
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === p.ref}
                              onClick={() =>
                                p.storage === "cloud"
                                  ? void handleDeleteCloud(p.id)
                                  : handleDeleteLocal(p.id)
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-[#ebe9e4] bg-white px-3 py-1 text-[12px] text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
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
      </div>
    </div>
  );
}

export default ModelsTab;
