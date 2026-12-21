import {
  Output,
  extractJsonMiddleware,
  generateText,
  wrapLanguageModel,
} from "ai";
import { z } from "zod";
import { getAgentModel } from "../../ai/ai.config.ts";
import type { HarnessMode, RouteDecision } from "./types";

const routeSchema = z.object({
  mode: z.enum(["ask", "plan", "sandbox", "github"]),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
  suggestedTools: z.array(z.string()).default([]),
});

const ROUTER_SYSTEM_PROMPT = [
  "You are the Inspectra Query Router (Harness).",
  "Classify every incoming user query into exactly ONE execution mode:",
  "",
  "- ask: Read-only questions, explanations, code walkthroughs, searches, or documentation queries.",
  "- plan: Large, multi-step, ambiguous, or architectural tasks that benefit from researching and drafting a step-by-step plan first (e.g. refactors, new subsystems, migrations).",
  "- sandbox: Direct, concrete coding tasks that should be executed immediately inside an isolated Sandbox (e.g. fix a bug, add a function, write/run tests, edit a specific file, run build/lint commands).",
  "- github: Tasks involving git or GitHub operations (e.g. git status/diff/log, branches, commits, push, issues, pull requests).",
  "",
  "Pick 'sandbox' whenever a concrete code change or command execution is requested directly.",
  "Pick 'plan' when the task spans multiple components or needs explicit design/step breakdown.",
  "Pick 'ask' when no file changes, git operations, or shell commands are needed.",
  "Pick 'github' when the primary goal is git/GitHub workflow.",
  "",
  "Respond strictly with JSON matching the schema.",
].join("\n");

export function heuristicRouteQuery(query: string): RouteDecision {
  const q = query.trim().toLowerCase();

  if (
    /\b(pull request|pr\b|issue|github|git status|git diff|git log|commit|push|branch|merge|rebase)\b/.test(
      q,
    )
  ) {
    return {
      mode: "github",
      confidence: 0.7,
      reasoning: "Matched git/GitHub keywords.",
      suggestedTools: ["git_status", "git_diff", "github_list_prs", "github_list_issues"],
    };
  }

  if (
    /\b(plan|roadmap|architect|architecture|migrate|migration|redesign|refactor the entire|step-by-step|design a)\b/.test(
      q,
    )
  ) {
    return {
      mode: "plan",
      confidence: 0.7,
      reasoning: "Matched multi-step planning or architectural keywords.",
      suggestedTools: ["read_file", "search_files", "analyze_codebase"],
    };
  }

  if (
    /^(what|how|why|where|when|who|explain|describe|summarize|show me|find|list|which|does)\b/.test(
      q,
    ) ||
    q.endsWith("?")
  ) {
    if (!/\b(fix|create|add|update|modify|delete|remove|write|run|build|test|implement)\b/.test(q)) {
      return {
        mode: "ask",
        confidence: 0.75,
        reasoning: "Read-only question about the codebase.",
        suggestedTools: ["read_file", "list_files", "search_files", "analyze_codebase"],
      };
    }
  }

  return {
    mode: "sandbox",
    confidence: 0.65,
    reasoning: "Defaulting concrete action/coding request to isolated sandbox execution.",
    suggestedTools: ["sandbox_read_file", "sandbox_write_file", "sandbox_exec", "sandbox_diff"],
  };
}

export async function routeQuery(query: string): Promise<RouteDecision> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      mode: "ask",
      confidence: 1,
      reasoning: "Empty query.",
      suggestedTools: [],
    };
  }

  try {
    const model = wrapLanguageModel({
      model: await getAgentModel(),
      middleware: extractJsonMiddleware(),
    });

    const result = await generateText({
      model,
      system: ROUTER_SYSTEM_PROMPT,
      prompt: `User query:\n${trimmed}`,
      output: Output.object({ schema: routeSchema }),
    });

    const parsed = routeSchema.parse(result.output);
    return {
      mode: parsed.mode as HarnessMode,
      confidence: parsed.confidence,
      reasoning: parsed.reasoning,
      suggestedTools: parsed.suggestedTools,
    };
  } catch {
    return heuristicRouteQuery(trimmed);
  }
}
