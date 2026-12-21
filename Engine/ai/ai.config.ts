import { AsyncLocalStorage } from "node:async_hooks";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export type ModelProviderId =
  | "openrouter"
  | "openai"
  | "anthropic"
  | "google"
  | "custom";

export interface ByokModelConfig {
  provider: ModelProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export interface ProviderCatalogEntry {
  id: ModelProviderId;
  label: string;
  defaultModel: string;
  placeholderKey: string;
  requiresBaseUrl?: boolean;
  models: string[];
}

export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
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
      "deepseek/deepseek-chat",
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

const modelContext = new AsyncLocalStorage<ByokModelConfig>();

export function runWithModelConfig<T>(
  config: ByokModelConfig | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  if (!config || !config.apiKey?.trim()) {
    return fn();
  }
  return modelContext.run(
    {
      ...config,
      apiKey: config.apiKey.trim(),
      model: config.model.trim(),
      baseUrl: config.baseUrl?.trim() || undefined,
    },
    fn,
  );
}

export function getActiveModelConfig(): ByokModelConfig | undefined {
  return modelContext.getStore();
}

export async function getAgentModel(override?: ByokModelConfig) {
  const cfg = override ?? modelContext.getStore();

  if (cfg && cfg.apiKey?.trim()) {
    const modelId = cfg.model.trim();
    switch (cfg.provider) {
      case "openai": {
        const provider = createOpenAI({
          apiKey: cfg.apiKey,
          ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}),
        });
        return provider(modelId || "gpt-4.1");
      }
      case "anthropic": {
        const provider = createAnthropic({
          apiKey: cfg.apiKey,
          ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}),
        });
        return provider(modelId || "claude-sonnet-4-20250514");
      }
      case "google": {
        const provider = createGoogleGenerativeAI({
          apiKey: cfg.apiKey,
          ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}),
        });
        return provider(modelId || "gemini-2.5-flash");
      }
      case "custom": {
        const provider = createOpenAI({
          apiKey: cfg.apiKey,
          baseURL: cfg.baseUrl,
        });
        return provider(modelId || "default");
      }
      case "openrouter":
      default: {
        const provider = createOpenRouter({ apiKey: cfg.apiKey });
        return provider(modelId || "openrouter/free");
      }
    }
  }

  // Fallback to Engine server default (OpenRouter env)
  const provider = createOpenRouter({ apiKey: process.env.api_Key });
  const modelId = process.env.default_mode || "openrouter/free";
  return provider(modelId);
}
