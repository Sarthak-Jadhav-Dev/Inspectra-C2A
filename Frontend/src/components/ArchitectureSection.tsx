"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Box,
  Check,
  Database,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";

type StageId = "auth" | "proxy" | "sandbox" | "approve";

interface PipelineStage {
  id: StageId;
  label: string;
  layer: string;
  port: string;
  headline: string;
  description: string;
  highlights: string[];
  artifactTitle: string;
  artifactLines: string[];
  statusLabel: string;
  icon: typeof Lock;
  accentBg: string;
  badgeCls: string;
}

const STAGES: PipelineStage[] = [
  {
    id: "auth",
    label: "Authenticate",
    layer: "Frontend → Backend",
    port: ":3000",
    headline: "Identity verified before the workspace loads",
    description:
      "Sign in with email and password, Google OAuth, or GitHub OAuth. The Backend issues a signed User JWT delivered via both Authorization header and httpOnly cookie so every workspace call is bound to a verified account.",
    highlights: [
      "Local bcryptjs password hashing plus Google & GitHub OAuth 2.0",
      "Automatic session recovery across refreshes with GET /api/auth/me",
      "Unauthenticated requests are blocked with 401 before touching MongoDB",
    ],
    artifactTitle: "POST /api/chats/:id/messages",
    artifactLines: [
      "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9…",
      "Cookie: inspectra_token=<httpOnly; sameSite=lax>",
      "",
      "{",
      '  "query": "Fix timeout handling in manager.ts",',
      '  "overrideMode": "auto"',
      "}",
    ],
    statusLabel: "User JWT verified",
    icon: Lock,
    accentBg: "bg-gradient-to-br from-[#b9d4ff] to-[#5e8ff0]",
    badgeCls: "bg-[#eff6ff] text-[#1d4ed8]",
  },
  {
    id: "proxy",
    label: "Persist & mint",
    layer: "Backend + MongoDB",
    port: ":4000",
    headline: "One proxy layer that remembers everything and trusts nothing",
    description:
      "Before forwarding a prompt to the Engine, the Backend records the query, project context, and conversation history in MongoDB. It then mints a separate, short-lived Engine JWT scoped strictly to service execution — never leaking user credentials or OAuth tokens downstream.",
    highlights: [
      "Dedicated ENGINE_JWT_SECRET with strict issuer & audience checks",
      "5-minute service token TTL limits blast radius on every call",
      "Full history persisted across Users, Projects, Chats & Messages",
    ],
    artifactTitle: "Signed Engine JWT Claims",
    artifactLines: [
      "{",
      '  "sub": "67f3c8a91e4b20012a9d4e01",',
      '  "email": "dev@company.com",',
      '  "scope": "engine",',
      '  "iss": "inspectra-backend",',
      '  "aud": "inspectra-engine",',
      '  "exp": "now + 5m"',
      "}",
    ],
    statusLabel: "Engine JWT minted",
    icon: Database,
    accentBg: "bg-gradient-to-br from-[#d2c3ff] to-[#9c84f4]",
    badgeCls: "bg-[#f5f3ff] text-[#6d28d9]",
  },
  {
    id: "sandbox",
    label: "Route & isolate",
    layer: "Engine Harness",
    port: ":3001",
    headline: "AI gets room to run — your repository stays untouched",
    description:
      "The Engine verifies the service JWT, classifies the query into Ask, Plan, Sandbox, or GitHub, and spins up a clean temporary copy of your codebase. File edits, builds, and shell commands execute inside that isolated directory with strict policy exclusions.",
    highlights: [
      "Excludes .env*, .git, node_modules, dist, build, and *.log by default",
      "Path-traversal protection blocks reads or writes outside sandbox root",
      "Timeout-bounded shell execution prevents runaway processes",
    ],
    artifactTitle: "Sandbox Execution Manifest",
    artifactLines: [
      "sandboxId:  sbx-94a2c7f1",
      "policy:     exclude [.env*, .git, node_modules]",
      "timeout:    30000ms",
      "mode:       SANDBOX (95% confidence)",
      "writes:     isolated temp directory only",
      "hostDisk:   0 bytes modified",
    ],
    statusLabel: "Isolated from host disk",
    icon: Box,
    accentBg: "bg-gradient-to-br from-[#e2fc94] to-[#acdf40]",
    badgeCls: "bg-[#f0fdf4] text-[#15803d]",
  },
  {
    id: "approve",
    label: "Review & apply",
    layer: "Approval Gate",
    port: "DIFF",
    headline: "Nothing ships to disk until a human signs off",
    description:
      "When the agent finishes, Inspectra diffs the sandbox against your original snapshot and stages every proposed edit inside an approval session. Inspect line-by-line patches in the workspace, apply only what you trust, or reject cleanly and discard the sandbox.",
    highlights: [
      "Unified patches generated per modified, added, or deleted file",
      "Apply all changes or select specific action IDs over HTTP",
      "Automatic sandbox directory cleanup runs in finally — zero clutter",
    ],
    artifactTitle: "GET /api/engine/approvals/appr-81f3d2",
    artifactLines: [
      "--- a/modes/agents/sandbox/manager.ts",
      "+++ b/modes/agents/sandbox/manager.ts",
      "@@ -188,3 +188,5 @@",
      "-  timeout: effectiveTimeout,",
      "+  timeout: Math.max(1000, effectiveTimeout),",
      "+  killSignal: 'SIGTERM',",
    ],
    statusLabel: "Awaiting human approval",
    icon: ShieldCheck,
    accentBg: "bg-gradient-to-br from-[#ffc996] to-[#ff964a]",
    badgeCls: "bg-[#fff7ed] text-[#c2410c]",
  },
];

