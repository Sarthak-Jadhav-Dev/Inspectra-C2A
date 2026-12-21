"use client";

export function DiffView({ patch }: { patch: string }) {
  const lines = patch.split("\n");
  return (
    <pre className="overflow-x-auto rounded-xl bg-[#fbfaf7] border border-[#ebe9e4] p-3 font-mono text-[12px] leading-[1.6]">
      {lines.map((line, i) => {
        let cls = "text-[#3a3936]";
        if (line.startsWith("+") && !line.startsWith("+++")) {
          cls = "bg-[#ecfdf5] text-[#065f46] block -mx-3 px-3";
        } else if (line.startsWith("-") && !line.startsWith("---")) {
          cls = "bg-[#fef2f2] text-[#991b1b] block -mx-3 px-3";
        } else if (line.startsWith("@@")) {
          cls = "text-[#6d28d9] block -mx-3 px-3";
        } else if (
          line.startsWith("---") ||
          line.startsWith("+++") ||
          line.startsWith("===") ||
          line.startsWith("Index:")
        ) {
          cls = "text-[#8b8a87] block";
        }
        return (
          <span key={i} className={cls}>
            {line || " "}
            {"\n"}
          </span>
        );
      })}
    </pre>
  );
}
