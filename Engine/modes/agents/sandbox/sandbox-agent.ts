import { stepCountIs, ToolLoopAgent } from "ai";
import { getAgentModel } from "../../../ai";
import { createSandboxSession } from "./manager";
import { createSandboxTools } from "./tools";
import type { SandboxRunOptions, SandboxRunResult } from "./types";

export async function runSandboxAgent(
  options: SandboxRunOptions,
): Promise<SandboxRunResult> {
  const sandbox = createSandboxSession({
    sourcePath: options.sourcePath ?? process.cwd(),
    excludePatterns: options.excludePatterns,
    timeoutMs: options.timeoutMs,
    keepOnExit: options.keepSandbox,
  });

  try {
    const tools = createSandboxTools(sandbox);
    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 20),
      instructions: [
        `You are running inside an isolated Sandbox (${sandbox.id}).`,
        `Sandbox root: ${sandbox.path}`,
        `Source workspace: ${sandbox.sourcePath}`,
        "All file edits and shell commands execute strictly inside the sandbox.",
        "Use sandbox_diff to verify your changes before finishing.",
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

    const changes = sandbox.getChanges();
    return {
      sandboxId: sandbox.id,
      sandboxPath: sandbox.path,
      summary: result.text?.trim() ?? "",
      changes,
      applied: false,
      errors: [],
    };
  } finally {
    if (!options.keepSandbox) {
      sandbox.cleanup();
    }
  }
}
