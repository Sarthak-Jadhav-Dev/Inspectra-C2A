import type { ByokProvider, LocalByokKey } from "./types";

const LOCAL_KEYS_STORAGE = "inspectra_byok_local_keys";
const ACTIVE_KEY_STORAGE = "inspectra_byok_active";

export function maskLocalKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}`;
}

export function loadLocalByokKeys(): LocalByokKey[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEYS_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalByokKey[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalByokKeys(keys: LocalByokKey[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_KEYS_STORAGE, JSON.stringify(keys));
}

export function addLocalByokKey(input: {
  label: string;
  provider: ByokProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
}): LocalByokKey {
  const next: LocalByokKey = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: input.label.trim(),
    provider: input.provider,
    model: input.model.trim(),
    apiKey: input.apiKey.trim(),
    baseUrl: input.baseUrl?.trim() || null,
    keyPreview: maskLocalKey(input.apiKey),
    storage: "local",
    createdAt: new Date().toISOString(),
  };
  const all = [next, ...loadLocalByokKeys()];
  saveLocalByokKeys(all);
  return next;
}

export function removeLocalByokKey(id: string): LocalByokKey[] {
  const remaining = loadLocalByokKeys().filter((k) => k.id !== id);
  saveLocalByokKeys(remaining);
  if (getActiveByokRef() === `local:${id}`) {
    setActiveByokRef(null);
  }
  return remaining;
}

/** Stored ref format: "local:<id>" | "cloud:<mongoId>" | null */
export function getActiveByokRef(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_KEY_STORAGE);
}

export function setActiveByokRef(ref: string | null): void {
  if (typeof window === "undefined") return;
  if (ref) window.localStorage.setItem(ACTIVE_KEY_STORAGE, ref);
  else window.localStorage.removeItem(ACTIVE_KEY_STORAGE);
}
