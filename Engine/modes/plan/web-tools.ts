import { tool } from "ai";
import { z } from "zod";
import Firecrawl from "@mendable/firecrawl-js";
import type { actionTracker } from "../agents/action_tracker";
import { formatToolError, truncateHeadTail } from "../agents/harness-core/output-hygiene";
import { checkDomainPolicy } from "../agents/harness-core/safety-policy";

let client: Firecrawl | null = null;

function getClient() {
  if (client) return client;
  client = new Firecrawl({
    apiKey: process.env.FIRECRAWL_API_KEY || "",
  });
  return client;
}

export function createWebTools(
  tracker: actionTracker,
  codebasePath: string = process.cwd(),
) {
  return {
    web_search: tool({
      description: "Search the web. Returns title/url/snippet list.",
      inputSchema: z.object({
        query: z.string().min(1),
        limit: z.number().int().min(1).max(10).optional().default(5),
      }),
      execute: async ({ query, limit }) => {
        try {
          const res = await getClient().search(query, {
            limit,
            sources: ["web"],
          });

          const items = (res.web ?? []).slice(0, limit);
          const out =
            items
              .map((d, i) => {
                const title = ("title" in d && d.title) || "(untitled)";
                const url = ("url" in d && d.url) || "";
                const snip = ("snippet" in d && d.snippet) || "";
                return `${i + 1}. ${title}\n   ${url}\n   ${snip}`;
              })
              .join("\n\n") || "(no result)";

          const truncated = truncateHeadTail(out, { maxLines: 120, maxChars: 8_000 }).text;
          tracker.log({
            type: "code_analysis",
            path: `web_search:${query}`,
            details: { after: truncated, toolName: "web_search" },
            status: "executed",
          });

          return truncated;
        } catch (err) {
          return formatToolError("web_search", err);
        }
      },
    }),

    web_crawl: tool({
      description: "Scrape a URL into markdown text (subject to domain safety policy).",
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => {
        const policy = checkDomainPolicy(url, codebasePath);
        if (!policy.allowed) {
          return formatToolError("web_crawl", new Error(policy.reason ?? "Domain blocked"), {
            requiresApproval: policy.requiresApproval,
            url,
          });
        }
        try {
          const doc = await getClient().scrape(url, { formats: ["markdown"] });
          const md = (doc as { markdown?: string }).markdown ?? "";
          const truncated = truncateHeadTail(md, { maxLines: 180, maxChars: 10_000 }).text;
          tracker.log({
            type: "code_analysis",
            path: `web_crawl:${url}`,
            details: { after: truncated, toolName: "web_crawl" },
            status: "executed",
          });
          return truncated || "(empty)";
        } catch (err) {
          return formatToolError("web_crawl", err, { url });
        }
      },
    }),

    fetch_url: tool({
      description:
        "HTTP GET for an external URL (blocks localhost/private IPs by default via SSRF policy).",
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => {
        const policy = checkDomainPolicy(url, codebasePath);
        if (!policy.allowed) {
          return formatToolError("fetch_url", new Error(policy.reason ?? "Domain blocked"), {
            requiresApproval: policy.requiresApproval,
            url,
          });
        }
        try {
          const r = await fetch(url, { redirect: "follow" });
          const body = await r.text();
          const truncated = truncateHeadTail(body, { maxLines: 200, maxChars: 12_000 }).text;
          const out = `HTTP ${r.status}\n\n${truncated}`;
          tracker.log({
            type: "code_analysis",
            path: `fetch:${url}`,
            details: { after: out, toolName: "fetch_url" },
            status: "executed",
          });
          return out;
        } catch (err) {
          return formatToolError("fetch_url", err, { url });
        }
      },
    }),
  };
}
