import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface ITelegramConfig {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  enabled: boolean;
  ownerChatId: string;
  botUsername?: string;
  tokenPreview: string;
  encryptedBotToken: string;
  iv: string;
  authTag: string;
  activeProjectId?: Types.ObjectId;
  activeChatId?: Types.ObjectId;
  lastError?: string;
  lastActiveAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const telegramConfigSchema = new Schema<ITelegramConfig>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    enabled: { type: Boolean, default: false },
    ownerChatId: { type: String, required: true, trim: true },
    botUsername: { type: String, trim: true },
    tokenPreview: { type: String, required: true },
    encryptedBotToken: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
    activeProjectId: { type: Schema.Types.ObjectId, ref: "Project" },
    activeChatId: { type: Schema.Types.ObjectId, ref: "Chat" },
    lastError: { type: String },
    lastActiveAt: { type: Date },
  },
  { timestamps: true },
);

export const TelegramConfigModel: Model<ITelegramConfig> =
  mongoose.models.TelegramConfig ||
  mongoose.model<ITelegramConfig>("TelegramConfig", telegramConfigSchema);
