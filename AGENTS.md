# AGENTS.md — Inspectra Project Memory

Lightweight index for coding agents working in this repository. Follow links instead of expecting inlined docs.

## Architecture
- `Frontend/` — Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 (`:3000`). Theme: `#fbfaf7`, Newsreader serif display, Inter UI, JetBrains Mono code/diffs.
- `Backend/` — Express 5 + MongoDB (Mongoose 9) + Local/Google/GitHub OAuth + double-JWT proxy (`:4000`).
- `Engine/` — Express 5 + Vercel AI SDK (`ai` v6) + OpenRouter + Auto-routing Harness (`ask`, `plan`, `sandbox`, `github`) + 1-to-1 Chat Sandbox Registry (`:3001`).

## Key Pointers
- Product truth & scope: `PRODUCT.md`
- Setup & API reference: `README.md`
- Harness router & dispatcher: `Engine/modes/harness/`
- Sandbox & Docker image management: `Engine/modes/agents/sandbox/`
- Tool hygiene, patch-edit, context manager, TODOs, policies, verification, transcripts: `Engine/modes/agents/harness-core/`
- Backend models & routes: `Backend/src/models/`, `Backend/src/routes/`
- Frontend workspace UI: `Frontend/src/app/workspace/page.tsx`, `Frontend/src/components/`

## Conventions
- Runtime: **Bun** (`bun install`, `bun run dev`, `bun run build`).
- TypeScript strict mode (`strict: true`, `verbatimModuleSyntax: true`, `noUncheckedIndexedAccess: true` in `Engine/` & `Backend/`). Use `import type` for type-only imports.
- Prefer **targeted edits** (`sandbox_edit_file` / `edit_file`) over full-file overwrites.
- Keep `Frontend/` styling canonical for Tailwind v4 (e.g., `rounded-3xl`, `h-0.5`, `max-w-50`, `w-68`).
- Use `PulseDots` (`Frontend/src/components/ui/pulse-dots-loader.tsx`) for all loading states — never `Loader2` or `animate-spin`.

## Do's & Don'ts
- **Do** run code edits and tests inside the isolated sandbox; never mutate the host repo directly without approval.
- **Do** keep `dryRun: true` defaults on external/destructive git and GitHub tools unless explicitly confirmed.
- **Do** verify changes (`tsc --noEmit`, `bun run build`, or targeted tests) before declaring work done.
- **Don't** read, copy, or commit `.env*` secrets or edit files inside `node_modules/`.
- **Don't** bypass double-JWT verification between `Backend/` (`ENGINE_JWT_SECRET`) and `Engine/`.
