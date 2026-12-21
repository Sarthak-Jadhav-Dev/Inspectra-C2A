"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Box, GitBranch, ListChecks, Lock, Search, ShieldCheck } from "lucide-react";

type ModeId = "ASK" | "PLAN" | "SANDBOX" | "GITHUB";

interface ModeDetail {
  id: ModeId;
  title: string;
  tagline: string;
  sampleQuery: string;
  confidence: string;
  diskPolicy: string;
  diskSafe: boolean;
  reasoning: string;
  tools: string[];
  outcome: string;
  icon: typeof Search;
  iconBg: string;
  badgeCls: string;
}

const MODE_DETAILS: ModeDetail[] = [
  {
    id: "ASK",
    title: "Read-only answers",
    tagline: "Explore code, trace flows, and search without modifying a file.",
    sampleQuery: "How does the double-JWT proxy verify requests between Backend and Engine?",
    confidence: "96%",
    diskPolicy: "Read-only · never writes",
    diskSafe: true,
    reasoning: "Informational architecture question requiring codebase inspection only.",
    tools: [
      "read_file",
      "list_files",
      "search_files",
      "analyze_codebase",
      "list_skills",
      "web_search",
    ],
    outcome: "Returns a grounded answer with exact file paths. Real disk stays untouched.",
    icon: Search,
    iconBg: "bg-gradient-to-br from-[#b9d4ff] to-[#5e8ff0]",
    badgeCls: "bg-[#eff6ff] text-[#1d4ed8]",
  },
  {
    id: "PLAN",
    title: "Structured blueprints",
    tagline: "Research the repo and draft 1–15 ordered steps before editing.",
    sampleQuery: "Plan a step-by-step migration to add refresh tokens to the auth flow.",
    confidence: "93%",
    diskPolicy: "Blueprint first · sandbox on execute",
    diskSafe: true,
    reasoning: "Multi-file architectural change that benefits from an explicit step breakdown.",
    tools: [
      "read_file",
      "search_files",
      "analyze_codebase",
      "generatePlan",
      "sandbox_exec",
    ],
    outcome: "Outputs complexity-tagged steps you can inspect, then run in an isolated sandbox.",
    icon: ListChecks,
    iconBg: "bg-gradient-to-br from-[#d2c3ff] to-[#9c84f4]",
    badgeCls: "bg-[#f5f3ff] text-[#6d28d9]",
  },
  {
    id: "SANDBOX",
    title: "Isolated execution",
    tagline: "Edit code, build, and run tests in a temp copy until you approve.",
    sampleQuery: "Fix the timeout handling in sandbox/manager.ts and verify the build passes.",
    confidence: "95%",
    diskPolicy: "Isolated temp copy · approval gated",
    diskSafe: false,
    reasoning: "Concrete code edit and shell verification task mapped to sandbox execution.",
    tools: [
      "sandbox_read_file",
      "sandbox_write_file",
      "sandbox_exec",
      "sandbox_diff",
      "sandbox_reset",
    ],
    outcome: "Stages a unified diff in the Approvals tab. Your repo only changes when you approve.",
    icon: Box,
    iconBg: "bg-gradient-to-br from-[#e2fc94] to-[#acdf40]",
    badgeCls: "bg-[#f0fdf4] text-[#15803d]",
  },
  {
    id: "GITHUB",
    title: "Branches, PRs & issues",
    tagline: "Manage git workflows and GitHub threads while keeping edits sandboxed.",
    sampleQuery: "Check git diff, list open pull requests, and draft a fix branch for issue #14.",
    confidence: "94%",
    diskPolicy: "Git metadata · sandboxed edits",
    diskSafe: false,
    reasoning: "Primary intent targets repository history, pull requests, and branch workflow.",
    tools: [
      "git_status",
      "git_diff",
      "git_log",
      "git_create_branch",
      "github_list_prs",
      "github_create_pr",
    ],
    outcome: "Fetches live PR/issue context and isolates any requested code fixes in a sandbox.",
    icon: GitBranch,
    iconBg: "bg-gradient-to-br from-[#ffc996] to-[#ff964a]",
    badgeCls: "bg-[#fff7ed] text-[#c2410c]",
  },
];

