export const env = {
  port: Number(process.env.PORT ?? 4000),
  frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:3000",
  backendUrl: process.env.BACKEND_URL ?? "http://localhost:4000",
  mongoUri: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/inspectra",
  jwtSecret: process.env.JWT_SECRET ?? "inspectra-dev-jwt-secret-change-in-prod",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  engineJwtSecret:
    process.env.ENGINE_JWT_SECRET ??
    process.env.JWT_SECRET ??
    "inspectra-dev-engine-jwt-secret-change-in-prod",
  engineJwtExpiresIn: process.env.ENGINE_JWT_EXPIRES_IN ?? "5m",
  byokEncryptionKey:
    process.env.BYOK_ENCRYPTION_KEY ??
    process.env.JWT_SECRET ??
    "inspectra-dev-byok-encryption-key-change-in-prod",
  engineUrl: (process.env.ENGINE_URL ?? "http://localhost:3001").replace(/\/+$/, ""),
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ??
      "http://localhost:4000/api/auth/google/callback",
  },
  github: {
    clientId: process.env.GITHUB_CLIENT_ID ?? "",
    clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    redirectUri:
      process.env.GITHUB_REDIRECT_URI ??
      "http://localhost:4000/api/auth/github/callback",
  },
  cookieName: "inspectra_token",
};
