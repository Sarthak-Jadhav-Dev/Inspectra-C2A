import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Router, type Response } from "express";
import { z } from "zod";
import { env } from "../config/env.ts";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.ts";
import { UserModel } from "../models/User.ts";
import { signUserToken } from "../utils/jwt.ts";

const registerSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(200),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setAuthCookie(res: Response, token: string): void {
  res.cookie(env.cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function serializeUser(user: {
  id?: string;
  _id?: unknown;
  email: string;
  name: string;
  avatar?: string;
  providers?: {
    google?: { id?: string; email?: string };
    github?: { id?: string; username?: string };
  };
  lastLoginAt?: Date;
}) {
  return {
    id: String(user.id ?? user._id ?? ""),
    email: user.email,
    name: user.name,
    avatar: user.avatar ?? null,
    providers: {
      google: Boolean(user.providers?.google?.id),
      github: Boolean(user.providers?.github?.id),
      githubUsername: user.providers?.github?.username ?? null,
    },
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

export const authRouter = Router();

// Local Register
authRouter.post("/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const email = parsed.email.toLowerCase();
    const existing = await UserModel.findOne({ email });
    if (existing) {
      res.status(409).json({ error: "Email already registered" });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    const user = await UserModel.create({
      name: parsed.name,
      email,
      passwordHash,
      lastLoginAt: new Date(),
    });

    const token = signUserToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });
    setAuthCookie(res, token);
    res.status(201).json({ token, user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

// Local Login
authRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();
    const user = await UserModel.findOne({ email }).select("+passwordHash");
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signUserToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });
    setAuthCookie(res, token);
    res.json({ token, user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

// Google OAuth - Start
authRouter.get("/google", (_req, res) => {
  if (!env.google.clientId) {
    res.status(503).json({ error: "Google OAuth is not configured" });
    return;
  }
  const state = crypto.randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: env.google.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

// Google OAuth - Callback
authRouter.get("/google/callback", async (req, res, next) => {
  try {
    const code = typeof req.query.code === "string" ? req.query.code : null;
    if (!code) {
      res.status(400).json({ error: "Missing OAuth authorization code" });
      return;
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.google.clientId,
        client_secret: env.google.clientSecret,
        redirect_uri: env.google.redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      res.status(502).json({ error: "Google token exchange failed", details: errText });
      return;
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.status(502).json({ error: "No access token received from Google" });
      return;
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      res.status(502).json({ error: "Failed to fetch Google user profile" });
      return;
    }

    const profile = (await profileRes.json()) as {
      id: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const email = profile.email.toLowerCase();
    let user = await UserModel.findOne({
      $or: [{ "providers.google.id": profile.id }, { email }],
    });

    if (!user) {
      user = await UserModel.create({
        email,
        name: profile.name || email.split("@")[0] || "User",
        avatar: profile.picture,
        providers: {
          google: { id: profile.id, email },
        },
        lastLoginAt: new Date(),
      });
    } else {
      user.providers = {
        ...user.providers,
        google: { id: profile.id, email },
      };
      if (!user.avatar && profile.picture) user.avatar = profile.picture;
      user.lastLoginAt = new Date();
      await user.save();
    }

    const token = signUserToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });
    setAuthCookie(res, token);

    if (req.query.format === "json") {
      res.json({ token, user: serializeUser(user) });
      return;
    }
    res.redirect(`${env.frontendUrl}/auth/callback?token=${encodeURIComponent(token)}`);
  } catch (err) {
    next(err);
  }
});

// GitHub OAuth - Start
authRouter.get("/github", (_req, res) => {
  if (!env.github.clientId) {
    res.status(503).json({ error: "GitHub OAuth is not configured" });
    return;
  }
  const state = crypto.randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    client_id: env.github.clientId,
    redirect_uri: env.github.redirectUri,
    scope: "read:user user:email repo",
    state,
  });
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// GitHub OAuth - Callback
authRouter.get("/github/callback", async (req, res, next) => {
  try {
    const code = typeof req.query.code === "string" ? req.query.code : null;
    if (!code) {
      res.status(400).json({ error: "Missing OAuth authorization code" });
      return;
    }

    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: env.github.clientId,
        client_secret: env.github.clientSecret,
        code,
        redirect_uri: env.github.redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      res.status(502).json({ error: "GitHub token exchange failed" });
      return;
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.status(502).json({ error: "No access token received from GitHub" });
      return;
    }

    const ghHeaders = {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Inspectra-Backend",
    };

    const userRes = await fetch("https://api.github.com/user", {
      headers: ghHeaders,
    });
    if (!userRes.ok) {
      res.status(502).json({ error: "Failed to fetch GitHub user profile" });
      return;
    }

    const ghUser = (await userRes.json()) as {
      id: number;
      login: string;
      name?: string | null;
      email?: string | null;
      avatar_url?: string;
    };

    let email = ghUser.email?.toLowerCase();
    if (!email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: ghHeaders,
      });
      if (emailsRes.ok) {
        const emails = (await emailsRes.json()) as Array<{
          email: string;
          primary: boolean;
          verified: boolean;
        }>;
        const primary =
          emails.find((e) => e.primary && e.verified) ?? emails[0];
        email = primary?.email?.toLowerCase();
      }
    }

    if (!email) {
      email = `${ghUser.login}@users.noreply.github.com`;
    }

    const ghId = String(ghUser.id);
    let user = await UserModel.findOne({
      $or: [{ "providers.github.id": ghId }, { email }],
    });

    if (!user) {
      user = await UserModel.create({
        email,
        name: ghUser.name || ghUser.login,
        avatar: ghUser.avatar_url,
        providers: {
          github: {
            id: ghId,
            username: ghUser.login,
            accessToken: tokenData.access_token,
          },
        },
        lastLoginAt: new Date(),
      });
    } else {
      user.providers = {
        ...user.providers,
        github: {
          id: ghId,
          username: ghUser.login,
          accessToken: tokenData.access_token,
        },
      };
      if (!user.avatar && ghUser.avatar_url) user.avatar = ghUser.avatar_url;
      user.lastLoginAt = new Date();
      await user.save();
    }

    const token = signUserToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });
    setAuthCookie(res, token);

    if (req.query.format === "json") {
      res.json({ token, user: serializeUser(user) });
      return;
    }
    res.redirect(`${env.frontendUrl}/auth/callback?token=${encodeURIComponent(token)}`);
  } catch (err) {
    next(err);
  }
});

// Current authenticated user
authRouter.get("/me", requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await UserModel.findById(req.user!.sub);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json({ user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

// Logout
authRouter.post("/logout", (_req, res) => {
  res.clearCookie(env.cookieName);
  res.json({ ok: true });
});
