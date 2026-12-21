import { connectMongo, disconnectMongo } from "./config/db.ts";
import { env } from "./config/env.ts";
import { createApp } from "./app.ts";

async function start() {
  await connectMongo();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Inspectra Backend listening on http://localhost:${env.port}`);
    console.log(`Proxying Engine requests to ${env.engineUrl}`);
  });

  const shutdown = async () => {
    server.close();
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
