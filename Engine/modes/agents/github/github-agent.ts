import { stepCountIs, ToolLoopAgent } from "ai";
import { getAgentModel } from "../../../ai";
import { actionTracker } from "../action_tracker";
import { createPendingApproval, type SerializedApproval } from "../approval";
import {
  acquireSandbox,
  createSandboxTools,
  releaseSandbox,
  type SandboxFileChange,
  type SandboxRuntime,
} from "../sandbox";
import { ToolExecutor } from "../tool-executor";
import { defaultAgentConfig } from "../types";
import { GithubClient } from "./github-client";
import { createGithubTools } from "./tools";
import type { GithubRunOptions } from "./types";

export interface GithubRunResult {
  summary: string;
  sandboxId?: string;
  runtime?: SandboxRuntime;
  containerName?: string;
  changes: SandboxFileChange[];
  approval?: SerializedApproval | null;
}

export async function runGithubAgent(
  options: GithubRunOptions,
): Promise<GithubRunResult> {
  const cwd = options.cwd ?? process.cwd();
  const useSandbox = options.useSandbox ?? true;

  if (!useSandbox) {
    const client = new GithubClient({
      owner: options.owner,
      repo: options.repo,
      cwd,
    });
    const tools = createGithubTools(client);
    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 15),
      instructions: [
        "You are the GitHub Agent for Inspectra.",
        `Repository directory: ${cwd}`,
        "Use git and GitHub tools to inspect, manage branches, issues, and pull requests.",
      ].join("\n"),
      tools,
    });
    const result = await agent.generate({
      prompt: options.goal.trim(),
      onStepFinish: options.onStepFinish
        ? ({ toolCalls }) =>
            options.onStepFinish?.({
              toolCalls: toolCalls.filter(Boolean).map((tc) => ({
                toolName: String(tc!.toolName),
                input: tc!.input,
              })),
            })
        : undefined,
    });
    return {
      summary: result.text?.trim() ?? "",
      changes: [],
      approval: null,
    };
  }

  const config = defaultAgentConfig();
  config.codebasePath = cwd;

  const acquired = acquireSandbox({
    sourcePath: cwd,
    chatId: options.chatId,
  });
  const { sandbox } = acquired;
  const approvalTracker = new actionTracker();
  const hostExecutor = new ToolExecutor(approvalTracker, config);

  try {
    const client = new GithubClient({
      owner: options.owner,
      repo: options.repo,
      cwd,
    });
    const tools = {
      ...createGithubTools(client),
      ...createSandboxTools(sandbox),
    };
    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 20),
      instructions: [
        "You are the GitHub Agent for Inspectra.",
        `Repository directory (for git/GitHub metadata): ${cwd}`,
        `Isolated Sandbox (${sandbox.id}) for any code edits/tests: ${sandbox.path}`,
        "Always perform coding changes and command execution inside the sandbox tools.",
      ].join("\n"),
      tools,
    });
    const result = await agent.generate({
      prompt: options.goal.trim(),
      onStepFinish: options.onStepFinish
        ? ({ toolCalls }) =>
            options.onStepFinish?.({
              toolCalls: toolCalls.filter(Boolean).map((tc) => ({
                toolName: String(tc!.toolName),
                input: tc!.input,
              })),
            })
        : undefined,
    });

    const summary = result.text?.trim() ?? "";
    const changes = sandbox.syncToTracker(approvalTracker);
    const approval = createPendingApproval({
      source: "github",
      codebasePath: cwd,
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
      approval,
    };
  } finally {
    releaseSandbox(acquired);
  }
}
