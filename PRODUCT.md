# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) + TypeScript + Tailwind CSS, built in `Frontend/` and connecting to `Backend/` (Express + MongoDB API on `:4000`, which proxies authenticated requests via JWT to `Engine/` on `:3001`).

## Users

Individual developers managing and editing local and GitHub repositories who want AI coding assistance with safety guarantees before changes touch their real working tree.

## Product Purpose

Inspectra gives developers a single web workspace to authenticate, open and track projects, send natural-language queries through an auto-routing Harness (`ask`, `plan`, `sandbox`, `github`), review isolated sandbox diffs, and explicitly approve or reject file mutations before they are applied to disk.

## Positioning

Every coding mutation runs inside an isolated Sandbox by default, and every query is first classified by the Harness into read-only exploration (`ask`), structured step-by-step planning (`plan`), direct isolated execution (`sandbox`), or Git/GitHub workflow (`github`). Nothing modifies the real workspace without explicit approval.

## Operating Context

Developers sit at a desktop workstation switching between codebases, git branches/PRs, and chat conversations. Sessions persist in MongoDB via `Backend/`, including user identity (local, Google OAuth, GitHub OAuth), opened projects (`name`, `path`, `repoOwner`, `repoName`, `lastOpenedAt`), chat threads, queries, assistant responses, route decisions, sandbox IDs, and pending approval diffs.

## Capabilities and Constraints

- Authentication: Email/password register & login, Google OAuth callback, GitHub OAuth callback, JWT session stored via Bearer token and/or `httpOnly` cookie (`GET /api/auth/me`, `POST /api/auth/logout`).
- Projects: List opened projects, register/open a project by local path + optional GitHub repo metadata, switch active project, delete project record (`/api/projects`).
- Harness Chat: Create/select/delete conversations per project, send queries (`POST /api/chats/:id/messages`) with optional mode override (`ask | plan | sandbox | github`), inspect the Harness route decision (`mode`, `confidence`, `reasoning`, `suggestedTools`), structured plans, and saved chat history.
- Approval & Diff Viewer: List pending sandbox approvals (`GET /api/engine/approvals`), inspect unified diffs per file and queued shell commands, approve all or selected actions (`POST /api/engine/approvals/:id/approve`), or reject (`POST /api/engine/approvals/:id/reject`).
- GitHub & Stats: View git status/diff/log, open issues/PRs (`GET /api/engine/github/*`), and OpenRouter API key usage (`GET /api/engine/stats/keys`).
- Constraints: `Backend/` expects `credentials: "include"` and/or `Authorization: Bearer <token>` and allows CORS from `FRONTEND_URL` (default `http://localhost:5173` — update to match Next.js dev port `http://localhost:3000` when configuring).

## Brand Commitments

Product name: **Inspectra**.

## Evidence on Hand

- Live Backend API specification in `Backend/src/app.ts` and route handlers (`auth.ts`, `projects.ts`, `chats.ts`, `engineProxy.ts`).
- Live Engine API specification in `Engine/server/app.ts` (`harness`, `ask`, `plan`, `agent`, `sandbox`, `github`, `approvals`, `stats`).
- No existing frontend code, logo assets, or `DESIGN.md` exist yet in `Frontend/`.

## Product Principles

1. **Safety before mutation** — Sandbox isolation and diff review are first-class workflows, never hidden inside buried menus.
2. **Transparent routing** — Always show why the Harness chose `ask`, `plan`, `sandbox`, or `github`, and let the developer override it.
3. **Fast keyboard-driven operation** — Switching projects, threads, and reviewing diffs should feel crisp and predictable for daily developer use.
4. **Honest state** — Distinguish clearly between sandbox-staged changes, pending approvals, applied changes, and unauthenticated/offline backend states.
