import type { SerializedApproval } from "../agents/approval.ts";
import type {
  CompactionStats,
  ConversationTurn,
  TodoListState,
  VerificationReport,
} from "../agents/harness-core";
import type { SandboxFileChange, SandboxRuntime } from "../agents/sandbox";
import type { Plan } from "../plan/types.ts";

export type HarnessMode = "ask" | "plan" | "sandbox" | "github";

export interface RouteDecision {
  mode: HarnessMode;
  confidence: number;
  reasoning: string;
  suggestedTools: string[];
}

export interface HarnessStreamEvent {
  type:
    | "route"
    | "context"
    | "tool_call"
    | "todo_update"
    | "verification"
    | "diff"
    | "done"
    | "error";
  payload: unknown;
}

export interface HarnessRunOptions {
  codebasePath?: string;
  chatId?: string;
  runtime?: SandboxRuntime;
  overrideMode?: HarnessMode;
  autoApply?: boolean;
  maxSteps?: number;
  history?: ConversationTurn[];
  onRouteDecided?: (decision: RouteDecision) => void;
  onEvent?: (event: HarnessStreamEvent) => void;
}

export interface HarnessRunResult {
  query: string;
  decision: RouteDecision;
  summary: string;
  plan?: Plan;
  sandboxId?: string;
  runtime?: SandboxRuntime;
  containerName?: string;
  changes?: SandboxFileChange[];
  applied?: boolean;
  errors?: string[];
  approval?: SerializedApproval | null;
  verification?: VerificationReport;
  compaction?: CompactionStats;
  todos?: TodoListState;
}
