import { stepCountIs, ToolLoopAgent } from "ai";
import { getAgentModel } from "../../../ai";
import { acquireSandbox, releaseSandbox } from "./registry";
import { createSandboxTools } from "./tools";
import type { SandboxRunOptions, SandboxRunResult } from "./types";

export async function runSandboxAgent(
  options: SandboxRunOptions,
): Promise<SandboxRunResult> {
  const acquired = acquireSandbox({
    sourcePath: options.sourcePath ?? process.cwd(),
    chatId: options.chatId,
    runtime: options.runtime,
    excludePatterns: options.excludePatterns,
    timeoutMs: options.timeoutMs,
    keepOnExit: options.keepSandbox,
  });
  const { sandbox } = acquired;

  try {
    const tools = createSandboxTools(sandbox);
    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 20),
      instructions: [
        `You are running inside an isolated ${sandbox.runtime.toUpperCase()} Sandbox (${sandbox.id}).`,
        sandbox.containerName ? `Docker container: ${sandbox.containerName}` : "",
        `Sandbox root: ${sandbox.path}`,
        `Source workspace: ${sandbox.sourcePath}`,
        "All file edits and shell commands execute strictly inside the sandbox.",
        "Use sandbox_diff to verify your changes before finishing.",
      ]
        .filter(Boolean)
        .join("\n"),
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

    const changes = sandbox.getChanges();
    return {
      sandboxId: sandbox.id,
      sandboxPath: sandbox.path,
      runtime: sandbox.runtime,
      containerName: sandbox.containerName,
      summary: result.text?.trim() ?? "",
      changes,
      applied: false,
      errors: [],
    };
  } finally {
    if (!options.keepSandbox) {
      releaseSandbox(acquired);
    }
  }
}
