import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { TelegramConfigModel } from "../models/TelegramConfig.ts";
import {
  getTelegramBotStatus,
  startTelegramBotForUser,
  stopTelegramBotForUser,
} from "../services/telegramManager.ts";
import { decryptSecret, encryptSecret, maskApiKey } from "../utils/crypto.ts";

const enableSchema = z.object({
  botToken: z.string().min(10).max(200).optional(),
  ownerChatId: z.string().regex(/^-?\d+$/, "Owner Chat ID must be numeric"),
});

export const telegramRouter = Router();
telegramRouter.use(requireAuth);

// Get Telegram mode config & live bot status (never returns plaintext bot token)
telegramRouter.get("/status", async (req: AuthenticatedRequest, res, next) => {
  try {
    const cfg = await TelegramConfigModel.findOne({ userId: req.user!.sub });
    const live = getTelegramBotStatus(req.user!.sub);
    res.json({
      configured: Boolean(cfg),
      enabled: Boolean(cfg?.enabled),
      running: live.running,
      botUsername: live.botUsername ?? cfg?.botUsername ?? null,
      ownerChatId: cfg?.ownerChatId ?? null,
      tokenPreview: cfg?.tokenPreview ?? null,
      activeProjectId: cfg?.activeProjectId ? String(cfg.activeProjectId) : null,
      lastError: cfg?.lastError ?? null,
      lastActiveAt: cfg?.lastActiveAt ?? null,
      startedAt: live.startedAt,
    });
  } catch (err) {
    next(err);
  }
});

// Save BotFather credentials (AES-256-GCM encrypted) and enable live bot
telegramRouter.post("/enable", async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = enableSchema.parse(req.body);
    const existing = await TelegramConfigModel.findOne({
      userId: req.user!.sub,
    }).select("+encryptedBotToken +iv +authTag");

    let tokenToUse = parsed.botToken?.trim();
    if (!tokenToUse) {
      if (!existing) {
        res.status(400).json({ error: "Bot Token from @BotFather is required." });
        return;
      }
      tokenToUse = decryptSecret({
        ciphertext: existing.encryptedBotToken,
        iv: existing.iv,
        authTag: existing.authTag,
      });
    }

    const { botUsername } = await startTelegramBotForUser(
      req.user!.sub,
      tokenToUse,
      parsed.ownerChatId.trim(),
    );

    const enc = encryptSecret(tokenToUse);
    const updated = await TelegramConfigModel.findOneAndUpdate(
      { userId: req.user!.sub },
      {
        $set: {
          enabled: true,
          ownerChatId: parsed.ownerChatId.trim(),
          botUsername,
          tokenPreview: maskApiKey(tokenToUse),
          encryptedBotToken: enc.ciphertext,
          iv: enc.iv,
          authTag: enc.authTag,
          lastError: undefined,
          lastActiveAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.json({
      configured: true,
      enabled: true,
      running: true,
      botUsername,
      ownerChatId: updated.ownerChatId,
      tokenPreview: updated.tokenPreview,
      lastError: null,
    });
  } catch (err) {
    next(err);
  }
});

// Disable & stop live bot (keeps encrypted config saved so user can toggle back on)
telegramRouter.post("/disable", async (req: AuthenticatedRequest, res, next) => {
  try {
    await stopTelegramBotForUser(req.user!.sub);
    await TelegramConfigModel.updateOne(
      { userId: req.user!.sub },
      { $set: { enabled: false } },
    );
    res.json({ enabled: false, running: false });
  } catch (err) {
    next(err);
  }
});

// Stop and delete saved Telegram config
telegramRouter.delete("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    await stopTelegramBotForUser(req.user!.sub);
    await TelegramConfigModel.deleteOne({ userId: req.user!.sub });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
