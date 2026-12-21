import Link from "next/link";
import {
  ArrowRight,
  Box,
  GitBranch,
  ListChecks,
  Lock,
  Search,
  ShieldCheck,
} from "lucide-react";
import { OrbitHero } from "@/components/ui/orbit-cards-hero";

const MODES = [
  {
    id: "ASK",
    title: "Read-only answers",
    description:
      "Reads files, searches globs, summarizes architecture, and queries the web without ever touching disk.",
    icon: Search,
    badgeStyle: "bg-[#eff6ff] text-[#1d4ed8]",
    iconBg: "bg-gradient-to-br from-[#b9d4ff] to-[#5e8ff0]",
  },
  {
    id: "PLAN",
    title: "Structured blueprints",
    description:
      "Researches your repo and drafts 1–15 ordered steps with complexity estimates before executing a single edit.",
    icon: ListChecks,
    badgeStyle: "bg-[#f5f3ff] text-[#6d28d9]",
    iconBg: "bg-gradient-to-br from-[#d2c3ff] to-[#9c84f4]",
  },
  {
    id: "SANDBOX",
    title: "Isolated execution",
    description:
      "Copies your workspace into a temp sandbox, edits files, runs tests and builds, and stages unified diffs for review.",
    icon: Box,
    badgeStyle: "bg-[#f0fdf4] text-[#15803d]",
    iconBg: "bg-gradient-to-br from-[#e2fc94] to-[#acdf40]",
  },
  {
    id: "GITHUB",
    title: "Branches, PRs & issues",
    description:
      "Inspects git status/diff/log, manages issues and pull requests, and keeps any code modifications sandboxed.",
    icon: GitBranch,
    badgeStyle: "bg-[#fff7ed] text-[#c2410c]",
    iconBg: "bg-gradient-to-br from-[#ffc996] to-[#ff964a]",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#fbfaf7] text-[#141414]">
      <OrbitHero />

      {/* How the Harness works */}
      <section
        id="how-it-works"
        className="mx-auto max-w-6xl px-6 py-24 border-t border-[#ebe9e4]"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl">
            <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.05] text-[#121212]">
              One prompt. <span className="italic font-normal">Four specialized modes.</span>
            </h2>
            <p className="mt-4 text-[16px] leading-relaxed text-[#5c5a56] max-w-[60ch]">
              The Harness inspects every incoming query first, selects the safest
              execution path, and lets you override the decision before anything runs.
            </p>
          </div>
          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 self-start md:self-auto rounded-full bg-[#141414] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2a2a2a] transition-colors"
          >
            Open workspace <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {MODES.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-[22px] bg-white p-6 shadow-[0_0_0_1px_#ebe9e4,0_16px_32px_-24px_rgba(40,35,25,0.2)]"
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span
                      className={`grid h-10 w-10 place-items-center rounded-xl ${m.iconBg} shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]`}
                    >
                      <Icon className="w-5 h-5 text-[#141414]" strokeWidth={1.75} />
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${m.badgeStyle}`}
                    >
                      {m.id}
                    </span>
                  </div>
                  <h3 className="text-[18px] font-medium tracking-[-0.02em] text-[#141414]">
                    {m.title}
                  </h3>
                  <p className="mt-2.5 text-[14px] leading-relaxed text-[#5c5a56]">
                    {m.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture */}
      <section
        id="architecture"
        className="mx-auto max-w-6xl px-6 py-24 border-t border-[#ebe9e4]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.06] text-[#121212]">
              Protected from <span className="italic font-normal">login to apply.</span>
            </h2>
            <p className="mt-5 text-[15.5px] leading-relaxed text-[#5c5a56]">
              Every request from the web client carries a user JWT to the MongoDB-backed
              Backend, which signs a short-lived Engine JWT before forwarding queries to
              the isolated sandbox runtime.
            </p>
            <div className="mt-8 flex flex-col gap-3.5 text-[14px] text-[#3a3936]">
              <div className="flex items-center gap-3">
                <Lock className="w-4 h-4 text-[#141414] shrink-0" />
                <span>Email, Google OAuth, and GitHub OAuth session handling</span>
              </div>
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-4 h-4 text-[#141414] shrink-0" />
                <span>Short-lived Engine JWT verification on every `/api/*` call</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-[24px] bg-white p-8 shadow-[0_0_0_1px_#ebe9e4,0_22px_40px_-28px_rgba(40,35,25,0.22)]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl bg-[#fbfaf7] p-5 border border-[#ebe9e4]">
                  <div className="font-mono text-[11px] text-[#6f6e6a] mb-2">
                    :3000 · NEXT.JS
                  </div>
                  <div className="font-medium text-[15px] text-[#141414]">Frontend</div>
                  <p className="mt-1.5 text-[13px] text-[#5c5a56]">
                    Auth, Projects, Harness Chat, and unified diff approvals.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#fbfaf7] p-5 border border-[#ebe9e4]">
                  <div className="font-mono text-[11px] text-[#6f6e6a] mb-2">
                    :4000 · MONGODB
                  </div>
                  <div className="font-medium text-[15px] text-[#141414]">Backend Proxy</div>
                  <p className="mt-1.5 text-[13px] text-[#5c5a56]">
                    OAuth + User JWT, persists chats & projects, signs Engine JWT.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#fbfaf7] p-5 border border-[#ebe9e4]">
                  <div className="font-mono text-[11px] text-[#6f6e6a] mb-2">
                    :3001 · HARNESS
                  </div>
                  <div className="font-medium text-[15px] text-[#141414]">Engine</div>
                  <p className="mt-1.5 text-[13px] text-[#5c5a56]">
                    Auto-routes queries and runs Ask, Plan, Sandbox & GitHub agents.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f5f3ee] px-4 py-3 font-mono text-[12px] text-[#3a3936]">
                <span>Frontend ──(User JWT)──▶ Backend ──(Engine JWT)──▶ Engine</span>
                <span className="text-[#15803d]">Sandbox isolated</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#ebe9e4] py-10">
        <div className="mx-auto max-w-6xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[#6f6e6a]">
          <div className="font-medium text-[#141414]">Inspectra°</div>
          <div>AI coding workspace with sandbox isolation & explicit diff approvals.</div>
          <Link href="/auth" className="text-[#141414] hover:underline">
            Sign in →
          </Link>
        </div>
      </footer>
    </main>
  );
}
