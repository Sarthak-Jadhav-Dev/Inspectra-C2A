import fs from "node:fs";
import path from "node:path";

export interface SafetyPolicy {
  commandAllowlist: string[];
  commandDenylist: string[];
  domainAllowlist: string[];
  domainDenylist: string[];
  blockPrivateNetwork: boolean;
}

const DEFAULT_COMMAND_DENY_PATTERNS: string[] = [
  "rm -rf /",
  "rm -rf ~",
  "mkfs",
  "dd if=",
  ":(){ :|:& };:",
  "shutdown",
  "reboot",
  "curl .*\\|.*(sh|bash)",
  "wget .*\\|.*(sh|bash)",
  "format [a-z]:",
  "del /s /q c:\\\\",
];

const DEFAULT_POLICY: SafetyPolicy = {
  commandAllowlist: [],
  commandDenylist: DEFAULT_COMMAND_DENY_PATTERNS,
  domainAllowlist: [],
  domainDenylist: [],
  blockPrivateNetwork: true,
};

export function loadSafetyPolicy(codebasePath: string): SafetyPolicy {
  const policyPath = path.join(path.resolve(codebasePath), ".inspectra", "policy.json");
  if (!fs.existsSync(policyPath)) {
    return DEFAULT_POLICY;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(policyPath, "utf8")) as Partial<SafetyPolicy>;
    return {
      commandAllowlist: Array.isArray(raw.commandAllowlist) ? raw.commandAllowlist : [],
      commandDenylist: [
        ...DEFAULT_COMMAND_DENY_PATTERNS,
        ...(Array.isArray(raw.commandDenylist) ? raw.commandDenylist : []),
      ],
      domainAllowlist: Array.isArray(raw.domainAllowlist) ? raw.domainAllowlist : [],
      domainDenylist: Array.isArray(raw.domainDenylist) ? raw.domainDenylist : [],
      blockPrivateNetwork: raw.blockPrivateNetwork ?? true,
    };
  } catch {
    return DEFAULT_POLICY;
  }
}

export interface PolicyCheckResult {
  allowed: boolean;
  requiresApproval: boolean;
  reason?: string;
}

export function checkCommandPolicy(
  command: string,
  codebasePath: string,
): PolicyCheckResult {
  const policy = loadSafetyPolicy(codebasePath);
  const cmd = command.trim();

  for (const pat of policy.commandDenylist) {
    try {
      const re = new RegExp(pat, "i");
      if (re.test(cmd)) {
        return {
          allowed: false,
          requiresApproval: true,
          reason: `Command blocked by safety policy denylist pattern: ${pat}`,
        };
      }
    } catch {
      if (cmd.toLowerCase().includes(pat.toLowerCase())) {
        return {
          allowed: false,
          requiresApproval: true,
          reason: `Command blocked by safety policy denylist: ${pat}`,
        };
      }
    }
  }

  if (policy.commandAllowlist.length > 0) {
    const allowed = policy.commandAllowlist.some((prefix) =>
      cmd.toLowerCase().startsWith(prefix.toLowerCase()),
    );
    if (!allowed) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Command is not on project allowlist (${policy.commandAllowlist.join(", ")})`,
      };
    }
  }

  return { allowed: true, requiresApproval: false };
}

function isPrivateHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".local")) {
    return true;
  }
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  if (/^0\./.test(h)) return true;
  return false;
}

export function checkDomainPolicy(
  rawUrl: string,
  codebasePath: string = process.cwd(),
): PolicyCheckResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, requiresApproval: false, reason: "Invalid URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Disallowed URL protocol: ${parsed.protocol}`,
    };
  }

  const policy = loadSafetyPolicy(codebasePath);
  const host = parsed.hostname.toLowerCase();

  if (policy.blockPrivateNetwork && isPrivateHostname(host)) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: `Blocked private/loopback host (${host}) by SSRF safety policy`,
    };
  }

  for (const denied of policy.domainDenylist) {
    if (host === denied.toLowerCase() || host.endsWith(`.${denied.toLowerCase()}`)) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Domain ${host} is blocked by project denylist`,
      };
    }
  }

  if (policy.domainAllowlist.length > 0) {
    const allowed = policy.domainAllowlist.some(
      (d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`),
    );
    if (!allowed) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Domain ${host} is not in project allowlist`,
      };
    }
  }

  return { allowed: true, requiresApproval: false };
}
