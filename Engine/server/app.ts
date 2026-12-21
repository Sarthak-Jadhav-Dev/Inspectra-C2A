import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { z } from "zod";
import { requireEngineAuth } from "./auth.ts";
import {
  applyPendingApproval,
  getPendingApproval,
  listPendingApprovals,
  rejectPendingApproval,
} from "../modes/agents/approval.ts";
import { GithubClient, runGithubAgent } from "../modes/agents/github";
import { runAgentTask } from "../modes/agents/orcharstrator.ts";
import {
  destroyChatSandbox,
  isDockerAvailable,
  listActiveSandboxes,
  resolveDefaultRuntime,
  runSandboxAgent,
} from "../modes/agents/sandbox";
import { runAskQuery } from "../modes/ask/orcharstrator.ts";
import { routeQuery, runHarnessQuery } from "../modes/harness";
import { runPlanCreate, runPlanExecute } from "../modes/plan/orcharstrator.ts";
import { listApiKeys } from "../modes/stats/handler.ts";

const querySchema = z.object({
  query: z.string().min(1),
  codebasePath: z.string().optional(),
  chatId: z.string().optional(),
  runtime: z.enum(["temp", "docker"]).optional(),
  overrideMode: z.enum(["ask", "plan", "sandbox", "github"]).optional(),
  autoApply: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
});

const goalSchema = z.object({
  goal: z.string().min(1),
  codebasePath: z.string().optional(),
  chatId: z.string().optional(),
  runtime: z.enum(["temp", "docker"]).optional(),
  autoApply: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
});

const askSchema = z.object({
  question: z.string().min(1),
  codebasePath: z.string().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
});

const planExecuteSchema = z.object({
  plan: z.object({
    goal: z.string().min(1),
    researchSummary: z.string().optional(),
    steps: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string(),
        hints: z.array(z.string()).optional(),
        complexity: z.enum(["low", "medium", "high"]).optional(),
      }),
    ),
  }),
  selectedStepIds: z.array(z.string()).optional(),
  codebasePath: z.string().optional(),
  chatId: z.string().optional(),
  runtime: z.enum(["temp", "docker"]).optional(),
  autoApply: z.boolean().optional(),
  maxStepsPerPlanStep: z.number().int().positive().max(100).optional(),
});

const githubSchema = z.object({
  goal: z.string().min(1),
  owner: z.string().optional(),
  repo: z.string().optional(),
  cwd: z.string().optional(),
  chatId: z.string().optional(),
  useSandbox: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
});

