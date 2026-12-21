import { connectMongo, disconnectMongo } from "./config/db.ts";
import { env } from "./config/env.ts";
import { createApp } from "./app.ts";
import {
  restoreEnabledTelegramBots,
  stopAllTelegramBots,
} from "./services/telegramManager.ts";

async function start() {
  await connectMongo();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Inspectra Backend listening on http://localhost:${env.port}`);
    console.log(`Proxying Engine requests to ${env.engineUrl}`);
  });

  // Restore any enabled Telegram bots saved in MongoDB
  void restoreEnabledTelegramBots().catch((err) => {
    console.error("Failed to restore Telegram bots:", err);
  });

  const shutdown = async () => {
    server.close();
    await stopAllTelegramBots();
    await disconnectMongo();
    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start Backend:", err);
  process.exit(1);
});
