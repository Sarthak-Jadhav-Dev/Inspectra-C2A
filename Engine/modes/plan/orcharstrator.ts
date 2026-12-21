import { ToolLoopAgent, stepCountIs } from "ai";
import { getAgentModel } from "../../ai/ai.config.ts";
import { actionTracker } from "../agents/action_tracker.ts";
import { createPendingApproval, type SerializedApproval } from "../agents/approval.ts";
import { ToolExecutor } from "../agents/tool-executor.ts";
import { createAgentTools } from "../agents/agent-tools.ts";
import { defaultAgentConfig } from "../agents/types.ts";
import {
  acquireSandbox,
  createSandboxTools,
  releaseSandbox,
  type SandboxFileChange,
  type SandboxRuntime,
} from "../agents/sandbox";
import { generatePlan } from "./planner.ts";
import type { Plan, PlanStep } from "./types.ts";
import { createWebTools } from "./web-tools.ts";

function stepPrompt(goal: string, step: PlanStep): string {
  return [`Goal: ${goal}`, `Step: ${step.title}`, step.description].join("\n");
}

export async function runPlanCreate(goal: string, codebasePath?: string): Promise<Plan> {
  return generatePlan(goal.trim(), codebasePath);
}

export interface PlanExecuteOptions {
  codebasePath?: string;
  chatId?: string;
  runtime?: SandboxRuntime;
  selectedStepIds?: string[];
  autoApply?: boolean;
  maxStepsPerPlanStep?: number;
}

export interface PlanExecuteResult {
  plan: Plan;
  executedStepIds: string[];
  outputs: Array<{ stepId: string; title: string; output: string }>;
  sandboxId: string;
  runtime: SandboxRuntime;
  containerName?: string;
  changes: SandboxFileChange[];
  applied: boolean;
  errors: string[];
  approval?: SerializedApproval | null;
}

export async function runPlanExecute(
  plan: Plan,
  options: PlanExecuteOptions = {},
): Promise<PlanExecuteResult> {
  const config = defaultAgentConfig();
  if (options.codebasePath) {
    config.codebasePath = options.codebasePath;
  }

  const selected = options.selectedStepIds?.length
    ? plan.steps.filter((s) => options.selectedStepIds!.includes(s.id))
    : plan.steps;

  const acquired = acquireSandbox({
    sourcePath: config.codebasePath,
    chatId: options.chatId,
    runtime: options.runtime,
    excludePatterns: config.excludePatterns,
    timeoutMs: config.sandbox?.timeoutMs,
  });
  const { sandbox } = acquired;

  const sandboxConfig = { ...config, codebasePath: sandbox.path };
  const sandboxTracker = new actionTracker();
  const sandboxExecutor = new ToolExecutor(sandboxTracker, sandboxConfig);

  const approvalTracker = new actionTracker();
  const hostExecutor = new ToolExecutor(approvalTracker, config);

  const outputs: Array<{ stepId: string; title: string; output: string }> = [];

  try {
    const tools = {
      ...(await createAgentTools(sandboxExecutor)),
      ...createSandboxTools(sandbox),
      ...(process.env.FIRECRAWL_API_KEY ? createWebTools(sandboxTracker) : {}),
    };

    for (const step of selected) {
      const agent = new ToolLoopAgent({
        model: await getAgentModel(),
        stopWhen: stepCountIs(options.maxStepsPerPlanStep ?? 30),
        instructions: [
          `Isolated Sandbox ID: ${sandbox.id}`,
          `Sandbox root: ${sandbox.path}`,
          "Execute all coding changes and commands inside the sandbox.",
        ].join("\n"),
        tools,
      });

      const r = await agent.generate({ prompt: stepPrompt(plan.goal, step) });
      outputs.push({
        stepId: step.id,
        title: step.title,
        output: r.text?.trim() ?? "",
      });
    }

    for (const action of sandboxTracker.pendingMutations()) {
      approvalTracker.log({
        type: action.type,
        path: action.path,
        details: action.details,
        status: "pending",
      });
    }
    const changes = sandbox.syncToTracker(approvalTracker);

    if (options.autoApply) {
      for (const a of approvalTracker.pendingMutations()) {
        approvalTracker.updateStatus(a.id, "approved", true);
      }
      const { errors } = hostExecutor.applyApprovedFromTracker();
      return {
        plan,
        executedStepIds: selected.map((s) => s.id),
        outputs,
        sandboxId: sandbox.id,
        runtime: sandbox.runtime,
        containerName: sandbox.containerName,
        changes,
        applied: errors.length === 0,
        errors,
        approval: null,
      };
    }

    const approval = createPendingApproval({
      source: "plan",
      codebasePath: config.codebasePath,
      summary: `Executed ${selected.length} step(s) for plan: ${plan.goal}`,
      sandboxId: sandbox.id,
      tracker: approvalTracker,
      hostExecutor,
    });

    return {
      plan,
      executedStepIds: selected.map((s) => s.id),
      outputs,
      sandboxId: sandbox.id,
      runtime: sandbox.runtime,
      containerName: sandbox.containerName,
      changes,
      applied: false,
      errors: [],
      approval,
    };
  } finally {
    sandboxExecutor.clearStaging();
    releaseSandbox(acquired);
  }
}
