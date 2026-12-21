"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthLaserBackground } from "@/components/AuthLaserBackground";
import { PulseDots } from "@/components/ui/pulse-dots-loader";
import { useAuth } from "@/lib/auth";

function CallbackInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { completeOAuth } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = params.get("token");
    if (!token) {
      setError("No authentication token found in callback URL.");
      return;
    }
    completeOAuth(token)
      .then(() => router.replace("/workspace"))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to complete sign-in."),
      );
  }, [params, completeOAuth, router]);

  return (
    <main className="relative min-h-screen bg-[#fbfaf7] text-[#141414] flex items-center justify-center px-6 overflow-hidden">
      <AuthLaserBackground />
      <div className="relative z-10 rounded-3xl bg-white p-8 shadow-[0_0_0_1px_#ebe9e4] text-center max-w-sm w-full">
        {error ? (
          <>
            <h1 className="font-serif text-3xl font-medium tracking-[-0.03em] mb-3">
              Sign-in failed
            </h1>
            <p className="text-[14px] text-[#b91c1c] mb-5">{error}</p>
            <Link
              href="/auth"
              className="inline-flex h-10 items-center justify-center rounded-full bg-[#141414] px-5 text-[13.5px] font-medium text-white"
            >
              Return to sign in
            </Link>
          </>
        ) : (
          <div className="flex flex-col items-center gap-4 py-2">
            <PulseDots label="Completing sign-in" />
            <p className="text-[14.5px] text-[#5c5a56]">
              Completing sign-in…
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#fbfaf7] flex items-center justify-center">
          <PulseDots label="Completing sign-in" />
        </main>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
