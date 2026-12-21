import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "./config/env.ts";
import { authRouter } from "./routes/auth.ts";
import { chatsRouter } from "./routes/chats.ts";
import { engineProxyRouter } from "./routes/engineProxy.ts";
import { keysRouter } from "./routes/keys.ts";
import { projectsRouter } from "./routes/projects.ts";
import { telegramRouter } from "./routes/telegram.ts";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "4mb" }));

  // Public health check
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "inspectra-backend",
      timestamp: new Date().toISOString(),
    });
  });

  // Auth routes (local + Google OAuth + GitHub OAuth)
  app.use("/api/auth", authRouter);

  // Authenticated domain routes
  app.use("/api/projects", projectsRouter);
  app.use("/api/chats", chatsRouter);
  app.use("/api/keys", keysRouter);
  app.use("/api/telegram", telegramRouter);

  // Authenticated JWT proxy to Engine module
  app.use("/api/engine", engineProxyRouter);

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
