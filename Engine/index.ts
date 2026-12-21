import { createApp } from "./server/app.ts";
import { cleanupAllSandboxes } from "./modes/agents/sandbox/index.ts";
import { runTelegramMode } from "./modes/telegram/index.ts";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

const server = app.listen(port, () => {
  console.log(`Inspectra API server listening on http://localhost:${port}`);
});

if (process.env.ENABLE_TELEGRAM === "true") {
  void runTelegramMode().catch((err) => {
    console.error("Failed to start Telegram mode:", err);
  });
}

function shutdown() {
  cleanupAllSandboxes();
  server.close(() => {
    process.exit(0);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
