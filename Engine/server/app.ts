import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { z } from "zod";
import { requireEngineAuth } from "./auth.ts";
import { collectEngineMetrics } from "./metrics.ts";
import { PROVIDER_CATALOG, runWithModelConfig } from "../ai";
import {
  applyPendingApproval,
  getPendingApproval,
  listPendingApprovals,
  rejectPendingApproval,
} from "../modes/agents/approval.ts";
import { GithubClient, runGithubAgent } from "../modes/agents/github";
import { getTodoState, readTranscript } from "../modes/agents/harness-core";
import { runAgentTask } from "../modes/agents/orcharstrator.ts";
import {
  RECOMMENDED_IMAGES,
  acquireSandbox,
  cleanupAllSandboxes,
  destroyChatSandbox,
  getDockerStatus,
  getSandboxRuntimeSettings,
  isDockerAvailable,
  listActiveSandboxes,
  listDockerImages,
  listInspectraContainers,
  pruneInspectraContainers,
  pullDockerImage,
  removeDockerContainer,
  removeDockerImage,
  resetChatSandbox,
  runSandboxAgent,
  startDockerContainer,
  stopDockerContainer,
  updateSandboxRuntimeSettings,
} from "../modes/agents/sandbox";
import { runAskQuery } from "../modes/ask/orcharstrator.ts";
import { routeQuery, runHarnessQuery } from "../modes/harness";
import { runPlanCreate, runPlanExecute } from "../modes/plan/orcharstrator.ts";
import { listApiKeys } from "../modes/stats/handler.ts";

const byokSchema = z
  .object({
    provider: z.enum(["openrouter", "openai", "anthropic", "google", "custom"]),
    model: z.string().min(1),
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  })
  .optional();

const querySchema = z.object({
  query: z.string().min(1),
  codebasePath: z.string().optional(),
  chatId: z.string().optional(),
  runtime: z.enum(["temp", "docker"]).optional(),
  overrideMode: z.enum(["ask", "plan", "sandbox", "github"]).optional(),
  autoApply: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
  byok: byokSchema,
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
        mode: z.string().optional(),
      }),
    )
    .optional(),
});

const goalSchema = z.object({
  goal: z.string().min(1),
  codebasePath: z.string().optional(),
  chatId: z.string().optional(),
  runtime: z.enum(["temp", "docker"]).optional(),
  autoApply: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
  byok: byokSchema,
});

const askSchema = z.object({
  question: z.string().min(1),
  codebasePath: z.string().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
  byok: byokSchema,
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
  byok: byokSchema,
});

