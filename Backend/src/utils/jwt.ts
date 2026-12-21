import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.ts";

export interface UserTokenPayload {
  sub: string;
  email: string;
  name: string;
  type: "user";
}

export interface EngineTokenPayload {
  sub: string;
  email: string;
  scope: "engine";
  iss: "inspectra-backend";
  aud: "inspectra-engine";
}

export function signUserToken(user: {
  id: string;
  email: string;
  name: string;
}): string {
  const payload: UserTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    type: "user",
  };
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  });
}

export function verifyUserToken(token: string): UserTokenPayload {
  const decoded = jwt.verify(token, env.jwtSecret) as UserTokenPayload;
  if (!decoded?.sub || decoded.type !== "user") {
    throw new Error("Invalid user token payload");
  }
  return decoded;
}

export function signEngineToken(user: { id: string; email: string }): string {
  const payload: EngineTokenPayload = {
    sub: user.id,
    email: user.email,
    scope: "engine",
    iss: "inspectra-backend",
    aud: "inspectra-engine",
  };
  return jwt.sign(payload, env.engineJwtSecret, {
    expiresIn: env.engineJwtExpiresIn as SignOptions["expiresIn"],
  });
}
