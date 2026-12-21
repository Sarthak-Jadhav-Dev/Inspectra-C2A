import crypto from "node:crypto";

export interface TruncationResult {
  text: string;
  truncated: boolean;
  totalLines: number;
  omittedLines: number;
}

/**
 * Smart head + tail truncation so logs, diffs, and large files preserve
 * both context headers and final error lines / summaries.
 */
export function truncateHeadTail(
  input: string,
  options: { maxLines?: number; maxChars?: number; headRatio?: number } = {},
): TruncationResult {
  const maxLines = options.maxLines ?? 200;
  const maxChars = options.maxChars ?? 12_000;
  const headRatio = options.headRatio ?? 0.6;

  const lines = input.split(/\r?\n/);
  const totalLines = lines.length;

  if (totalLines <= maxLines && input.length <= maxChars) {
    return {
      text: input,
      truncated: false,
      totalLines,
      omittedLines: 0,
    };
  }

  let effectiveMaxLines = maxLines;
  if (input.length > maxChars && totalLines > 0) {
    const avgCharsPerLine = Math.max(1, input.length / totalLines);
    effectiveMaxLines = Math.max(20, Math.min(maxLines, Math.floor(maxChars / avgCharsPerLine)));
  }

  const headCount = Math.max(10, Math.floor(effectiveMaxLines * headRatio));
  const tailCount = Math.max(10, effectiveMaxLines - headCount);

  if (totalLines <= headCount + tailCount) {
    // Single very long line(s) — fall back to char head + tail
    const headChars = Math.floor(maxChars * headRatio);
    const tailChars = Math.max(200, maxChars - headChars);
    const omittedChars = Math.max(0, input.length - headChars - tailChars);
    return {
      text: `${input.slice(0, headChars)}\n\n… [${omittedChars} chars omitted] …\n\n${input.slice(input.length - tailChars)}`,
      truncated: true,
      totalLines,
      omittedLines: 0,
    };
  }

  const omittedLines = totalLines - headCount - tailCount;
  const head = lines.slice(0, headCount).join("\n");
  const tail = lines.slice(totalLines - tailCount).join("\n");

  return {
    text: `${head}\n\n… [${omittedLines} lines omitted] …\n\n${tail}`,
    truncated: true,
    totalLines,
    omittedLines,
  };
}

export interface LineNumberedResult {
  path: string;
  totalLines: number;
  startLine: number;
  endLine: number;
  truncated: boolean;
  text: string;
}

export function formatLineNumbered(
  filePath: string,
  content: string,
  options: { startLine?: number; endLine?: number; maxLines?: number } = {},
): LineNumberedResult {
  const lines = content.split(/\r?\n/);
  const totalLines = lines.length;
  const start = Math.max(1, options.startLine ?? 1);
  const rawEnd = Math.min(totalLines, options.endLine ?? totalLines);
  const maxLines = options.maxLines ?? 300;
  const slice = lines.slice(start - 1, rawEnd);

  const numbered = slice.map((line, i) => `${start + i} | ${line}`).join("\n");
  const trunc = truncateHeadTail(numbered, { maxLines, maxChars: 16_000 });

  return {
    path: filePath,
    totalLines,
    startLine: start,
    endLine: rawEnd,
    truncated: trunc.truncated,
    text: trunc.text,
  };
}

export function formatToolError(
  toolName: string,
  error: unknown,
  extra?: Record<string, unknown>,
): string {
  const errObj = error instanceof Error ? error : null;
  const message = errObj ? errObj.message : String(error);
  const stackLines = errObj?.stack
    ? errObj.stack.split(/\r?\n/).slice(0, 6).join("\n")
    : undefined;

  return JSON.stringify(
    {
      ok: false,
      tool: toolName,
      error: message,
      ...(stackLines ? { stack: stackLines } : {}),
      ...(extra ?? {}),
    },
    null,
    2,
  );
}

/**
 * Tracks content hashes returned within a single session so identical reads
 * are summarized instead of re-sending large file blobs repeatedly.
 */
export class SeenContentCache {
  private seen = new Map<string, { hash: string; lines: number; count: number }>();

  checkAndRecord(
    key: string,
    content: string,
  ): { duplicate: boolean; hash: string; previousReads: number; lines: number } {
    const hash = crypto.createHash("sha256").update(content).digest("hex").slice(0, 12);
    const lines = content.split(/\r?\n/).length;
    const prev = this.seen.get(key);

    if (prev && prev.hash === hash) {
      prev.count += 1;
      return {
        duplicate: true,
        hash,
        previousReads: prev.count - 1,
        lines,
      };
    }

    this.seen.set(key, { hash, lines, count: 1 });
    return {
      duplicate: false,
      hash,
      previousReads: 0,
      lines,
    };
  }

  invalidate(key: string): void {
    this.seen.delete(key);
  }

  clear(): void {
    this.seen.clear();
  }
}
