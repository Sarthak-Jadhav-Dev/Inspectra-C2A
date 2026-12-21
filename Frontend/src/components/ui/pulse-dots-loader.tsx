"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const CSS = `
/* Leapfrog: the back dot hops over the other two while they shuffle along
   underneath it. One 1.5s cycle is three moves; each dot runs the same loop a
   third of a cycle apart, so there is always exactly one dot in the air. The
   x and y halves live on separate elements, so the hop is a real arc rather
   than a diagonal. */
.loader-hop-x { animation: loader-hop-x 1.5s infinite; }
.loader-hop-y { animation: loader-hop-y 1.5s infinite; }
@keyframes loader-hop-x {
  0% { translate: 0 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  20%, 33.3% { translate: 14px 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  53.3%, 66.7% { translate: 28px 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  86.7%, 100% { translate: 0 0; }
}
@keyframes loader-hop-y {
  0%, 66.7% { translate: 0 0; animation-timing-function: cubic-bezier(0.23, 1, 0.32, 1); }
  76.7% { translate: 0 -9px; animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45); }
  86.7%, 100% { translate: 0 0; }
}

.loader-hop-x-sm { animation: loader-hop-x-sm 1.5s infinite; }
.loader-hop-y-sm { animation: loader-hop-y-sm 1.5s infinite; }
@keyframes loader-hop-x-sm {
  0% { translate: 0 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  20%, 33.3% { translate: 8px 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  53.3%, 66.7% { translate: 16px 0; animation-timing-function: cubic-bezier(0.77, 0, 0.175, 1); }
  86.7%, 100% { translate: 0 0; }
}
@keyframes loader-hop-y-sm {
  0%, 66.7% { translate: 0 0; animation-timing-function: cubic-bezier(0.23, 1, 0.32, 1); }
  76.7% { translate: 0 -5px; animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45); }
  86.7%, 100% { translate: 0 0; }
}

@keyframes loader-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}
@media (prefers-reduced-motion: reduce) {
  .loader-hop-y, .loader-hop-y-sm { animation: none; }
  .loader-hop-x, .loader-hop-x-sm { animation: loader-pulse 1.6s ease-in-out infinite; }
}
`;

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const FINISH_MS = 260;

function settleFrom(elements: (HTMLElement | null)[], to: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const running: Animation[] = [];
  for (const el of elements) {
    if (!el) continue;
    const from = getComputedStyle(el).translate;
    el.style.animation = "none";
    running.push(
      el.animate([{ translate: from }, { translate: to }], {
        duration: reduce ? 0 : FINISH_MS,
        easing: EASE_OUT,
        fill: "forwards",
      }),
    );
  }
  return () => {
    for (const a of running) a.cancel();
    for (const el of elements) if (el) el.style.animation = "";
  };
}

export interface PulseDotsProps {
  label?: string;
  doneLabel?: string;
  done?: boolean;
  size?: "sm" | "md";
  tone?: "dark" | "light" | "current";
  className?: string;
}

/** Three dots playing leapfrog; finishing pulls them into one full stop. */
export function PulseDots({
  label = "Loading",
  doneLabel = "Loaded",
  done = false,
  size = "md",
  tone = "dark",
  className,
}: PulseDotsProps) {
  const xs = useRef<(HTMLSpanElement | null)[]>([]);
  const ys = useRef<(HTMLSpanElement | null)[]>([]);
  const pitch = size === "sm" ? 8 : 14;
  const dotColor =
    tone === "light"
      ? "bg-white"
      : tone === "current"
        ? "bg-current"
        : "bg-[#141414]";

  useLayoutEffect(() => {
    if (!done) return;
    const undoX = settleFrom(xs.current, `${pitch}px 0`);
    const undoY = settleFrom(ys.current, "0 0");
    return () => {
      undoX();
      undoY();
    };
  }, [done, pitch]);

  return (
    <div
      role="status"
      aria-label={done ? doneLabel : label}
      className={cn(
        "relative inline-block shrink-0",
        size === "sm" ? "h-1.5 w-[22px]" : "h-2.5 w-[38px]",
        className,
      )}
    >
      <style href="pulse-dots-loader" precedence="default">
        {CSS}
      </style>
      <span className="sr-only">{done ? doneLabel : label}</span>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          ref={(el) => {
            xs.current[i] = el;
          }}
          style={{ animationDelay: `${-0.5 * i}s`, translate: `${pitch * i}px 0` }}
          className={cn(
            size === "sm" ? "loader-hop-x-sm" : "loader-hop-x",
            "absolute top-0 left-0",
          )}
        >
          <span
            ref={(el) => {
              ys.current[i] = el;
            }}
            style={{ animationDelay: `${-0.5 * i}s` }}
            className={cn(
              size === "sm" ? "loader-hop-y-sm size-1.5" : "loader-hop-y size-2.5",
              "block rounded-full",
              dotColor,
            )}
          />
        </span>
      ))}
    </div>
  );
}

export default PulseDots;