const PILLARS = [
  {
    icon: KeyRound,
    title: "Two secrets, two boundaries",
    body: "Browser sessions run on User JWTs. Internal calls to the AI runtime require a separate short-lived Engine JWT verified for issuer, audience, and scope on every /api/* endpoint.",
  },
  {
    icon: Box,
    title: "Zero silent writes",
    body: "Sensitive files like .env* and .git are never copied into sandboxes. Commands run with bounded timeouts inside temp directories, so your working tree stays clean until you click approve.",
  },
  {
    icon: Database,
    title: "Auditable by default",
    body: "Every opened project, conversation, user prompt, Harness routing decision, confidence score, and proposed diff is persisted in MongoDB — giving you a clear record of how every change happened.",
  },
];

export function ArchitectureSection() {
  const [activeId, setActiveId] = useState<StageId>("auth");
  const active = STAGES.find((s) => s.id === activeId) ?? STAGES[0]!;
  const ActiveIcon = active.icon;
  const activeIndex = STAGES.findIndex((s) => s.id === activeId);

  return (
    <section
      id="architecture"
      className="mx-auto max-w-6xl px-6 py-24 border-t border-[#ebe9e4]"
    >
      {/* Editorial Header */}
      <div className="max-w-3xl mb-14">
        <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.05] text-[#121212]">
          Protected from{" "}
          <span className="italic font-normal">login to apply.</span>
        </h2>
        <p className="mt-5 text-[16.5px] leading-relaxed text-[#5c5a56] max-w-[64ch]">
          Most AI coding tools hand an LLM direct access to your working tree and
          your credentials. Inspectra splits identity, persistence, routing, and
          execution across three clean layers guarded by two JWT boundaries and an
          explicit human diff gate.
        </p>
      </div>

      {/* Single elevated interactive pipeline sheet (zero nested card clutter) */}
      <div className="rounded-[26px] bg-white border border-[#ebe9e4] shadow-[0_24px_48px_-34px_rgba(40,35,25,0.22)] overflow-hidden">
        {/* Top stage selector rail */}
        <div
          role="tablist"
          aria-label="Inspectra security and execution pipeline"
          className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#ebe9e4] bg-[#fbfaf7]"
        >
          {STAGES.map((stage, i) => {
            const Icon = stage.icon;
            const selected = stage.id === activeId;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`arch-panel-${stage.id}`}
                onClick={() => setActiveId(stage.id)}
                className={`relative text-left px-5 py-4 sm:px-6 sm:py-5 transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#141414]/20 ${
                  i > 0 ? "border-l border-[#ebe9e4]" : ""
                } ${
                  selected
                    ? "bg-white text-[#141414]"
                    : "text-[#6f6e6a] hover:bg-[#f5f3ee]/80 hover:text-[#141414]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className={`grid h-8 w-8 place-items-center rounded-lg ${stage.accentBg} shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] transition-opacity ${
                      selected ? "opacity-100" : "opacity-75"
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#141414]" strokeWidth={1.75} />
                  </span>
                  <span className="font-mono text-[11px] text-[#8b8a87] tabular-nums">
                    {stage.port}
                  </span>
                </div>
                <div className="text-[14.5px] font-medium tracking-[-0.015em]">
                  {stage.label}
                </div>
                <div className="text-[12px] text-[#8b8a87] mt-0.5 truncate">
                  {stage.layer}
                </div>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#141414]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Active stage detail view */}
        <div
          id={`arch-panel-${active.id}`}
          role="tabpanel"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 p-7 sm:p-9 items-start"
        >
          {/* Left: Product value prose */}
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5 mb-4">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium ${active.badgeCls}`}
              >
                <ActiveIcon className="w-3.5 h-3.5" />
                {active.statusLabel}
              </span>
              <span className="font-mono text-[11.5px] text-[#8b8a87]">
                Stage {activeIndex + 1} of {STAGES.length}
              </span>
            </div>

            <h3 className="font-serif text-3xl sm:text-[34px] font-medium tracking-[-0.03em] leading-[1.12] text-[#121212]">
              {active.headline}
            </h3>

            <p className="mt-4 text-[15.5px] leading-[1.65] text-[#5c5a56] max-w-[60ch]">
              {active.description}
            </p>

            <ul className="mt-6 space-y-2.5">
              {active.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-[14px] leading-snug text-[#2f2e2b]"
                >
                  <Check
                    className="w-4 h-4 text-[#15803d] shrink-0 mt-0.5"
                    strokeWidth={2}
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              {activeIndex < STAGES.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setActiveId(STAGES[activeIndex + 1]!.id)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#141414] px-5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
                >
                  Next: {STAGES[activeIndex + 1]!.label}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <Link
                  href="/auth"
                  className="inline-flex items-center gap-2 rounded-full bg-[#141414] px-5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#2a2a2a] transition-colors"
                >
                  Start building safely
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e2dfd9] bg-[#fbfaf7] px-4 py-2.5 text-[13.5px] font-medium text-[#141414] hover:bg-[#f1efea] transition-colors"
              >
                Open workspace
              </Link>
            </div>
          </div>

          {/* Right: Concrete wire / runtime artifact preview */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-[#fbfaf7] border border-[#ebe9e4] overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#ebe9e4] bg-[#f5f3ee]/70">
                <span className="font-mono text-[11.5px] font-medium text-[#3a3936] truncate">
                  {active.artifactTitle}
                </span>
                <span className="font-mono text-[10.5px] text-[#8b8a87] shrink-0">
                  live shape
                </span>
              </div>
              <pre className="p-4 overflow-x-auto font-mono text-[12px] leading-[1.7] text-[#2a2926]">
                {active.artifactLines.map((line, i) => {
                  let cls = "text-[#2a2926]";
                  if (line.startsWith("+")) cls = "text-[#065f46] bg-[#ecfdf5] block -mx-4 px-4";
                  else if (line.startsWith("-")) cls = "text-[#991b1b] bg-[#fef2f2] block -mx-4 px-4";
                  else if (line.startsWith("@@")) cls = "text-[#6d28d9] block -mx-4 px-4";
                  else if (line.includes("hostDisk:")) cls = "text-[#15803d] font-medium";
                  return (
                    <span key={i} className={cls}>
                      {line || " "}
                      {"\n"}
                    </span>
                  );
                })}
              </pre>
            </div>
          </div>
        </div>

        {/* Continuous trust ribbon at base of sheet */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-7 py-3.5 border-t border-[#ebe9e4] bg-[#f5f3ee]/60 font-mono text-[11.5px] text-[#3a3936]">
          <span>
            Code Anytime anywhere without your Hardware and with AI
          </span>
          <span className="text-[#15803d] font-medium">Zero unapproved disk writes</span>
        </div>
      </div>

      {/* Open editorial trust pillars (hairline top rule, no boxed cards) */}
      <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-10">
        {PILLARS.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <div key={pillar.title} className="pt-6 border-t border-[#d9d6cf]">
              <Icon
                className="w-4.5 h-4.5 text-[#141414] mb-4"
                strokeWidth={1.75}
              />
              <h3 className="text-[18px] font-medium tracking-[-0.02em] text-[#141414]">
                {pillar.title}
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#5c5a56]">
                {pillar.body}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default ArchitectureSection;