export function HowItWorksSection() {
  const [activeId, setActiveId] = useState<ModeId>("SANDBOX");
  const active = MODE_DETAILS.find((m) => m.id === activeId) ?? MODE_DETAILS[2]!;
  const ActiveIcon = active.icon;

  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-6xl px-6 py-24 border-t border-[#ebe9e4]"
    >
      {/* Editorial header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
        <div className="max-w-2xl">
          <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.05] text-[#121212]">
            One prompt.{" "}
            <span className="italic font-normal">Four specialized modes.</span>
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-[#5c5a56] max-w-[58ch]">
            Every query hits the Harness router first. It classifies intent, selects
            the safest toolset, and lets you override the route before anything runs.
          </p>
        </div>
        <Link
          href="/workspace"
          className="inline-flex items-center gap-2 self-start md:self-auto rounded-full bg-[#141414] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2a2a2a] transition-colors"
        >
          Open workspace <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Asymmetric ruled index + live route sheet (no 4-card grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: hairline-ruled interactive mode list */}
        <div
          role="tablist"
          aria-label="Inspectra Harness modes"
          className="lg:col-span-5 border-t border-[#e2dfd9]"
        >
          {MODE_DETAILS.map((m) => {
            const Icon = m.icon;
            const isSelected = m.id === activeId;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`panel-${m.id}`}
                onClick={() => setActiveId(m.id)}
                className={`group w-full text-left flex items-start gap-4 py-5 border-b border-[#e2dfd9] transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141414]/20 ${
                  isSelected ? "bg-[#f5f3ee]/70 px-3 -mx-3 rounded-xl border-b-transparent" : "hover:bg-[#f5f3ee]/40"
                }`}
              >
                <span
                  className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${m.iconBg} shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isSelected ? "scale-100" : "scale-95 opacity-85 group-hover:opacity-100"
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 text-[#141414]" strokeWidth={1.75} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[17px] font-medium tracking-[-0.02em] text-[#141414]">
                      {m.title}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${m.badgeCls}`}
                    >
                      {m.id}
                    </span>
                  </div>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-[#5c5a56]">
                    {m.tagline}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: single live Harness routing preview sheet */}
        <div
          id={`panel-${active.id}`}
          role="tabpanel"
          className="lg:col-span-7 rounded-[26px] bg-white border border-[#ebe9e4] p-7 sm:p-8 shadow-[0_22px_48px_-32px_rgba(40,35,25,0.22)]"
        >
          {/* Incoming query bubble */}
          <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#f1efea]">
            <div className="min-w-0">
              <div className="font-mono text-[11px] text-[#8b8a87] mb-2">
                POST /api/harness
              </div>
              <p className="font-serif text-[22px] sm:text-[25px] leading-[1.28] tracking-tight text-[#141414]">
                “{active.sampleQuery}”
              </p>
            </div>
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${active.iconBg} shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]`}
            >
              <ActiveIcon className="w-5 h-5 text-[#141414]" strokeWidth={1.75} />
            </span>
          </div>

          {/* Classified route telemetry */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 py-5 border-b border-[#f1efea]">
            <div>
              <div className="text-[11.5px] text-[#8b8a87] mb-1">Selected route</div>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-[11.5px] font-medium ${active.badgeCls}`}
              >
                {active.id}
              </span>
            </div>
            <div>
              <div className="text-[11.5px] text-[#8b8a87] mb-1">Confidence</div>
              <div className="font-mono text-[14px] font-medium text-[#141414] tabular-nums">
                {active.confidence}
              </div>
            </div>
            <div>
              <div className="text-[11.5px] text-[#8b8a87] mb-1">Disk guarantee</div>
              <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3a3936]">
                {active.diskSafe ? (
                  <Lock className="w-3.5 h-3.5 text-[#1d4ed8]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#15803d]" />
                )}
                <span>{active.diskPolicy}</span>
              </div>
            </div>
          </div>

          {/* Reasoning */}
          <div className="py-5 border-b border-[#f1efea]">
            <div className="text-[11.5px] text-[#8b8a87] mb-1.5">Router reasoning</div>
            <p className="text-[14px] leading-relaxed text-[#3a3936]">
              {active.reasoning}
            </p>
          </div>

          {/* Dispatched toolset */}
          <div className="pt-5">
            <div className="text-[11.5px] text-[#8b8a87] mb-2.5">
              Tools dispatched by Engine
            </div>
            <div className="flex flex-wrap gap-2">
              {active.tools.map((tool) => (
                <code
                  key={tool}
                  className="rounded-lg bg-[#f5f3ee] border border-[#ebe9e4] px-2.5 py-1 font-mono text-[12px] text-[#1f1e1c]"
                >
                  {tool}
                </code>
              ))}
            </div>
          </div>

          {/* Outcome bar */}
          <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#fbfaf7] border border-[#ebe9e4] px-4 py-3 text-[13px] text-[#3a3936]">
            <span>{active.outcome}</span>
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1 shrink-0 font-medium text-[#141414] hover:underline"
            >
              Try {active.id} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HowItWorksSection;
