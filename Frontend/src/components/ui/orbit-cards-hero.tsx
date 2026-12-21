"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

const HERO_CENTER_IMAGE =
  "https://cdn.21st.dev/video-assets/user_301d0tM3ttjC11Mt7h14MfjnxiI/b67bebc2-a070-486b-9ef5-9a4a3fbb885c.webp";

// Fixed 1440x981 stage scaled cleanly to container width.
const CSS = `
:where(.oh *){box-sizing:border-box;margin:0;padding:0}
.oh{position:relative;width:100%;height:calc(981px * var(--oh-s,1));overflow:hidden;background:#fbfaf7}
.oh .oh-stage{position:absolute;left:0;top:0;width:1440px;height:981px;transform:scale(var(--oh-s,1));transform-origin:0 0;font-family:var(--font-inter),Inter,system-ui,sans-serif;color:#111;-webkit-font-smoothing:antialiased;line-height:normal;letter-spacing:normal;text-align:left;font-weight:400}
.oh a{color:inherit;text-decoration:none}
.oh .abs{position:absolute}

/* nav */
.oh .logo{left:84px;top:30px;font-size:22px;font-weight:600;letter-spacing:-.035em;line-height:28px;color:#121212}
.oh .logo sup{font-size:10px;font-weight:500;vertical-align:top;position:relative;top:-1px;margin-left:1px;line-height:inherit}
.oh .menu{left:506px;top:26px;width:428px;height:38px;border-radius:19px;background:#fbfaf7;box-shadow:inset 0 0 0 1px #ebe9e4,0 1px 2px rgba(0,0,0,.03);display:flex;align-items:center;padding:0 4px}
.oh .menu a{height:30px;flex:1;padding:0;border-radius:15px;display:grid;place-items:center;font-size:13.2px;font-weight:500;color:#1b1b1b;letter-spacing:-.01em;transition:background .25s}
.oh .menu a:hover{background:#f1efea}
.oh .menu a.on{background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06),0 4px 10px -4px rgba(0,0,0,.08)}
.oh .app{left:1224px;top:26px;width:133px;height:38px;border-radius:19px;background:#151515;color:#fff;display:flex;align-items:center;justify-content:center;gap:7px;font-size:13.5px;font-weight:500;letter-spacing:-.01em;transition:background .2s}
.oh .app:hover{background:#292929}
.oh .app svg,.oh .btn svg{width:12px;height:12px;transition:transform .3s cubic-bezier(.22,1,.36,1)}
.oh .app:hover svg{transform:translate(2px,-2px)}

/* headline */
.oh .h1{left:0;right:0;top:131px;text-align:center;font-family:var(--font-newsreader),Newsreader,Georgia,serif;color:#121212}
.oh .h1 .l1{display:block;font-weight:500;font-size:100px;line-height:88px;font-variation-settings:'opsz' 72;letter-spacing:-.065em;word-spacing:.06em;transform:translateX(-3px) scaleX(.94)}
.oh .h1 .l2{display:block;font-style:italic;font-weight:400;font-size:96px;line-height:92px;font-variation-settings:'opsz' 72;letter-spacing:-.06em;word-spacing:.06em;transform:translateX(2px) scaleX(.985)}
.oh .sub{left:0;right:0;top:330px;text-align:center;font-size:16.5px;line-height:22.5px;color:#6f6e6a;letter-spacing:-.01em}
.oh .btn{top:396px;height:48px;border-radius:24px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:15.5px;font-weight:500;letter-spacing:-.015em;cursor:pointer;transition:background .2s,box-shadow .2s}
.oh .go{left:532px;width:186px;background:#141414;color:#fff;box-shadow:0 10px 24px -12px rgba(0,0,0,.5)}
.oh .go:hover{background:#262626}
.oh .go:hover svg{transform:translateX(3px)}
.oh .watch{left:732px;width:176px;background:#fdfcfa;color:#151515;box-shadow:inset 0 0 0 1px #e6e4de,0 6px 18px -12px rgba(0,0,0,.18)}
.oh .watch:hover{background:#f5f3ee}
.oh .watch i{width:21px;height:21px;border-radius:50%;background:#141414;display:grid;place-items:center}
.oh .watch i svg{width:8px;height:8px;margin-left:1.5px}

/* centre: figure in its orbit of glass mode panels */
.oh .scene{left:0;top:0;width:1440px;height:981px;perspective:1980px;perspective-origin:907px 747px;pointer-events:none}
.oh .world{position:absolute;inset:0;transform-style:preserve-3d}
.oh .man{position:absolute;left:359px;top:462px;width:720px;height:537px;max-width:none;transform:translateZ(0);object-fit:contain}
.oh .ringwrap{position:absolute;left:729px;top:689px;width:0;height:0;transform-style:preserve-3d}
.oh .orb{position:absolute;left:0;top:0;transform-style:preserve-3d;transform:rotateX(15.7deg) rotateZ(-2.8deg)}
.oh .spin,.oh .pnl{position:absolute;left:0;top:0;transform-style:preserve-3d}
.oh .path{position:absolute;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(30,30,30,.14);clip-path:inset(0 0 50% 0)}
.oh .st{position:absolute;overflow:hidden;transition:opacity .5s}
.oh .pn{position:absolute;left:0;top:0;border-radius:14px;overflow:hidden}
.oh .pn.glass{background:linear-gradient(100deg,#efefed,#f9f9f7 42%,#e4e4e0);box-shadow:inset 0 0 0 1px #fff,inset 0 -14px 24px rgba(0,0,0,.04)}
.oh .pn.drk{background:linear-gradient(90deg,#2c2c2c,#8d8d8d 65%,#d9d9d7)}
.oh .pn.soft{background:linear-gradient(125deg,#f3f1ec,#e6e3dc 60%,#eceae4);box-shadow:inset 0 0 0 1px rgba(255,255,255,.75)}
.oh .pn .ct{position:absolute;inset:0;transition:opacity .35s}
.oh .bk .pn .ct{opacity:0}
.oh .bk .pn,.oh .bk .pn.drk,.oh .bk .pn.soft{background:#ebebe9!important;box-shadow:none}
.oh .pn i{position:absolute;left:20px;top:50%;width:27px;height:27px;margin-top:-13.5px;border-radius:8px;display:grid;place-items:center;box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
.oh .pn i svg{width:13px;height:13px}
.oh .pn b{position:absolute;left:58px;font-size:19px;font-weight:500;letter-spacing:-.025em;color:#191919;line-height:20px}
.oh .pn small{position:absolute;left:58px;font-size:10.4px;color:#6f6e6a;letter-spacing:-.005em;white-space:nowrap}
.oh .ic-g{background:linear-gradient(150deg,#e2fc94,#acdf40)}
.oh .ic-p{background:linear-gradient(150deg,#d2c3ff,#9c84f4)}
.oh .ic-o{background:linear-gradient(150deg,#ffc996,#ff964a)}
.oh .ic-b{background:linear-gradient(150deg,#b9d4ff,#5e8ff0)}
.oh .ic-k{background:linear-gradient(150deg,#ffc0d2,#ef6f98)}
.oh .ic-t{background:linear-gradient(150deg,#a8f0de,#38c4a2)}
.oh .lines{left:0;top:0;width:1440px;height:981px;pointer-events:none;overflow:visible}
.oh .lines path{fill:none;stroke:#cfcdc8;stroke-width:1.1}
.oh .lines .pulse{stroke:#8f8d88;stroke-width:1.4;stroke-linecap:round;stroke-dasharray:26 600;animation:oh-pulse 5.5s cubic-bezier(.45,0,.3,1) 2.6s infinite both}
.oh .lines .pulse.r{animation-delay:4.4s}

/* floating cards */
.oh .card{position:absolute;border-radius:24px;background:#fdfdfc;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 0 0 1px rgba(0,0,0,.04),0 22px 40px -22px rgba(40,35,25,.28)}
.oh .cardL{left:108px;top:264px;width:206px;height:197px;transform:rotate(-6deg)}
.oh .cardR{left:1132px;top:366px;width:196px;height:185px;transform:rotate(8deg);border-radius:22px}
.oh .cardL .wave{position:absolute;left:30px;top:31px;width:33px;height:33px;border-radius:50%;background:#f0efec;display:flex;align-items:center;justify-content:center;gap:2.4px}
.oh .wave b{width:2px;border-radius:2px;background:#151515;animation:oh-eq 1.2s ease-in-out infinite}
.oh .wave b:nth-child(1){height:5px;animation-delay:-.2s}.oh .wave b:nth-child(2){height:11px;animation-delay:-.5s}.oh .wave b:nth-child(3){height:16px;animation-delay:-.1s}.oh .wave b:nth-child(4){height:11px;animation-delay:-.7s}.oh .wave b:nth-child(5){height:5px;animation-delay:-.35s}
.oh .card h4{position:absolute;font-size:17px;line-height:20.5px;font-weight:500;letter-spacing:-.025em;color:#151515}
.oh .card p{position:absolute;font-size:13px;line-height:17.5px;color:#73726e;letter-spacing:-.01em}
.oh .cardL h4{left:30px;top:82px}.oh .cardL p{left:30px;top:129px}
.oh .cardR h4{left:27px;top:80px}.oh .cardR p{left:27px;top:128px}
.oh .mode-chips{position:absolute;left:27px;top:27px;display:flex}
.oh .mode-chips i{width:30px;height:30px;border-radius:50%;box-shadow:0 0 0 2px #fdfdfc;margin-right:-8px;display:grid;place-items:center;font-style:normal;font-size:10px;font-weight:700;color:#141414;font-family:var(--font-jetbrains-mono),monospace}
.oh .mode-chips i.plus{background:#fff;font-size:15px;font-weight:400;color:#222;box-shadow:0 4px 12px -4px rgba(0,0,0,.18),0 0 0 2px #fdfdfc}

/* badge */
.oh .badge{left:1265px;top:165px;width:90px;height:90px}
.oh .badge .orb{width:90px;height:90px;animation:oh-spin 22s linear infinite}
.oh .badge text{font-family:var(--font-inter),Inter,sans-serif;font-size:8.4px;font-weight:600;letter-spacing:.2em;fill:#232323}
.oh .badge .star{position:absolute;left:30.5px;top:30.5px;width:29px;height:29px}

/* corners */
.oh .tl-line{left:84px;top:731px;width:29px;height:2px;background:#d9d7d2;border-radius:1px}
.oh .trusted{left:84px;top:747px;font-size:15px;line-height:20px;color:#6f6e6a;letter-spacing:-.01em}
.oh .avs{left:84px;top:803px;display:flex}
.oh .avs i{width:32px;height:32px;border-radius:50%;box-shadow:0 0 0 2.5px #fbfaf7;margin-right:-8px;display:grid;place-items:center;font-style:normal;font-size:10px;font-weight:600;font-family:var(--font-jetbrains-mono),monospace;color:#151515}
.oh .avs i.plus{background:#fff;font-size:18px;font-weight:300;color:#1d1d1d;box-shadow:0 6px 16px -6px rgba(0,0,0,.22),0 0 0 2.5px #fbfaf7}
.oh .br-star{left:1271px;top:771px;width:22px;height:24px}
.oh .br-line{left:1224px;top:814px;width:28px;height:2px;background:#d9d7d2;border-radius:1px}
.oh .calm{left:1270px;top:810px;font-size:16px;line-height:19px;color:#6f6e6a;letter-spacing:-.01em}

/* motion */
@keyframes oh-rise{from{opacity:0;translate:0 18px;filter:blur(12px)}to{opacity:1;translate:0 0;filter:blur(0)}}
@keyframes oh-drop{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:none}}
@keyframes oh-head{from{opacity:0;transform:translateY(70px) scale(.96);filter:blur(14px)}to{opacity:1;transform:none;filter:none}}
@keyframes oh-popL{from{opacity:0;transform:rotate(-16deg) translate(-30px,20px) scale(.86);filter:blur(8px)}to{opacity:1;transform:rotate(-6deg);filter:none}}
@keyframes oh-popR{from{opacity:0;transform:rotate(18deg) translate(30px,20px) scale(.86);filter:blur(8px)}to{opacity:1;transform:rotate(8deg);filter:none}}
@keyframes oh-floatA{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -9px;rotate:-1.2deg}}
@keyframes oh-floatB{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -8px;rotate:1.4deg}}
@keyframes oh-draw{from{stroke-dashoffset:var(--len)}to{stroke-dashoffset:0}}
@keyframes oh-pulse{0%{stroke-dashoffset:26;opacity:0}8%{opacity:1}55%{opacity:1}70%,100%{stroke-dashoffset:-330;opacity:0}}
@keyframes oh-spin{to{transform:rotate(360deg)}}
@keyframes oh-twinkle{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(.78) rotate(45deg)}}
@keyframes oh-eq{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.45)}}
@keyframes oh-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
@keyframes oh-ringin{from{transform:translateY(60px) scale(.72)}to{transform:none}}
@keyframes oh-facein{from{opacity:0}to{opacity:1}}

.oh .in-nav{animation:oh-drop .8s cubic-bezier(.2,.8,.2,1) .1s both}
.oh .h1 .l1{animation:oh-rise 1s cubic-bezier(.2,.8,.2,1) .2s both}
.oh .h1 .l2{animation:oh-rise 1s cubic-bezier(.2,.8,.2,1) .36s both}
.oh .sub{animation:oh-rise .9s cubic-bezier(.2,.8,.2,1) .54s both}
.oh .go{animation:oh-rise .8s cubic-bezier(.2,.8,.2,1) .68s both}
.oh .watch{animation:oh-rise .8s cubic-bezier(.2,.8,.2,1) .76s both}
.oh .man{animation:oh-head 1.4s cubic-bezier(.2,.8,.2,1) .4s both}
.oh .ringwrap{animation:oh-ringin 1.6s cubic-bezier(.2,.8,.2,1) .65s both}
.oh .st,.oh .path{animation:oh-facein 1.1s ease .8s both}
.oh .cardL{animation:oh-popL 1s cubic-bezier(.22,1,.36,1) .95s both}
.oh .cardR{animation:oh-popR 1s cubic-bezier(.22,1,.36,1) 1.1s both}
.oh .cardL .float{animation:oh-floatA 6s ease-in-out 2s infinite}
.oh .cardR .float{animation:oh-floatB 6.8s ease-in-out 2.4s infinite}
.oh .float{position:absolute;inset:0;border-radius:inherit}
.oh .lines .base{stroke-dasharray:var(--len);animation:oh-draw 1.2s cubic-bezier(.5,0,.2,1) 1.3s both}
.oh .badge{animation:oh-pop .8s cubic-bezier(.22,1,.36,1) .9s both}
.oh .badge .star,.oh .br-star{animation:oh-twinkle 4s ease-in-out 2s infinite}
.oh .corner{animation:oh-rise .9s cubic-bezier(.2,.8,.2,1) 1.1s both}
.oh .avs i{animation:oh-pop .55s cubic-bezier(.22,1,.36,1) both}
.oh .avs i:nth-child(1){animation-delay:1.25s}.oh .avs i:nth-child(2){animation-delay:1.33s}.oh .avs i:nth-child(3){animation-delay:1.41s}.oh .avs i:nth-child(4){animation-delay:1.49s}.oh .avs i:nth-child(5){animation-delay:1.57s}

.oh.still *,.oh.still *::before{animation:none!important}
.oh.still .lines .pulse{display:none}
`;

