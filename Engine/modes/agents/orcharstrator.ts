import { stepCountIs, ToolLoopAgent } from "ai";
import { getAgentModel } from "../../ai";
import { defaultAgentConfig } from "./types";
import { actionTracker } from "./action_tracker";
import { ToolExecutor } from "./tool-executor";
import { createPendingApproval, type SerializedApproval } from "./approval";
import {
  SeenContentCache,
  appendTranscript,
  buildLayeredContext,
  createTodoTools,
  formatTodoForContext,
  getTodoState,
  runVerificationSuite,
  type CompactionStats,
  type ConversationTurn,
  type TodoListState,
  type VerificationReport,
} from "./harness-core";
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
  history?: ConversationTurn[];
  onEvent?: (event: { type: string; payload: unknown }) => void;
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
  verification?: VerificationReport;
  compaction?: CompactionStats;
  todos?: TodoListState;
}

export async function runAgentTask(
  goal: string,
  options: AgentTaskOptions = {},
): Promise<AgentTaskResult> {
  const config = defaultAgentConfig();
  if (options.codebasePath) {
    config.codebasePath = options.codebasePath;
  }

  const chatKey = options.chatId ?? `agent-${Date.now()}`;
  const acquired = acquireSandbox({
    sourcePath: config.codebasePath,
    chatId: options.chatId,
    runtime: options.runtime,
    excludePatterns: config.excludePatterns,
    timeoutMs: config.sandbox?.timeoutMs,
  });
  const { sandbox } = acquired;

  const approvalTracker = new actionTracker();
  const hostExecutor = new ToolExecutor(approvalTracker, config);
  const seenCache = new SeenContentCache();
  let codeModified = false;

  try {
    // Unified single sandbox toolset (no duplicate read_file/list_files/delete_file overlaps)
    const tools = {
      ...createSandboxTools(sandbox, {
        seenCache,
        onCodeModified: () => {
          codeModified = true;
        },
      }),
      ...createTodoTools(chatKey, (todoState) => {
        appendTranscript(chatKey, "todo_update", todoState);
        options.onEvent?.({ type: "todo_update", payload: todoState });
      }),
    };

    const built = buildLayeredContext({
      baseInstructions: [
        `Isolated ${sandbox.runtime.toUpperCase()} Sandbox ID: ${sandbox.id}`,
        sandbox.containerName ? `Docker container: ${sandbox.containerName}` : "",
        `Sandbox root: ${sandbox.path}`,
        "All file reads, targeted edits, searches, and shell commands execute inside the isolated sandbox.",
        "Real workspace files stay untouched until the user approves the unified diff.",
      ]
        .filter(Boolean)
        .join("\n"),
      codebasePath: config.codebasePath,
      currentGoal: goal,
      pinnedFacts: [`Primary user goal: ${goal.trim().slice(0, 300)}`],
      workingMemory: formatTodoForContext(chatKey),
      history: options.history,
      chatId: chatKey,
    });

    appendTranscript(chatKey, "context", {
      agentsMdLoaded: built.agentsMdLoaded,
      compaction: built.compaction,
    });
    options.onEvent?.({
      type: "context",
      payload: { agentsMdLoaded: built.agentsMdLoaded, compaction: built.compaction },
    });

    const agent = new ToolLoopAgent({
      model: await getAgentModel(),
      stopWhen: stepCountIs(options.maxSteps ?? 15),
      instructions: built.systemPrompt,
      tools,
    });

    const result = await agent.generate({
      prompt: built.userPrompt,
      onStepFinish: ({ toolCalls }) => {
        for (const tc of toolCalls) {
          if (!tc) continue;
          const payload = {
            toolName: String(tc.toolName),
            input: tc.input,
          };
          appendTranscript(chatKey, "tool_call", payload);
          options.onEvent?.({ type: "tool_call", payload });
        }
      },
    });

    const summary = result.text?.trim() ?? "";

    // Phase 5: Automatic verification feedback loop after code edits
    let verification: VerificationReport | undefined;
    if (codeModified) {
      verification = runVerificationSuite(sandbox);
      appendTranscript(chatKey, "verification", verification);
      options.onEvent?.({ type: "verification", payload: verification });
    }

    const changes = sandbox.syncToTracker(approvalTracker);
    if (changes.length > 0) {
      options.onEvent?.({
        type: "diff",
        payload: { count: changes.length, paths: changes.map((c) => c.path) },
      });
    }

    const todos = getTodoState(chatKey);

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
        verification,
        compaction: built.compaction,
        todos,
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
      verification,
      compaction: built.compaction,
      todos,
    };
  } finally {
    releaseSandbox(acquired);
  }
}
