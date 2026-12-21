import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IMessage extends Document {
  chatId: Types.ObjectId;
  userId: Types.ObjectId;
  projectId?: Types.ObjectId;
  role: "user" | "assistant";
  content: string;
  mode?: string;
  routeDecision?: Record<string, unknown>;
  sandboxId?: string;
  approvalId?: string;
  changes?: Array<{
    path: string;
    type: string;
    before?: string;
    after?: string;
  }>;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    chatId: { type: Schema.Types.ObjectId, ref: "Chat", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    mode: { type: String },
    routeDecision: { type: Schema.Types.Mixed },
    sandboxId: { type: String },
    approvalId: { type: String },
    changes: { type: [Schema.Types.Mixed], default: undefined },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

export const MessageModel: Model<IMessage> =
  mongoose.models.Message || mongoose.model<IMessage>("Message", messageSchema);