const ICON_PATHS: Record<string, string> = {
  "ic-g":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 1.5L12 4.2v5.6L7 12.5 2 9.8V4.2L7 1.5z"/><path d="M2 4.2l5 2.8 5-2.8M7 7v5.5"/></svg>',
  "ic-p":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.5h9M2.5 7h6M2.5 10.5h7.5"/></svg>',
  "ic-o":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="3.5" cy="3.5" r="1.4"/><circle cx="3.5" cy="10.5" r="1.4"/><circle cx="10.5" cy="5" r="1.4"/><path d="M3.5 4.9v4.2M10.5 6.4c0 2.5-2.5 4.1-5.6 4.1"/></svg>',
  "ic-b":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.2" cy="6.2" r="3.8"/><path d="M9.1 9.1L12 12"/></svg>',
  "ic-k":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.2l3 3 6-6.2"/></svg>',
  "ic-t":
    '<svg viewBox="0 0 14 14" fill="none" stroke="#181818" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 2v10M2.5 6.5h9M4.2 3.8l2.8-1.8 2.8 1.8"/></svg>',
};

type Panel =
  | [number, number, number, number, "card", [string, string, string]]
  | [number, number, number, number, "glass" | "drk" | "soft"];

const PANELS: Panel[] = [
  [-18.1, 34.5, -34.3, 84.2, "card", ["ic-g", "Sandbox", "Isolated edits & tests."]],
  [-4.9, 30, 102, 74.5, "card", ["ic-p", "Plan", "Step-by-step blueprints."]],
  [47.3, 38.9, 43.6, 74.1, "card", ["ic-o", "GitHub", "Branches, PRs & issues."]],
  [-41.5, 29.6, 86.4, 89.7, "soft"],
  [44.3, 29, 157.6, 75.6, "soft"],
  [-103.8, 26, -30, 92, "card", ["ic-b", "Ask", "Read-only answers."]],
  [112.6, 20.8, -22, 90, "drk"],
  [-105.2, 21, 90.9, 73, "soft"],
  [-127.3, 16, 72.5, 78, "glass"],
  [115.5, 27, 120, 70, "card", ["ic-k", "Approvals", "Unified diff review."]],
  [150, 25, -30, 92, "card", ["ic-t", "Harness", "Auto-routed queries."]],
  [178, 26, 70, 84, "soft"],
  [-150, 22, -25, 100, "glass"],
  [-175, 18, 150, 50, "glass"],
];

