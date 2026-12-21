import { runAgentTask } from "../agents/orcharstrator.ts";
import { runGithubAgent } from "../agents/github";
import { runAskQuery } from "../ask/orcharstrator.ts";
import { runPlanCreate } from "../plan/orcharstrator.ts";
import { routeQuery } from "./router.ts";
import type { HarnessRunOptions, HarnessRunResult } from "./types.ts";

export async function runHarnessQuery(
  query: string,
  options: HarnessRunOptions = {},
): Promise<HarnessRunResult> {
  const trimmed = query.trim();
  const codebasePath = options.codebasePath ?? process.cwd();
  const maxSteps = options.maxSteps ?? 20;

  const decision = options.overrideMode
    ? {
        mode: options.overrideMode,
        confidence: 1,
        reasoning: "Explicit mode override provided.",
        suggestedTools: [],
      }
    : await routeQuery(trimmed);

  options.onRouteDecided?.(decision);

  if (decision.mode === "ask") {
    const res = await runAskQuery(trimmed, { codebasePath, maxSteps });
    return {
      query: trimmed,
      decision,
      summary: res.answer,
    };
  }

  if (decision.mode === "plan") {
    const plan = await runPlanCreate(trimmed, codebasePath);
    return {
      query: trimmed,
      decision,
      summary: plan.researchSummary ?? `Generated ${plan.steps.length} step plan.`,
      plan,
    };
  }

  if (decision.mode === "github") {
    const res = await runGithubAgent({
      goal: trimmed,
      cwd: codebasePath,
      chatId: options.chatId,
      useSandbox: true,
      maxSteps,
    });
    return {
      query: trimmed,
      decision,
      summary: res.summary,
      sandboxId: res.sandboxId,
      runtime: res.runtime,
      containerName: res.containerName,
      changes: res.changes,
      applied: false,
      errors: [],
      approval: res.approval,
    };
  }

  const res = await runAgentTask(trimmed, {
    codebasePath,
    chatId: options.chatId,
    runtime: options.runtime,
    maxSteps,
    autoApply: options.autoApply,
  });

  return {
    query: trimmed,
    decision,
    summary: res.summary,
    sandboxId: res.sandboxId,
    runtime: res.runtime,
    containerName: res.containerName,
    changes: res.changes,
    applied: res.applied,
    errors: res.errors,
    approval: res.approval,
  };
}
