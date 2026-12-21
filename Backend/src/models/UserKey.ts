import mongoose, { Schema, type Model, type Types } from "mongoose";

export type ByokProvider =
  | "openrouter"
  | "openai"
  | "anthropic"
  | "google"
  | "custom";

export interface IUserKey {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  label: string;
  provider: ByokProvider;
  model: string;
  baseUrl?: string;
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyPreview: string;
  isDefault: boolean;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userKeySchema = new Schema<IUserKey>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    provider: {
      type: String,
      enum: ["openrouter", "openai", "anthropic", "google", "custom"],
      required: true,
    },
    model: { type: String, required: true, trim: true, maxlength: 200 },
    baseUrl: { type: String, trim: true },
    encryptedKey: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
    keyPreview: { type: String, required: true },
    isDefault: { type: Boolean, default: false },
    lastUsedAt: { type: Date },
  },
  { timestamps: true },
);

export const UserKeyModel: Model<IUserKey> =
  mongoose.models.UserKey || mongoose.model<IUserKey>("UserKey", userKeySchema);
