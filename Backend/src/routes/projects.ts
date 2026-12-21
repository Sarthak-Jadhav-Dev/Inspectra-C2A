import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { ProjectModel } from "../models/Project.ts";

const createProjectSchema = z.object({
  name: z.string().min(1).max(160),
  path: z.string().min(1),
  description: z.string().max(1000).optional(),
  repoOwner: z.string().optional(),
  repoName: z.string().optional(),
});

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

// List user's opened projects (most recently opened first)
projectsRouter.get("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const projects = await ProjectModel.find({ userId: req.user!.sub }).sort({
      lastOpenedAt: -1,
    });
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

// Open (upsert) a project for the user
projectsRouter.post("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createProjectSchema.parse(req.body);
    const project = await ProjectModel.findOneAndUpdate(
      { userId: req.user!.sub, path: parsed.path },
      {
        $set: {
          name: parsed.name,
          description: parsed.description,
          repoOwner: parsed.repoOwner,
          repoName: parsed.repoName,
          lastOpenedAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

// Get single project
projectsRouter.get("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await ProjectModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

// Touch lastOpenedAt
projectsRouter.post("/:id/open", async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await ProjectModel.findOneAndUpdate(
      { _id: req.params.id, userId: req.user!.sub },
      { $set: { lastOpenedAt: new Date() } },
      { new: true },
    );
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

// Remove project record
projectsRouter.delete("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await ProjectModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!deleted) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
