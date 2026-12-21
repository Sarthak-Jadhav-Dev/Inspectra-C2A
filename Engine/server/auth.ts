import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export interface EngineAuthPayload {
  sub: string;
  email: string;
  scope: string;
  iss?: string;
  aud?: string;
}

export interface EngineRequest extends Request {
  engineUser?: EngineAuthPayload;
}

const getEngineJwtSecret = (): string =>
  process.env.ENGINE_JWT_SECRET ??
  process.env.JWT_SECRET ??
  "inspectra-dev-engine-jwt-secret-change-in-prod";

export function requireEngineAuth(
  req: EngineRequest,
  res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Engine authentication token required" });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Engine authentication token missing" });
    return;
  }

  try {
    const decoded = jwt.verify(token, getEngineJwtSecret(), {
      issuer: "inspectra-backend",
      audience: "inspectra-engine",
    }) as EngineAuthPayload;

    if (!decoded?.sub || decoded.scope !== "engine") {
      res.status(403).json({ error: "Invalid engine token scope" });
      return;
    }

    req.engineUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired engine token" });
  }
}
