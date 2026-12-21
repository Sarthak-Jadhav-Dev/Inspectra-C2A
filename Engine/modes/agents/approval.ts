import crypto from "node:crypto";
import type { actionTracker } from "./action_tracker";
import type { ToolExecutor } from "./tool-executor";
import type { ActionLog } from "./types";
import { composeBeforeAfter, formatPatch } from "./diff-view";

export interface ApprovalItem {
  id: string;
  label: string;
  path: string;
  actionIds: string[];
  kinds: string[];
  patch: string | null;
}

export interface PendingApproval {
  id: string;
  createdAt: Date;
  source: string;
  codebasePath: string;
  summary: string;
  sandboxId?: string;
  items: ApprovalItem[];
  tracker: actionTracker;
  hostExecutor: ToolExecutor;
}

export interface SerializedApproval {
  id: string;
  createdAt: string;
  source: string;
  codebasePath: string;
  summary: string;
  sandboxId?: string;
  items: ApprovalItem[];
}

const approvalStore = new Map<string, PendingApproval>();

function buildApprovalItems(pending: ActionLog[]): ApprovalItem[] {
  const byPath = new Map<string, ActionLog[]>();
  const shells: ActionLog[] = [];

  for (const a of pending) {
    if (a.type === "tool_execute") {
      shells.push(a);
      continue;
    }
    const key = a.path;
    if (!byPath.has(key)) byPath.set(key, []);
    byPath.get(key)!.push(a);
  }

  const items: ApprovalItem[] = [];
  const pathEntries = [...byPath.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );

  for (const [p, acts] of pathEntries) {
    const sorted = [...acts].sort(
      (x, y) => x.timestamp.getTime() - y.timestamp.getTime(),
    );
    const ids = sorted.map((x) => x.id);
    const kinds = [...new Set(sorted.map((x) => x.type))];

    if (sorted.every((x) => x.type === "folder_create")) {
      items.push({
        id: `item_${items.length}`,
        label: `Create folder: ${p}`,
        path: p,
        actionIds: ids,
        kinds,
        patch: null,
      });
      continue;
    }

    const { before, after } = composeBeforeAfter(sorted);
    const patch = formatPatch(p, before, after);
    items.push({
      id: `item_${items.length}`,
      label: `${p} (${kinds.join(", ")})`,
      path: p,
      actionIds: ids,
      kinds,
      patch,
    });
  }

  for (const s of shells) {
    items.push({
      id: `item_${items.length}`,
      label: `Shell: ${s.details.command ?? "(no command)"}`,
      path: "shell",
      actionIds: [s.id],
      kinds: ["tool_execute"],
      patch: null,
    });
  }

  return items;
}

export function serializeApproval(entry: PendingApproval): SerializedApproval {
  return {
    id: entry.id,
    createdAt: entry.createdAt.toISOString(),
    source: entry.source,
    codebasePath: entry.codebasePath,
    summary: entry.summary,
    sandboxId: entry.sandboxId,
    items: entry.items,
  };
}

export function createPendingApproval(input: {
  source: string;
  codebasePath: string;
  summary: string;
  sandboxId?: string;
  tracker: actionTracker;
  hostExecutor: ToolExecutor;
}): SerializedApproval | null {
  const pending = input.tracker.pendingMutations();
  if (pending.length === 0) return null;

  const id = `appr-${crypto.randomBytes(6).toString("hex")}`;
  const entry: PendingApproval = {
    id,
    createdAt: new Date(),
    source: input.source,
    codebasePath: input.codebasePath,
    summary: input.summary,
    sandboxId: input.sandboxId,
    items: buildApprovalItems(pending),
    tracker: input.tracker,
    hostExecutor: input.hostExecutor,
  };

  approvalStore.set(id, entry);
  return serializeApproval(entry);
}

export function listPendingApprovals(): SerializedApproval[] {
  return [...approvalStore.values()].map(serializeApproval);
}

export function getPendingApproval(id: string): SerializedApproval | undefined {
  const entry = approvalStore.get(id);
  return entry ? serializeApproval(entry) : undefined;
}

export function applyPendingApproval(
  id: string,
  actionIds?: string[],
): { found: boolean; applied: boolean; errors: string[] } {
  const entry = approvalStore.get(id);
  if (!entry) {
    return { found: false, applied: false, errors: ["Approval not found"] };
  }

  const allowedSet = actionIds ? new Set(actionIds) : null;
  for (const a of entry.tracker.pendingMutations()) {
    const approved = !allowedSet || allowedSet.has(a.id);
    entry.tracker.updateStatus(a.id, approved ? "approved" : "rejected", approved);
  }

  const { errors } = entry.hostExecutor.applyApprovedFromTracker();
  entry.hostExecutor.clearStaging();
  approvalStore.delete(id);

  return {
    found: true,
    applied: errors.length === 0,
    errors,
  };
}

export function rejectPendingApproval(id: string): { found: boolean } {
  const entry = approvalStore.get(id);
  if (!entry) return { found: false };

  for (const a of entry.tracker.pendingMutations()) {
    entry.tracker.updateStatus(a.id, "rejected", false);
  }
  entry.hostExecutor.clearStaging();
  approvalStore.delete(id);
  return { found: true };
}
