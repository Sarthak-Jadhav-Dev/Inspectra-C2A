import fs from "node:fs";
import path from "node:path";
import type { SandboxManager } from "../sandbox/manager";
import { truncateHeadTail } from "./output-hygiene";

export interface VerificationCheck {
  name: string;
  command: string;
  passed: boolean;
  exitCode: number | null;
  durationMs: number;
  output: string;
}

export interface VerificationReport {
  allPassed: boolean;
  checks: VerificationCheck[];
  summary: string;
}

function detectChecks(sandboxPath: string): Array<{ name: string; command: string }> {
  const checks: Array<{ name: string; command: string }> = [];
  const pkgPath = path.join(sandboxPath, "package.json");
  const tsconfigPath = path.join(sandboxPath, "tsconfig.json");
  const hasNodeModules = fs.existsSync(path.join(sandboxPath, "node_modules"));

  if (!hasNodeModules) {
    // Avoid noisy "command not found" failures in lightweight temp copies without node_modules
    return checks;
  }

  let scripts: Record<string, string> = {};
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        scripts?: Record<string, string>;
      };
      scripts = pkg.scripts ?? {};
    } catch {
      scripts = {};
    }
  }

  if (scripts.typecheck) {
    checks.push({ name: "typecheck", command: "bun run typecheck" });
  } else if (fs.existsSync(tsconfigPath)) {
    checks.push({ name: "tsc", command: "bunx tsc --noEmit" });
  }

  if (scripts.lint) {
    checks.push({ name: "lint", command: "bun run lint" });
  }

  if (scripts.test) {
    checks.push({ name: "test", command: "bun test" });
  }

  return checks;
}

/**
 * Automatically detects and runs available typecheck/lint/test commands inside
 * the isolated sandbox and returns a concise, uniformly formatted report.
 */
export function runVerificationSuite(sandbox: SandboxManager): VerificationReport {
  const detected = detectChecks(sandbox.path);
  if (detected.length === 0) {
    return {
      allPassed: true,
      checks: [],
      summary:
        "No runnable verification checks detected inside sandbox (node_modules not present). Review sandbox_diff carefully.",
    };
  }

  const checks: VerificationCheck[] = [];
  for (const c of detected) {
    const res = sandbox.exec(c.command, 60_000);
    const combined = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
    const trunc = truncateHeadTail(combined, { maxLines: 50, maxChars: 3_000 });
    checks.push({
      name: c.name,
      command: c.command,
      passed: res.exitCode === 0 && !res.timedOut,
      exitCode: res.exitCode,
      durationMs: res.durationMs,
      output: trunc.text,
    });
  }

  const allPassed = checks.every((c) => c.passed);
  const summary = checks
    .map(
      (c) =>
        `${c.passed ? "PASS" : "FAIL"} ${c.name} (exit ${c.exitCode ?? "null"}, ${c.durationMs}ms)`,
    )
    .join(" | ");

  return { allPassed, checks, summary };
}
