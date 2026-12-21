import { OpenRouter } from "@openrouter/sdk";

export interface ApiKeyInfo {
  hash: string;
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  usage: number;
  usageDaily: number;
  usageWeekly: number;
  usageMonthly: number;
}

export async function listApiKeys(): Promise<ApiKeyInfo[]> {
  const openrouter = new OpenRouter({
    apiKey: process.env.management_key,
  });
  const keys = await openrouter.apiKeys.list();
  const data = Array.isArray(keys.data) ? keys.data : [];

  return data.map((el: any) => ({
    hash: String(el.hash ?? ""),
    name: String(el.name ?? ""),
    createdAt: el.createdAt ?? null,
    updatedAt: el.updatedAt ?? null,
    usage: Number(el.usage ?? 0),
    usageDaily: Number(el.usageDaily ?? 0),
    usageWeekly: Number(el.usageWeekly ?? 0),
    usageMonthly: Number(el.usageMonthly ?? 0),
  }));
}
