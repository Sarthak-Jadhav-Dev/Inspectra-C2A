import { Telegraf } from "telegraf";
import { WELCOME } from "./constants.ts";
import { registerHandlers } from "./handlers.ts";

export async function runTelegramMode() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = process.env.TELEGRAM_OWNER_ID;

  if (!botToken || !ownerId) {
    console.error(
      "TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_ID environment variables are required to run in Telegram mode.",
    );
    return;
  }
  const bot = new Telegraf(botToken);
  registerHandlers(bot);
  await bot.telegram.sendMessage(ownerId, WELCOME, { parse_mode: "Markdown" });
  console.log("Telegram Mode is running.");
  bot.launch();
  console.log("Bot launched. Waiting for messages...");
  await new Promise<void>((resolve) => {
    const stop = () => {
      bot.stop("SIGINT");
      resolve();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
