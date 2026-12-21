import mongoose from "mongoose";
import { env } from "./env.ts";

export async function connectMongo(): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.mongoUri);
  console.log(`Connected to MongoDB: ${env.mongoUri}`);
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}