const githubSchema = z.object({
  goal: z.string().min(1),
  owner: z.string().optional(),
  repo: z.string().optional(),
  cwd: z.string().optional(),
  chatId: z.string().optional(),
  useSandbox: z.boolean().optional(),
  maxSteps: z.number().int().positive().max(100).optional(),
  byok: byokSchema,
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

  // BYOK Provider catalog
  app.get("/api/models/providers", (_req, res) => {
    res.json({ providers: PROVIDER_CATALOG });
  });

  // Harness (auto-router + dispatcher)
  app.post(
    "/api/harness/route",
    asyncHandler(async (req, res) => {
      const parsed = z
        .object({ query: z.string().min(1), byok: byokSchema })
        .parse(req.body);
      const decision = await runWithModelConfig(parsed.byok, () =>
        routeQuery(parsed.query),
      );
      res.json(decision);
    }),
  );

  app.post(
    "/api/harness",
    asyncHandler(async (req, res) => {
      const parsed = querySchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runHarnessQuery(parsed.query, {
          codebasePath: parsed.codebasePath,
          chatId: parsed.chatId,
          runtime: parsed.runtime,
          overrideMode: parsed.overrideMode,
          autoApply: parsed.autoApply,
          maxSteps: parsed.maxSteps,
          history: parsed.history,
        }),
      );
      res.json(result);
    }),
  );

  // Real-time SSE streaming harness endpoint
  app.post("/api/harness/stream", async (req, res) => {
    let parsed: z.infer<typeof querySchema>;
    try {
      parsed = querySchema.parse(req.body);
    } catch (err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runWithModelConfig(parsed.byok, () =>
        runHarnessQuery(parsed.query, {
          codebasePath: parsed.codebasePath,
          chatId: parsed.chatId,
          runtime: parsed.runtime,
          overrideMode: parsed.overrideMode,
          autoApply: parsed.autoApply,
          maxSteps: parsed.maxSteps,
          history: parsed.history,
          onEvent: (evt) => sendEvent(evt.type, evt.payload),
        }),
      );
      sendEvent("done", result);
    } catch (err) {
      sendEvent("error", {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      res.end();
    }
  });

  // Persistent TODOs & Session Transcripts
  app.get("/api/todos/:chatId", (req, res) => {
    const chatId = String(req.params.chatId);
    res.json(getTodoState(chatId));
  });

  app.get("/api/transcripts/:chatId", (req, res) => {
    const chatId = String(req.params.chatId);
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 200;
    res.json({
      chatId,
      events: readTranscript(chatId, Number.isFinite(limit) ? limit : 200),
    });
  });

  // Ask mode (read-only)
  app.post(
    "/api/ask",
    asyncHandler(async (req, res) => {
      const parsed = askSchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runAskQuery(parsed.question, {
          codebasePath: parsed.codebasePath,
          maxSteps: parsed.maxSteps,
        }),
      );
      res.json(result);
    }),
  );

  // Plan mode
  app.post(
    "/api/plan",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const plan = await runWithModelConfig(parsed.byok, () =>
        runPlanCreate(parsed.goal, parsed.codebasePath),
      );
      res.json(plan);
    }),
  );

  app.post(
    "/api/plan/execute",
    asyncHandler(async (req, res) => {
      const parsed = planExecuteSchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runPlanExecute(parsed.plan, {
          codebasePath: parsed.codebasePath,
          chatId: parsed.chatId,
          runtime: parsed.runtime,
          selectedStepIds: parsed.selectedStepIds,
          autoApply: parsed.autoApply,
          maxStepsPerPlanStep: parsed.maxStepsPerPlanStep,
        }),
      );
      res.json(result);
    }),
  );

  // Agent mode (runs inside isolated sandbox)
  app.post(
    "/api/agent",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runAgentTask(parsed.goal, {
          codebasePath: parsed.codebasePath,
          chatId: parsed.chatId,
          runtime: parsed.runtime,
          autoApply: parsed.autoApply,
          maxSteps: parsed.maxSteps,
        }),
      );
      res.json(result);
    }),
  );

  // Direct Sandbox mode
  app.post(
    "/api/sandbox",
    asyncHandler(async (req, res) => {
      const parsed = goalSchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runSandboxAgent({
          goal: parsed.goal,
          sourcePath: parsed.codebasePath,
          chatId: parsed.chatId,
          runtime: parsed.runtime,
          maxSteps: parsed.maxSteps,
        }),
      );
      res.json(result);
    }),
  );

  // GitHub mode (with sandbox by default)
  app.post(
    "/api/github",
    asyncHandler(async (req, res) => {
      const parsed = githubSchema.parse(req.body);
      const result = await runWithModelConfig(parsed.byok, () =>
        runGithubAgent({
          goal: parsed.goal,
          owner: parsed.owner,
          repo: parsed.repo,
          cwd: parsed.cwd,
          chatId: parsed.chatId,
          useSandbox: parsed.useSandbox,
          maxSteps: parsed.maxSteps,
        }),
      );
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

  // Live Engine & Sandbox Resource Metrics (RAM, CPU, cgroup, docker stats)
  app.get("/api/metrics", (_req, res) => {
    res.json(collectEngineMetrics());
  });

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

  // Sandbox & Container Image Management
  app.get("/api/sandboxes", (_req, res) => {
    const docker = getDockerStatus();
    const settings = getSandboxRuntimeSettings();
    res.json({
      settings,
      docker,
      defaultRuntime: settings.defaultRuntime,
      dockerAvailable: docker.available,
      sandboxes: listActiveSandboxes(),
      containers: docker.available ? listInspectraContainers() : [],
    });
  });

  app.patch("/api/sandboxes/config", (req, res) => {
    const schema = z.object({
      defaultRuntime: z.enum(["temp", "docker"]).optional(),
      defaultImage: z.string().min(1).max(128).optional(),
      dockerNetwork: z.string().min(1).max(64).optional(),
      dockerMemory: z.string().min(1).max(32).optional(),
      dockerCpus: z.string().min(1).max(16).optional(),
      idleTtlMs: z.number().int().min(60_000).max(24 * 60 * 60 * 1000).optional(),
    });
    const parsed = schema.parse(req.body);
    const settings = updateSandboxRuntimeSettings(parsed);
    res.json({ settings });
  });

  app.post("/api/sandboxes", (req, res) => {
    const schema = z.object({
      chatId: z.string().min(1),
      sourcePath: z.string().optional(),
      runtime: z.enum(["temp", "docker"]).optional(),
      dockerImage: z.string().min(1).max(128).optional(),
    });
    const parsed = schema.parse(req.body);
    const acquired = acquireSandbox({
      chatId: parsed.chatId,
      sourcePath: parsed.sourcePath,
      runtime: parsed.runtime,
      dockerImage: parsed.dockerImage,
    });
    res.status(acquired.reused ? 200 : 201).json({
      reused: acquired.reused,
      sandbox: acquired.sandbox.getInfo(),
    });
  });

  app.post("/api/sandboxes/cleanup", (_req, res) => {
    const removed = cleanupAllSandboxes();
    res.json({ removed });
  });

  app.get("/api/sandboxes/images", (_req, res) => {
    const docker = getDockerStatus();
    res.json({
      docker,
      recommended: RECOMMENDED_IMAGES,
      images: docker.available ? listDockerImages() : [],
    });
  });

  app.post("/api/sandboxes/images/pull", (req, res) => {
    const parsed = z.object({ image: z.string().min(1).max(128) }).parse(req.body);
    const result = pullDockerImage(parsed.image);
    res.json(result);
  });

  app.delete("/api/sandboxes/images", (req, res) => {
    const image =
      typeof req.body?.image === "string"
        ? req.body.image
        : typeof req.query.image === "string"
          ? req.query.image
          : "";
    const force = req.body?.force === true || req.query.force === "true";
    const parsed = z.object({ image: z.string().min(1).max(128) }).parse({ image });
    const result = removeDockerImage(parsed.image, force);
    res.json(result);
  });

  app.post("/api/sandboxes/containers/prune", (_req, res) => {
    res.json(pruneInspectraContainers());
  });

  app.post("/api/sandboxes/containers/:name/start", (req, res) => {
    res.json(startDockerContainer(String(req.params.name)));
  });

  app.post("/api/sandboxes/containers/:name/stop", (req, res) => {
    res.json(stopDockerContainer(String(req.params.name)));
  });

  app.delete("/api/sandboxes/containers/:name", (req, res) => {
    const force = req.query.force !== "false";
    res.json(removeDockerContainer(String(req.params.name), force));
  });

  app.post("/api/sandboxes/:chatId/reset", (req, res) => {
    const chatId = String(req.params.chatId);
    const sandbox = resetChatSandbox(chatId);
    if (!sandbox) {
      res.status(404).json({ error: "Active sandbox not found for chatId" });
      return;
    }
    res.json({ sandbox });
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
