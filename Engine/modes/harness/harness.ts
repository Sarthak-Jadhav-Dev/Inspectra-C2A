import { appendTranscript, getTodoState } from "../agents/harness-core";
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
  const chatKey = options.chatId ?? `harness-${Date.now()}`;

  const decision = options.overrideMode
    ? {
        mode: options.overrideMode,
        confidence: 1,
        reasoning: "Explicit mode override provided.",
        suggestedTools: [],
      }
    : await routeQuery(trimmed);

  options.onRouteDecided?.(decision);
  appendTranscript(chatKey, "route", { query: trimmed, decision });
  options.onEvent?.({ type: "route", payload: decision });

  let result: HarnessRunResult;

  if (decision.mode === "ask") {
    const res = await runAskQuery(trimmed, { codebasePath, maxSteps });
    result = {
      query: trimmed,
      decision,
      summary: res.answer,
      todos: getTodoState(chatKey),
    };
  } else if (decision.mode === "plan") {
    const plan = await runPlanCreate(trimmed, codebasePath);
    result = {
      query: trimmed,
      decision,
      summary: plan.researchSummary ?? `Generated ${plan.steps.length} step plan.`,
      plan,
      todos: getTodoState(chatKey),
    };
  } else if (decision.mode === "github") {
    const res = await runGithubAgent({
      goal: trimmed,
      cwd: codebasePath,
      chatId: options.chatId,
      useSandbox: true,
      maxSteps,
      onStepFinish: ({ toolCalls }) => {
        for (const tc of toolCalls) {
          appendTranscript(chatKey, "tool_call", tc);
          options.onEvent?.({ type: "tool_call", payload: tc });
        }
      },
    });
    result = {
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
      todos: getTodoState(chatKey),
    };
  } else {
    const res = await runAgentTask(trimmed, {
      codebasePath,
      chatId: options.chatId,
      runtime: options.runtime,
      maxSteps,
      autoApply: options.autoApply,
      history: options.history,
      onEvent: (evt) => {
        options.onEvent?.({
          type: evt.type as Parameters<NonNullable<HarnessRunOptions["onEvent"]>>[0]["type"],
          payload: evt.payload,
        });
      },
    });

    result = {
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
      verification: res.verification,
      compaction: res.compaction,
      todos: res.todos,
    };
  }

  appendTranscript(chatKey, "done", {
    mode: decision.mode,
    sandboxId: result.sandboxId,
    changeCount: result.changes?.length ?? 0,
    verification: result.verification?.summary,
  });

  return result;
}
