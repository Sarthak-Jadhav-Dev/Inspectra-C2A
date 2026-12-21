import { tool, ToolLoopAgent, stepCountIs } from "ai";
import { z } from "zod";
import { getAgentModel } from "../../ai/ai.config.ts";
import { actionTracker } from "../agents/action_tracker.ts";
import { ToolExecutor } from "../agents/tool-executor.ts";
import { createAgentTools } from "../agents/agent-tools.ts";
import { createSandboxSession, createSandboxTools } from "../agents/sandbox/index.ts";
import { defaultAgentConfig, type AgentConfig } from "../agents/types.ts";
import { createWebTools } from "../plan/web-tools.ts";
import type { Plan, PlanStep } from "../plan/types.ts";
import { replyMd } from "./text.ts";
import { finishOrApprove } from "./approval-session.ts";

function readOnlyConfig(): AgentConfig {
  const c = defaultAgentConfig();
  c.tools.allowFileCreation = false;
  c.tools.allowFileModification = false;
  c.tools.allowFolderCreation = false;
  c.tools.allowShellExecution = false;
  return c;
}

async function agentOptions(config: AgentConfig, maxSteps: number) {
  return {
    model: await getAgentModel(),
    stopWhen: stepCountIs(maxSteps),
    instructions: `Workspace root: ${config.codebasePath}`,
  };
}

function createReadOnlyTools(executor: ToolExecutor) {
  return {
    read_file: tool({
      description: "Read a workspace file (relative path).",
      inputSchema: z.object({ path: z.string() }),
      execute: async ({ path: p }) => executor.readFile(p),
    }),
    list_files: tool({
      description: "List files/dirs at a path.",
      inputSchema: z.object({
        path: z.string(),
        recursive: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, recursive }) =>
        executor.listFiles(p, recursive),
    }),
    search_files: tool({
      description:
        "Find files matching a glob pattern; optional content filter.",
      inputSchema: z.object({
        root: z.string(),
        pattern: z.string(),
        content_contains: z.string().optional(),
      }),
      execute: async ({ root, pattern, content_contains }) =>
        executor.searchFiles(root, pattern, content_contains),
    }),
    analyze_codebase: tool({
      description: "Summarize the codebase structure.",
      inputSchema: z.object({ path: z.string().default(".") }),
      execute: async ({ path: p }) => executor.analyzeCodebase(p),
    }),
  };
}

function extraWebTools(tracker: actionTracker) {
  return process.env.FIRECRAWL_API_KEY ? createWebTools(tracker) : {};
}


export async function runAsk(ctx:{reply:(t:string , o?:object)=>Promise<unknown>} , question:string){
     const config = readOnlyConfig();
  const tracker = new actionTracker();
  const executor = new ToolExecutor(tracker, config);
  const tools = { ...createReadOnlyTools(executor), ...extraWebTools(tracker) };
  const agent = new ToolLoopAgent({
    ...await(agentOptions(config, 20)),
    tools,
  });

  const {text} = await agent.generate({prompt:question});
  await replyMd(ctx , text || ("no answer"))
}

export async function runAgent(ctx: { reply: (t: string, o?: object) => Promise<unknown> }, chatId: number, goal: string) {
  const config = defaultAgentConfig();
  const sandbox = createSandboxSession({
    sourcePath: config.codebasePath,
    excludePatterns: config.excludePatterns,
    timeoutMs: config.sandbox?.timeoutMs,
    keepOnExit: true,
  });

  const sandboxConfig = { ...config, codebasePath: sandbox.path };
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
      ...await agentOptions(sandboxConfig, 40),
      instructions: [
        `Isolated Sandbox ID: ${sandbox.id}`,
        `Sandbox root: ${sandbox.path}`,
        "All coding changes and shell executions run inside the sandbox.",
      ].join("\n"),
      tools,
    });
    const { text } = await agent.generate({ prompt: goal });
    if (text?.trim()) await replyMd(ctx, text.trim());

    for (const action of sandboxTracker.pendingMutations()) {
      approvalTracker.log({
        type: action.type,
        path: action.path,
        details: action.details,
        status: "pending",
      });
    }
    sandbox.syncToTracker(approvalTracker);
  } finally {
    sandbox.cleanup();
  }

  await finishOrApprove(ctx, chatId, approvalTracker, hostExecutor, '✅ Done. No file changes were needed.');
}

export async function runPlanSteps(
  ctx: { reply: (t: string, o?: object) => Promise<unknown> },
  chatId: number,
  plan: Plan,
  steps: PlanStep[],
) {
  const config = defaultAgentConfig();
  const sandbox = createSandboxSession({
    sourcePath: config.codebasePath,
    excludePatterns: config.excludePatterns,
    timeoutMs: config.sandbox?.timeoutMs,
    keepOnExit: true,
  });

  const sandboxConfig = { ...config, codebasePath: sandbox.path };
  const sandboxTracker = new actionTracker();
  const sandboxExecutor = new ToolExecutor(sandboxTracker, sandboxConfig);

  const approvalTracker = new actionTracker();
  const hostExecutor = new ToolExecutor(approvalTracker, config);

  try {
    const tools = {
      ...(await createAgentTools(sandboxExecutor)),
      ...createSandboxTools(sandbox),
      ...extraWebTools(sandboxTracker),
    };

    for (const step of steps) {
      await ctx.reply(`🔧 Executing in sandbox (${sandbox.id}): *${step.title}*`, { parse_mode: 'Markdown' });
      const prompt = [`Goal: ${plan.goal}`, `Step: ${step.title}`, step.description].join('\n');
      const agent = new ToolLoopAgent({
        ...await agentOptions(sandboxConfig, 30),
        instructions: [
          `Isolated Sandbox ID: ${sandbox.id}`,
          `Sandbox root: ${sandbox.path}`,
          "All coding changes and shell executions run inside the sandbox.",
        ].join("\n"),
        tools,
      });
      const { text } = await agent.generate({ prompt });
      if (text?.trim()) await replyMd(ctx, text.trim());
    }

    for (const action of sandboxTracker.pendingMutations()) {
      approvalTracker.log({
        type: action.type,
        path: action.path,
        details: action.details,
        status: "pending",
      });
    }
    sandbox.syncToTracker(approvalTracker);
  } finally {
    sandbox.cleanup();
  }

  await finishOrApprove(ctx, chatId, approvalTracker, hostExecutor, '✅ All steps done. No file changes needed.');
}