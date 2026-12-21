import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { callEngine } from "../services/engineProxy.ts";

export const engineProxyRouter = Router();
engineProxyRouter.use(requireAuth);

// Generic authenticated proxy to Engine /api/*
// Frontend calls /api/engine/<path>, Backend signs an Engine JWT and forwards to Engine /api/<path>
engineProxyRouter.use(async (req: AuthenticatedRequest, res, next) => {
  try {
    const targetPath = `/api${req.path.startsWith("/") ? req.path : `/${req.path}`}`;
    const query: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === "string") query[k] = v;
    }

    const method = req.method.toUpperCase() as
      | "GET"
      | "POST"
      | "PUT"
      | "PATCH"
      | "DELETE";
    const hasBody = method !== "GET" && method !== "DELETE";

    const engineRes = await callEngine({
      user: { id: req.user!.sub, email: req.user!.email },
      method,
      path: targetPath,
      query,
      body: hasBody ? req.body : undefined,
    });

    res.status(engineRes.status).json(engineRes.data);
  } catch (err) {
    next(err);
  }
});
