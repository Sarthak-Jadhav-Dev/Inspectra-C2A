import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IChat extends Document {
  userId: Types.ObjectId;
  projectId?: Types.ObjectId;
  title: string;
  lastMode?: "ask" | "plan" | "sandbox" | "github" | "agent";
  createdAt: Date;
  updatedAt: Date;
}

const chatSchema = new Schema<IChat>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", index: true },
    title: { type: String, required: true, trim: true, default: "New Chat" },
    lastMode: {
      type: String,
      enum: ["ask", "plan", "sandbox", "github", "agent"],
    },
  },
  { timestamps: true },
);

export const ChatModel: Model<IChat> =
  mongoose.models.Chat || mongoose.model<IChat>("Chat", chatSchema);
