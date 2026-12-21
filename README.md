<div align="center">

<!-- Animated Capsule Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:141414,100:2c2b28&height=180&section=header&text=Inspectra&fontSize=64&fontColor=fbfaf7&animation=fadeIn&fontAlignY=40&desc=Code%20in%20safety.%20Ship%20with%20confidence.&descAlignY=66&descSize=18" width="100%" alt="Inspectra Banner" />

<br/>

<!-- Animated Typing SVG -->
<a href="#-architecture">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=22&duration=2600&pause=900&color=141414&center=true&vCenter=true&width=720&lines=Auto-routed+by+the+Harness%3A+Ask+%7C+Plan+%7C+Sandbox+%7C+GitHub;Every+code+edit+runs+in+an+isolated+Sandbox+first;Double-JWT+verified%3A+Frontend+%E2%86%92+Backend+%E2%86%92+Engine;Diffs+reviewed+before+a+single+byte+hits+disk" alt="Inspectra Features" />
</a>

<br/><br/>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js_16-141414?style=for-the-badge&logo=nextdotjs&logoColor=fbfaf7"/>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white"/>
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white"/>
  <img alt="Bun" src="https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white"/>
  <img alt="Express" src="https://img.shields.io/badge/Express_5-222222?style=for-the-badge&logo=express&logoColor=white"/>
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white"/>
  <img alt="OpenRouter" src="https://img.shields.io/badge/OpenRouter-6C47FF?style=for-the-badge&logo=openai&logoColor=white"/>
</p>

<p align="center">
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-harness-modes">Harness Modes</a> ·
  <a href="#-api-reference">API Reference</a> ·
  <a href="#-project-structure">Structure</a>
</p>

</div>

---

## ✨ What is Inspectra?

**Inspectra** is a full-stack AI coding workspace designed around one rule: **nothing touches your real repository until you review and approve the diff.**

Every query you send passes through an **auto-routing Harness** that decides whether you need read-only exploration (`ASK`), a structured step-by-step blueprint (`PLAN`), direct isolated execution (`SANDBOX`), or git/GitHub workflows (`GITHUB`). All authentication, project tracking, and chat persistence live in a **MongoDB-backed Backend** that proxies requests to the **Engine** using short-lived service JWTs.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["Developer Browser"] --> F["Frontend (Next.js 16)<br/>:3000"]
    F -- "Authorization: Bearer User JWT<br/>+ httpOnly Cookie" --> B["Backend (Express + MongoDB)<br/>:4000"]
    B -- "Persist Users, Projects,<br/>Chats & Messages" --> M[("MongoDB")]
    B -- "Short-lived Engine JWT<br/>(iss: inspectra-backend<br/>aud: inspectra-engine)" --> E["Engine (Express + Harness)<br/>:3001"]
    E --> H{"Query Router<br/>(Harness)"}
    H --> ASK["ASK<br/>Read-only Tools"]
    H --> PLAN["PLAN<br/>1–15 Step Blueprint"]
    H --> SBX["SANDBOX<br/>Isolated Temp Copy"]
    H --> GH["GITHUB<br/>Git CLI + REST API<br/>(+ Sandbox)"]
    SBX -. "Unified Diffs<br/>(Pending Approval)" .-> F
