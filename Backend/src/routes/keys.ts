import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { UserKeyModel, type IUserKey } from "../models/UserKey.ts";
import { encryptSecret, maskApiKey } from "../utils/crypto.ts";

const createKeySchema = z.object({
  label: z.string().min(1).max(120),
  provider: z.enum(["openrouter", "openai", "anthropic", "google", "custom"]),
  model: z.string().min(1).max(200),
  apiKey: z.string().min(1).max(500),
  baseUrl: z.string().url().optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

const updateKeySchema = z.object({
  label: z.string().min(1).max(120).optional(),
  model: z.string().min(1).max(200).optional(),
  apiKey: z.string().min(1).max(500).optional(),
  baseUrl: z.string().url().optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

function serializeKey(doc: IUserKey) {
  return {
    id: String(doc._id),
    label: doc.label,
    provider: doc.provider,
    model: doc.model,
    baseUrl: doc.baseUrl ?? null,
    keyPreview: doc.keyPreview,
    isDefault: doc.isDefault,
    storage: "cloud" as const,
    lastUsedAt: doc.lastUsedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const keysRouter = Router();
keysRouter.use(requireAuth);

// List saved encrypted BYOK profiles (never returns plaintext API keys)
keysRouter.get("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const keys = await UserKeyModel.find({ userId: req.user!.sub }).sort({
      isDefault: -1,
      updatedAt: -1,
    });
    res.json({ keys: keys.map(serializeKey) });
  } catch (err) {
    next(err);
  }
});

// Save a new AES-256-GCM encrypted API key in MongoDB
keysRouter.post("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createKeySchema.parse(req.body);
    const enc = encryptSecret(parsed.apiKey.trim());

    if (parsed.isDefault) {
      await UserKeyModel.updateMany(
        { userId: req.user!.sub },
        { $set: { isDefault: false } },
      );
    }

    const doc = await UserKeyModel.create({
      userId: req.user!.sub,
      label: parsed.label.trim(),
      provider: parsed.provider,
      model: parsed.model.trim(),
      baseUrl: parsed.baseUrl ? parsed.baseUrl.trim() : undefined,
      encryptedKey: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
      keyPreview: maskApiKey(parsed.apiKey),
      isDefault: Boolean(parsed.isDefault),
    });

    res.status(201).json({ key: serializeKey(doc) });
  } catch (err) {
    next(err);
  }
});

// Update profile (optionally rotating encrypted API key)
keysRouter.patch("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = updateKeySchema.parse(req.body);
    const doc = await UserKeyModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!doc) {
      res.status(404).json({ error: "API key profile not found" });
      return;
    }

    if (parsed.isDefault) {
      await UserKeyModel.updateMany(
        { userId: req.user!.sub },
        { $set: { isDefault: false } },
      );
      doc.isDefault = true;
    } else if (parsed.isDefault === false) {
      doc.isDefault = false;
    }

    if (parsed.label !== undefined) doc.label = parsed.label.trim();
    if (parsed.model !== undefined) doc.set("model", parsed.model.trim());
    if (parsed.baseUrl !== undefined) {
      doc.baseUrl = parsed.baseUrl ? parsed.baseUrl.trim() : undefined;
    }
    if (parsed.apiKey) {
      const enc = encryptSecret(parsed.apiKey.trim());
      doc.encryptedKey = enc.ciphertext;
      doc.iv = enc.iv;
      doc.authTag = enc.authTag;
      doc.keyPreview = maskApiKey(parsed.apiKey);
    }

    await doc.save();
    res.json({ key: serializeKey(doc) });
  } catch (err) {
    next(err);
  }
});

// Set as default active key
keysRouter.post("/:id/select", async (req: AuthenticatedRequest, res, next) => {
  try {
    const doc = await UserKeyModel.findOne({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!doc) {
      res.status(404).json({ error: "API key profile not found" });
      return;
    }
    await UserKeyModel.updateMany(
      { userId: req.user!.sub },
      { $set: { isDefault: false } },
    );
    doc.isDefault = true;
    await doc.save();
    res.json({ key: serializeKey(doc) });
  } catch (err) {
    next(err);
  }
});

// Delete saved encrypted key
keysRouter.delete("/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await UserKeyModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.user!.sub,
    });
    if (!deleted) {
      res.status(404).json({ error: "API key profile not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