const approveBodySchema = z
  .object({
    actionIds: z.array(z.string()).optional(),
  })
  .optional();

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "4mb" }));

  // Health (public)
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "inspectra-engine",
      timestamp: new Date().toISOString(),
    });
  });

  // Require valid Engine JWT signed by Backend for all /api/* routes
  app.use("/api", requireEngineAuth);

  // Harness (auto-router + dispatcher)
  app.post(
    "/api/harness/route",
    asyncHandler(async (req, res) => {
      const parsed = z.object({ query: z.string().min(1) }).parse(req.body);
      const decision = await routeQuery(parsed.query);
      res.json(decision);
    }),
  );

  app.post(
    "/api/harness",
    asyncHandler(async (req, res) => {
      const parsed = querySchema.parse(req.body);
      const result = await runHarnessQuery(parsed.query, {
        codebasePath: parsed.codebasePath,
        chatId: parsed.chatId,
        runtime: parsed.runtime,
        overrideMode: parsed.overrideMode,
        autoApply: parsed.autoApply,
        maxSteps: parsed.maxSteps,
      });
      res.json(result);
    }),
  );

  // Ask mode (read-only)
  app.post(
    "/api/ask",
    asyncHandler(async (req, res) => {
      const parsed = askSchema.parse(req.body);
      const result = await runAskQuery(parsed.question, {
        codebasePath: parsed.codebasePath,
        maxSteps: parsed.maxSteps,
      });
      res.json(result);
    }),
  );

  // Plan mode
  app.post(
    "/api/plan",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const plan = await runPlanCreate(parsed.goal, parsed.codebasePath);
      res.json(plan);
    }),
  );

  app.post(
    "/api/plan/execute",
    asyncHandler(async (req, res) => {
      const parsed = planExecuteSchema.parse(req.body);
      const result = await runPlanExecute(parsed.plan, {
        codebasePath: parsed.codebasePath,
        chatId: parsed.chatId,
        runtime: parsed.runtime,
        selectedStepIds: parsed.selectedStepIds,
        autoApply: parsed.autoApply,
        maxStepsPerPlanStep: parsed.maxStepsPerPlanStep,
      });
      res.json(result);
    }),
  );

  // Agent mode (runs inside isolated sandbox)
  app.post(
    "/api/agent",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const result = await runAgentTask(parsed.goal, {
        codebasePath: parsed.codebasePath,
        chatId: parsed.chatId,
        runtime: parsed.runtime,
        autoApply: parsed.autoApply,
        maxSteps: parsed.maxSteps,
      });
      res.json(result);
    }),
  );

  // Direct Sandbox mode
  app.post(
    "/api/sandbox",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const result = await runSandboxAgent({
        goal: parsed.goal,
        sourcePath: parsed.codebasePath,
        chatId: parsed.chatId,
        runtime: parsed.runtime,
        maxSteps: parsed.maxSteps,
      });
      res.json(result);
    }),
  );

  // GitHub mode (with sandbox by default)
  app.post(
    "/api/github",
    asyncHandler(async (req, res) => {
      const parsed = githubSchema.parse(req.body);
      const result = await runGithubAgent({
        goal: parsed.goal,
        owner: parsed.owner,
        repo: parsed.repo,
        cwd: parsed.cwd,
        chatId: parsed.chatId,
        useSandbox: parsed.useSandbox,
        maxSteps: parsed.maxSteps,
      });
      res.json(result);
    }),
  );

  app.get("/api/github/status", (req, res) => {
    const cwd = typeof req.query.cwd === "string" ? req.query.cwd : undefined;
    const client = new GithubClient({ cwd });
    res.json(client.gitStatus());
  });

  app.get("/api/github/diff", (req, res) => {
    const cwd = typeof req.query.cwd === "string" ? req.query.cwd : undefined;
    const staged = req.query.staged === "true";
    const client = new GithubClient({ cwd });
    res.json(client.gitDiff(staged));
  });

  app.get("/api/github/log", (req, res) => {
    const cwd = typeof req.query.cwd === "string" ? req.query.cwd : undefined;
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 10;
    const client = new GithubClient({ cwd });
    res.json(client.gitLog(Number.isFinite(limit) ? limit : 10));
  });

  app.get(
    "/api/github/issues",
    asyncHandler(async (req, res) => {
      const cwd = typeof req.query.cwd === "string" ? req.query.cwd : undefined;
      const owner = typeof req.query.owner === "string" ? req.query.owner : undefined;
      const repo = typeof req.query.repo === "string" ? req.query.repo : undefined;
      const state =
        req.query.state === "closed" || req.query.state === "all"
          ? req.query.state
          : "open";
      const client = new GithubClient({ cwd, owner, repo });
      const issues = await client.listIssues(state);
      res.json({ issues });
    }),
  );

  app.get(
    "/api/github/prs",
    asyncHandler(async (req, res) => {
      const cwd = typeof req.query.cwd === "string" ? req.query.cwd : undefined;
      const owner = typeof req.query.owner === "string" ? req.query.owner : undefined;
      const repo = typeof req.query.repo === "string" ? req.query.repo : undefined;
      const state =
        req.query.state === "closed" || req.query.state === "all"
          ? req.query.state
          : "open";
      const client = new GithubClient({ cwd, owner, repo });
      const pullRequests = await client.listPullRequests(state);
      res.json({ pullRequests });
    }),
  );

  // OpenRouter Stats
  app.get(
    "/api/stats/keys",
    asyncHandler(async (_req, res) => {
      const keys = await listApiKeys();
      res.json({ keys });
    }),
  );

  // Approvals (review & apply/reject sandbox changes over HTTP)
  app.get("/api/approvals", (_req, res) => {
    res.json({ approvals: listPendingApprovals() });
  });

  app.get("/api/approvals/:id", (req, res) => {
    const id = String(req.params.id);
    const approval = getPendingApproval(id);
    if (!approval) {
      res.status(404).json({ error: "Approval not found" });
      return;
    }
    res.json(approval);
  });

  app.post("/api/approvals/:id/approve", (req, res) => {
    const id = String(req.params.id);
    const parsed = approveBodySchema.parse(req.body);
    const result = applyPendingApproval(id, parsed?.actionIds);
    if (!result.found) {
      res.status(404).json({ error: "Approval not found" });
      return;
    }
    res.json(result);
  });

  app.post("/api/approvals/:id/reject", (req, res) => {
    const id = String(req.params.id);
    const result = rejectPendingApproval(id);
    if (!result.found) {
      res.status(404).json({ error: "Approval not found" });
      return;
    }
    res.json({ rejected: true });
  });

  // Active 1-to-1 Chat Sandboxes
  app.get("/api/sandboxes", (_req, res) => {
    res.json({
      defaultRuntime: resolveDefaultRuntime(),
      dockerAvailable: isDockerAvailable(),
      sandboxes: listActiveSandboxes(),
    });
  });

  app.delete("/api/sandboxes/:chatId", (req, res) => {
    const chatId = String(req.params.chatId);
    const destroyed = destroyChatSandbox(chatId);
    res.json({ chatId, destroyed });
  });

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: "Validation failed",
        details: err.issues,
      });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  });

  return app;
}