```

---

## 🧭 Harness Modes

Every query sent to `POST /api/chats/:id/messages` or `POST /api/harness` is classified automatically (with an optional explicit override):

| Mode | Purpose | Mutates Real Disk? | Key Tools |
|------|---------|-------------------|-----------|
| **`ASK`** | Read-only questions, architecture walkthroughs, search | ❌ Never | `read_file`, `list_files`, `search_files`, `analyze_codebase`, `list_skills`, `read_skill`, `web_search` |
| **`PLAN`** | Multi-step refactors & migrations drafted before execution | ❌ Blueprint only | `generatePlan()` (1–15 steps with complexity) → execute selected steps inside Sandbox |
| **`SANDBOX`** | Direct bug fixes, edits, builds, and test runs | ✅ Only after approval | `sandbox_exec`, `sandbox_read_file`, `sandbox_write_file`, `sandbox_delete_file`, `sandbox_diff`, `sandbox_reset` |
| **`GITHUB`** | Branches, commits, diffs, issues, and pull requests | ✅ Edits stay sandboxed | `git_status`, `git_diff`, `git_log`, `git_create_branch`, `git_commit`, `git_push`, `github_list_issues`, `github_create_issue`, `github_list_prs`, `github_create_pr`, `github_comment_issue` |

---

## 🔐 Double-JWT Security Model

1. **Frontend → Backend (`User JWT`)**
   - Users sign in via **Email/Password**, **Google OAuth 2.0**, or **GitHub OAuth 2.0**.
   - Backend issues a signed JWT (sent in both `Authorization: Bearer <token>` and an `httpOnly` cookie).
2. **Backend → Engine (`Engine JWT`)**
   - Every proxied request to `/api/engine/*` or `/api/chats/:id/messages` mints a **short-lived service JWT** (`ENGINE_JWT_SECRET`, `scope: "engine"`, `iss: "inspectra-backend"`, `aud: "inspectra-engine"`).
   - Engine enforces `requireEngineAuth` on every `/api/*` route (`GET /health` remains public).

---

## 🚀 Quick Start

### Prerequisites
- **[Bun](https://bun.sh)** `>= 1.3`
- **[MongoDB](https://www.mongodb.com/)** running locally or via Atlas
- **[OpenRouter API Key](https://openrouter.ai/keys)**
- *(Optional)* Google & GitHub OAuth app credentials
- *(Optional)* `GITHUB_TOKEN` for authenticated GitHub API actions
- *(Optional)* `FIRECRAWL_API_KEY` for web search in `ASK` / `PLAN` modes

---

### 1. Start the **Engine** (`:3001`)

```bash
cd Engine
bun install
```

Configure `Engine/.env`:

```env
PORT=3001

# OpenRouter
api_Key=your_openrouter_api_key
default_mode=openrouter/auto
management_key=your_openrouter_management_key   # optional, for /api/stats/keys

# Must match Backend's ENGINE_JWT_SECRET
ENGINE_JWT_SECRET=your-shared-engine-secret

# Optional integrations
GITHUB_TOKEN=your_github_pat
FIRECRAWL_API_KEY=your_firecrawl_key
ENABLE_TELEGRAM=false
TELEGRAM_BOT_TOKEN=
TELEGRAM_OWNER_ID=
```

Run the Engine:

```bash
bun run dev
```

---

### 2. Start the **Backend** (`:4000`)

```bash
cd Backend
bun install
cp .env.example .env
```

Update `Backend/.env`:

```env
PORT=4000
FRONTEND_URL=http://localhost:3000
BACKEND_URL=http://localhost:4000

MONGODB_URI=mongodb://127.0.0.1:27017/inspectra

JWT_SECRET=your-long-random-user-jwt-secret
JWT_EXPIRES_IN=7d
ENGINE_JWT_SECRET=your-shared-engine-secret     # must match Engine/.env
ENGINE_JWT_EXPIRES_IN=5m

ENGINE_URL=http://localhost:3001

# OAuth (optional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback

GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_REDIRECT_URI=http://localhost:4000/api/auth/github/callback
```

Run the Backend:

```bash
bun run dev
```

---

### 3. Start the **Frontend** (`:3000`)

```bash
cd Frontend
bun install
cp .env.local.example .env.local
```

Verify `Frontend/.env.local`:

```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
```

Run the Frontend:

```bash
bun run dev
```

Open **[http://localhost:3000](http://localhost:3000)** 🎉

---

## 🎮 How to Use Inspectra

1. **Sign In** — Go to `/auth` and sign in with Email/Password, Google, or GitHub.
2. **Open a Project** — In `/workspace`, click the **`+`** icon beside **Projects** and enter your project name, local directory path (e.g. `D:/my-repo`), and optional GitHub `owner` / `repo`.
3. **Ask, Plan, or Build** — Type any prompt in the Harness composer:
   - Leave mode on **Auto-route** to let the Harness classify it, or pick `Ask`, `Plan`, `Sandbox`, or `GitHub` explicitly.
   - View the route decision badge, confidence score, and reasoning right above every response.
4. **Execute Plans Safely** — When the Harness drafts a multi-step **Plan**, click **Execute in Sandbox** to run it in isolation.
5. **Review Diffs & Approve** — Open the **Approvals** tab to inspect color-coded unified diffs for every changed file. Click **Approve & apply** to write to your real repo, or **Reject** to discard cleanly.
6. **Inspect Git & Usage** — Use the **GitHub** tab for `git status`, `git diff`, recent commits, issues, and PRs, and the **Stats** tab for OpenRouter API key usage.

---

## 📡 API Reference

### Backend (`:4000`)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/health` | Public | Backend health check |
| `POST` | `/api/auth/register` | Public | Create local account & issue User JWT |
| `POST` | `/api/auth/login` | Public | Login & issue User JWT |
| `GET` | `/api/auth/google` · `/callback` | Public | Google OAuth 2.0 flow |
| `GET` | `/api/auth/github` · `/callback` | Public | GitHub OAuth 2.0 flow |
| `GET` | `/api/auth/me` | User JWT | Get current authenticated user |
| `POST` | `/api/auth/logout` | Public | Clear auth cookie |
| `GET/POST` | `/api/projects` | User JWT | List or open (upsert) projects |
| `GET/DELETE` | `/api/projects/:id` | User JWT | Get or remove a project |
| `POST` | `/api/projects/:id/open` | User JWT | Update `lastOpenedAt` |
| `GET/POST` | `/api/chats` | User JWT | List or create conversations |
| `GET/DELETE` | `/api/chats/:id` | User JWT | Get chat with messages or delete |
| `POST` | `/api/chats/:id/messages` | User JWT | Store query → proxy to Engine `/api/harness` → store response |
| `ALL` | `/api/engine/*` | User JWT | Generic proxy to `Engine /api/*` (signs Engine JWT) |

### Engine (`:3001`, called via Backend Proxy)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Public health check |
| `POST` | `/api/harness/route` | Classify a query without executing |
| `POST` | `/api/harness` | Auto-route and execute query |
| `POST` | `/api/ask` | Read-only codebase/web answer |
| `POST` | `/api/plan` | Generate structured plan (1–15 steps) |
| `POST` | `/api/plan/execute` | Execute selected plan steps in a sandbox |
| `POST` | `/api/agent` | Run agent task in an isolated sandbox |
| `POST` | `/api/sandbox` | Run direct sandbox coding task |
| `POST` | `/api/github` | Run GitHub/git agent (sandboxed by default) |
| `GET` | `/api/github/{status,diff,log,issues,prs}` | Inspect git & GitHub metadata |
| `GET` | `/api/stats/keys` | List OpenRouter API keys & usage |
| `GET` | `/api/approvals` · `/:id` | List or inspect pending sandbox diffs |
| `POST` | `/api/approvals/:id/{approve,reject}` | Apply approved changes or discard |

---

## 📁 Project Structure

```text
Inspectra/
├── PRODUCT.md                         # Product truth & scope
│
├── Frontend/                          # Next.js 16 (App Router) + Tailwind v4 (:3000)
│   └── src/
│       ├── app/
│       │   ├── page.tsx               # Landing page with Orbit Cards Hero
│       │   ├── loading.tsx            # Global PulseDots route loader
│       │   ├── auth/                  # Login/Register + OAuth callback
│       │   └── workspace/             # Projects, Harness Chat, Approvals, GitHub, Stats
│       ├── components/
│       │   ├── ui/
│       │   │   ├── orbit-cards-hero.tsx
│       │   │   └── pulse-dots-loader.tsx
│       │   ├── DiffView.tsx
│       │   └── SmoothScroll.tsx       # Lenis smooth scrolling provider
│       └── lib/                       # api.ts, auth.tsx, types.ts, utils.ts
│
├── Backend/                           # Express 5 + MongoDB + OAuth + JWT Proxy (:4000)
│   └── src/
│       ├── config/                    # env.ts, db.ts
│       ├── models/                    # User, Project, Chat, Message
│       ├── middleware/                # auth.ts (User JWT verification)
│       ├── routes/                    # auth, projects, chats, engineProxy
│       ├── services/                  # engineProxy.ts (Engine JWT signer)
│       ├── utils/                     # jwt.ts
│       ├── app.ts
│       └── index.ts
│
└── Engine/                            # Express 5 + Harness + Sandbox + Agents (:3001)
    ├── ai/                            # OpenRouter model config
    ├── server/                        # app.ts, auth.ts (Engine JWT verification)
    ├── modes/
    │   ├── harness/                   # Auto-router & dispatcher
    │   ├── ask/                       # Read-only Q&A mode
    │   ├── plan/                      # Plan generator & sandboxed executor
    │   ├── stats/                     # OpenRouter key usage
    │   ├── telegram/                  # Optional Telegram bot interface
    │   └── agents/
    │       ├── sandbox/               # Isolated SandboxManager + tools
    │       ├── github/                # GithubClient + git/GitHub tools
    │       ├── approval.ts            # In-memory HTTP approval & diff store
    │       ├── tool-executor.ts       # Safe staged file I/O
    │       └── orcharstrator.ts       # Sandboxed agent runner
    └── index.ts
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | Next.js 16 (Turbopack), React 19, TypeScript, Tailwind CSS v4, Lenis, Lucide Icons, Newsreader + Inter + JetBrains Mono |
| **Backend** | Bun, Express 5, MongoDB (Mongoose 9), JWT (`jsonwebtoken`), `bcryptjs`, Zod, Google & GitHub OAuth 2.0 |
| **Engine** | Bun, Express 5, Vercel AI SDK (`ai` v6), OpenRouter, Zod, `diff`, Telegraf (optional) |

---

<div align="center">

<br/>

**Built with care for safe, auditable AI engineering.**

<!-- Animated Footer Wave -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:141414,100:2c2b28&height=110&section=footer" width="100%" alt="Inspectra Footer" />

</div>
