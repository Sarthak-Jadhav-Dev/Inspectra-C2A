import { PulseDots } from "@/components/ui/pulse-dots-loader";

export default function Loading() {
  return (
    <main className="min-h-screen bg-[#fbfaf7] flex items-center justify-center">
      <PulseDots label="Loading Inspectra" />
    </main>
  );
}