function renderPanelInner(panel: Panel, widthStr: string, height: number): string {
  const kind = panel[4];
  if (kind === "card") {
    const [iconClass, title, desc] = panel[5];
    const svg = ICON_PATHS[iconClass] ?? "";
    return `<div class="pn glass" style="width:${widthStr}px;height:${height}px"><div class="ct"><i class="${iconClass}">${svg}</i><b style="top:${height / 2 - 21}px">${title}</b><small style="top:${height / 2 + 4}px">${desc}</small></div></div>`;
  }
  return `<div class="pn ${kind}" style="width:${widthStr}px;height:${height}px"></div>`;
}

const Arrow = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={d} />
  </svg>
);

export interface OrbitHeroProps {
  brand?: string;
  titleLine1?: string;
  titleLine2?: string;
  subtitle?: string;
  primaryCta?: string;
  primaryHref?: string;
  secondaryCta?: string;
  secondaryHref?: string;
  appCta?: string;
  appHref?: string;
  ringSeconds?: number;
  className?: string;
}

export function OrbitHero({
  brand = "Inspectra",
  titleLine1 = "Code in safety",
  titleLine2 = "ship with confidence.",
  subtitle = "Inspectra routes every query through Ask, Plan, Sandbox, or GitHub\n— isolating every code change until you approve the diff.",
  primaryCta = "Start building",
  primaryHref = "/auth",
  secondaryCta = "How it works",
  secondaryHref = "#how-it-works",
  appCta = "Open app",
  appHref = "/workspace",
  ringSeconds = 46,
  className,
}: OrbitHeroProps) {
  const root = useRef<HTMLElement>(null);
  const spinRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) el.style.setProperty("--oh-s", String(e.contentRect.width / 1440));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const rootEl = root.current;
    const spin = spinRef.current;
    if (!rootEl || !spin) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || /[?&]still/.test(window.location.search)) {
      rootEl.classList.add("still");
    }

    const R = 339;
    const MAXSTEP = 3.4;
    const SPEED = 360 / ringSeconds;

    spin.innerHTML = "";
    spin.parentNode?.querySelector(".path")?.remove();

    const path = document.createElement("div");
    path.className = "path";
    path.style.cssText = `width:${2 * (R + 3)}px;height:${2 * (R + 3)}px;left:${-(R + 3)}px;top:${-(R + 3)}px;transform:translateY(-52px) rotateX(90deg)`;
    spin.parentNode?.insertBefore(path, spin);

    const panels = PANELS.map((p) => {
      const phi = p[0];
      const arc = p[1];
      const y = p[2];
      const H = p[3];
      const n = Math.ceil(arc / MAXSTEP);
      const d = arc / n;
      const rad = Math.PI / 180;
      const W = R * arc * rad;
      const slice = W / n;
      const chord = 2 * R * Math.sin((d * rad) / 2) + 1.2;

      const el = document.createElement("div");
      el.className = "pnl";
      let html = "";
      for (let i = 0; i < n; i++) {
        const a = phi - arc / 2 + d * (i + 0.5);
        html += `<div class="st" style="width:${chord.toFixed(2)}px;height:${H}px;left:${(-chord / 2).toFixed(2)}px;top:${y - H / 2}px;transform:rotateY(${a.toFixed(3)}deg) translateZ(${(R * Math.cos((d * rad) / 2)).toFixed(2)}px)"><div style="position:absolute;top:0;left:${(-(i * slice) - (chord - slice) / 2).toFixed(2)}px">${renderPanelInner(p, W.toFixed(1), H)}</div></div>`;
      }
      el.innerHTML = html;
      spin.appendChild(el);
      return { el, phi, back: null as boolean | null };
    });

    const place = (a: number) => {
      spin.style.transform = `rotateY(${a.toFixed(2)}deg)`;
      for (const p of panels) {
        const b = Math.cos(((p.phi + a) * Math.PI) / 180) < 0.02;
        if (b !== p.back) {
          p.back = b;
          p.el.classList.toggle("bk", b);
        }
      }
    };

    place(0);
    if (rootEl.classList.contains("still")) {
      return () => path.remove();
    }

    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      place(((now - t0) / 1000) * SPEED);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      path.remove();
    };
  }, [ringSeconds]);

  const sub = subtitle.split("\n");

  return (
    <section ref={root} className={"oh" + (className ? " " + className : "")}>
      <style>{CSS}</style>
      <div className="oh-stage">
        <Link href="/" className="abs logo in-nav">
          {brand}
          <sup>°</sup>
        </Link>

        <nav className="abs menu in-nav" aria-label="Primary navigation">
          <a href="#how-it-works">Harness</a>
          <a href="#how-it-works" className="on">
            Sandbox
          </a>
          <a href="#architecture">GitHub</a>
          <Link href="/workspace">Workspace</Link>
        </nav>

        <Link href={appHref} className="abs app in-nav">
          {appCta} <Arrow d="M3 9L9 3M4 3h5v5" />
        </Link>

        <h1 className="abs h1">
          <span className="l1">{titleLine1}</span>
          <span className="l2">{titleLine2}</span>
        </h1>

        <p className="abs sub">
          {sub.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </p>

        <Link href={primaryHref} className="abs btn go">
          {primaryCta} <Arrow d="M1.5 6h9M7 2.5L10.5 6 7 9.5" />
        </Link>
        <a href={secondaryHref} className="abs btn watch">
          <i>
            <svg viewBox="0 0 8 8" aria-hidden="true">
              <path d="M1 .6v6.8L7 4z" fill="#fff" />
            </svg>
          </i>
          {secondaryCta}
        </a>

        <svg className="abs lines" viewBox="0 0 1440 981" aria-hidden="true">
          <path
            className="base"
            style={{ "--len": "240" } as CSSProperties}
            d="M219 446C219 520 262 598 420 612"
          />
          <path
            className="base"
            style={{ "--len": "230" } as CSSProperties}
            d="M1216 548C1214 604 1176 646 1016 662"
          />
          <path className="pulse" d="M219 446C219 520 262 598 420 612" />
          <path className="pulse r" d="M1216 548C1214 604 1176 646 1016 662" />
        </svg>

        <div className="abs scene" aria-hidden="true">
          <div className="world">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="man" src={HERO_CENTER_IMAGE} alt="" />
            <div className="ringwrap">
              <div className="orb">
                <div className="spin" ref={spinRef} />
              </div>
            </div>
          </div>
        </div>

        <div className="card cardL">
          <div
            className="float card"
            style={{ position: "absolute", inset: 0, boxShadow: "none", background: "transparent" }}
          >
            <span className="wave" aria-hidden="true">
              <b />
              <b />
              <b />
              <b />
              <b />
            </span>
            <h4>
              Auto-route
              <br />
              every query.
            </h4>
            <p>
              Ask, Plan, Sandbox
              <br />
              or GitHub — instantly.
            </p>
          </div>
        </div>

        <div className="card cardR">
          <div
            className="float card"
            style={{ position: "absolute", inset: 0, boxShadow: "none", background: "transparent" }}
          >
            <span className="mode-chips" aria-hidden="true">
              <i className="ic-b">A</i>
              <i className="ic-p">P</i>
              <i className="ic-g">S</i>
              <i className="ic-o">G</i>
              <i className="plus">+</i>
            </span>
            <h4>
              Diffs before
              <br />
              disk writes.
            </h4>
            <p>
              Approve every edit
              <br />
              from one workspace.
            </p>
          </div>
        </div>

        <div className="abs badge" aria-hidden="true">
          <svg className="orb" viewBox="0 0 90 90">
            <defs>
              <path
                id="oh-circ"
                d="M45 45m-36 0a36 36 0 1 1 72 0a36 36 0 1 1 -72 0"
              />
            </defs>
            <text>
              <textPath href="#oh-circ" startOffset="0" textLength="222">
                SANDBOX FIRST • EVERY EDIT —
              </textPath>
            </text>
          </svg>
          <svg className="star" viewBox="-15 -15 30 30">
            <path
              d="M0-15C1-4 3-1.6 13 0C3 1.6 1 4 0 15C-1 4-3 1.6-13 0C-3-1.6-1-4 0-15Z"
              fill="#141414"
            />
          </svg>
        </div>

        <span className="abs tl-line corner" aria-hidden="true" />
        <p className="abs trusted corner">
          Isolated by default.
          <br />
          JWT-verified end to end.
        </p>
        <div className="abs avs" aria-hidden="true">
          <i className="ic-g">SB</i>
          <i className="ic-p">PL</i>
          <i className="ic-b">AS</i>
          <i className="ic-o">GH</i>
          <i className="plus">+</i>
        </div>

        <svg className="abs br-star" viewBox="-11 -12 22 24" aria-hidden="true">
          <path
            d="M0-12C.8-3.2 2.4-1.2 10 0C2.4 1.2.8 3.2 0 12C-.8 3.2-2.4 1.2-10 0C-2.4-1.2-.8-3.2 0-12Z"
            fill="#141414"
          />
        </svg>
        <span className="abs br-line corner" aria-hidden="true" />
        <p className="abs calm corner">
          Less risk.
          <br />
          More clarity.
        </p>
      </div>
    </section>
  );
}

export default OrbitHero;
