import { env } from "../config/env.ts";
import { signEngineToken } from "../utils/jwt.ts";

export interface EngineRequestOptions {
  user: { id: string; email: string };
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
}

export async function callEngine<T = unknown>(
  options: EngineRequestOptions,
): Promise<{ status: number; data: T }> {
  const token = signEngineToken(options.user);
  const url = new URL(
    options.path.startsWith("/") ? options.path : `/${options.path}`,
    env.engineUrl,
  );

  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "x-inspectra-user-id": options.user.id,
    Accept: "application/json",
  };

  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    bodyStr = JSON.stringify(options.body);
  }

  const res = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers,
    body: bodyStr,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  return { status: res.status, data: data as T };
}
