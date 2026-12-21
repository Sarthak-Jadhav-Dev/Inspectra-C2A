"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, GitBranch } from "lucide-react";
import { AuthLaserBackground } from "@/components/AuthLaserBackground";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function AuthPage() {
  const router = useRouter();
  const { user, loading, login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/workspace");
    }
  }, [loading, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
      router.push("/workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative min-h-screen bg-[#fbfaf7] text-[#141414] flex flex-col overflow-hidden">
      <AuthLaserBackground />
      <header className="relative z-10 mx-auto w-full max-w-6xl px-6 py-6 flex items-center justify-between">
        <Link
          href="/"
          className="text-[22px] font-semibold tracking-[-0.035em] text-[#121212]"
        >
          Inspectra<sup className="text-[10px] font-medium ml-0.5">°</sup>
        </Link>
        <Link
          href="/"
          className="rounded-full bg-[#fbfaf7] px-4 py-1.5 text-[13px] font-medium text-[#1b1b1b] shadow-[inset_0_0_0_1px_#ebe9e4] hover:bg-[#f1efea] transition-colors"
        >
          Back home
        </Link>
      </header>

      <div className="relative z-10 flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-110">
          <div className="text-center mb-8">
            <h1 className="font-serif text-5xl font-medium tracking-[-0.04em] leading-[1.05] text-[#121212]">
              {mode === "login" ? "Welcome " : "Create "}
              <span className="italic font-normal">
                {mode === "login" ? "back." : "account."}
              </span>
            </h1>
            <p className="mt-3 text-[14.5px] text-[#6f6e6a]">
              Sign in to access your projects, Harness chat, and sandbox approvals.
            </p>
          </div>

          <div className="rounded-3xl bg-white p-7 shadow-[0_0_0_1px_#ebe9e4,0_22px_40px_-28px_rgba(40,35,25,0.22)]">
            {/* Mode switch */}
            <div className="grid grid-cols-2 rounded-full bg-[#f5f3ee] p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`h-9 rounded-full text-[13.5px] font-medium transition-all ${
                  mode === "login"
                    ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-[#6f6e6a] hover:text-[#141414]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`h-9 rounded-full text-[13.5px] font-medium transition-all ${
                  mode === "register"
                    ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-[#6f6e6a] hover:text-[#141414]"
                }`}
              >
                Register
              </button>
            </div>

            {/* OAuth providers */}
            <div className="grid grid-cols-2 gap-3 mb-6">
              <a
                href={api.auth.googleUrl()}
                className="flex items-center justify-center gap-2 h-11 rounded-full bg-[#fdfcfa] text-[13.5px] font-medium text-[#141414] shadow-[inset_0_0_0_1px_#e4e1db] hover:bg-[#f5f3ee] transition-colors"
              >
                <span className="font-semibold text-[#141414]">G</span>
                Google
              </a>
              <a
                href={api.auth.githubUrl()}
                className="flex items-center justify-center gap-2 h-11 rounded-full bg-[#fdfcfa] text-[13.5px] font-medium text-[#141414] shadow-[inset_0_0_0_1px_#e4e1db] hover:bg-[#f5f3ee] transition-colors"
              >
                <GitBranch className="w-4 h-4" />
                GitHub
              </a>
            </div>

            <div className="relative flex items-center gap-3 mb-6">
              <div className="h-px flex-1 bg-[#ebe9e4]" />
              <span className="text-[12px] text-[#8b8a87]">or with email</span>
              <div className="h-px flex-1 bg-[#ebe9e4]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-[13px] font-medium text-[#3a3936] mb-1.5"
                  >
                    Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ada Lovelace"
                    className="w-full h-11 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3.5 text-[14px] text-[#141414] placeholder:text-[#8b8a87] focus:outline-none focus:ring-2 focus:ring-[#141414]/15 focus:border-[#141414]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-[13px] font-medium text-[#3a3936] mb-1.5"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full h-11 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3.5 text-[14px] text-[#141414] placeholder:text-[#8b8a87] focus:outline-none focus:ring-2 focus:ring-[#141414]/15 focus:border-[#141414]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-[13px] font-medium text-[#3a3936] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === "register" ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 rounded-xl border border-[#e4e1db] bg-[#fbfaf7] px-3.5 text-[14px] text-[#141414] placeholder:text-[#8b8a87] focus:outline-none focus:ring-2 focus:ring-[#141414]/15 focus:border-[#141414]"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-[13px] text-[#b91c1c]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-full bg-[#141414] text-white text-[14.5px] font-medium flex items-center justify-center gap-2 hover:bg-[#2a2a2a] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <PulseDots
                    size="sm"
                    tone="light"
                    label={mode === "login" ? "Signing in" : "Creating account"}
                  />
                ) : (
                  <>
                    {mode === "login" ? "Sign in" : "Create account"}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
