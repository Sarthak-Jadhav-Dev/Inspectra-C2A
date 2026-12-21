import Link from "next/link";
import { OrbitHero } from "@/components/ui/orbit-cards-hero";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { ArchitectureSection } from "@/components/ArchitectureSection";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#fbfaf7] text-[#141414]">
      <OrbitHero />

      <HowItWorksSection />

      <ArchitectureSection />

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
