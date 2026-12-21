import { stepCountIs, ToolLoopAgent } from "ai";
import { getAgentModel } from "../../ai";
import { defaultAgentConfig } from "./types";
import { actionTracker } from "./action_tracker";
import { ToolExecutor } from "./tool-executor";
import { createAgentTools } from "./agent-tools";
import { createPendingApproval, type SerializedApproval } from "./approval";
import {
  acquireSandbox,
  createSandboxTools,
  releaseSandbox,
  type SandboxFileChange,
  type SandboxRuntime,
} from "./sandbox";

export interface AgentTaskOptions {
  codebasePath?: string;
  chatId?: string;
  runtime?: SandboxRuntime;
  maxSteps?: number;
  autoApply?: boolean;
}

export interface AgentTaskResult {
  summary: string;
  sandboxId: string;
  runtime: SandboxRuntime;
  containerName?: string;
  changes: SandboxFileChange[];
  applied: boolean;
  errors: string[];
  approval?: SerializedApproval | null;
}

export async function runAgentTask(
  goal: string,
  options: AgentTaskOptions = {},
): Promise<AgentTaskResult> {
  const config = defaultAgentConfig();
  if (options.codebasePath) {
    config.codebasePath = options.codebasePath;
  }

  const acquired = acquireSandbox({
    sourcePath: config.codebasePath,
    chatId: options.chatId,
    runtime: options.runtime,
    excludePatterns: config.excludePatterns,
    timeoutMs: config.sandbox?.timeoutMs,
  });
  const { sandbox } = acquired;

  const sandboxConfig = {
    ...config,
    codebasePath: sandbox.path,
  };
  const sandboxTracker = new actionTracker();
  const sandboxExecutor = new ToolExecutor(sandboxTracker, sandboxConfig);

  const approvalTracker = new actionTracker();
  const hostExecutor = new ToolExecutor(approvalTracker, config);

  try {
    const tools = {
      ...(await createAgentTools(sandboxExecutor)),
      ...createSandboxTools(sandbox),
    };

    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 15),
      instructions: [
        `Isolated Sandbox ID: ${sandbox.id}`,
        `Sandbox root: ${sandbox.path}`,
        "All file operations and shell executions run inside the isolated sandbox.",
        "Real workspace files are untouched until approved.",
      ].join("\n"),
      tools,
    });

    const result = await agent.generate({
      prompt: goal.trim(),
    });

    const summary = result.text?.trim() ?? "";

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
        summary,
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
      source: "agent",
      codebasePath: config.codebasePath,
      summary,
      sandboxId: sandbox.id,
      tracker: approvalTracker,
      hostExecutor,
    });

    return {
      summary,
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
