import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IProject extends Document {
  userId: Types.ObjectId;
  name: string;
  path: string;
  description?: string;
  repoOwner?: string;
  repoName?: string;
  lastOpenedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    path: { type: String, required: true, trim: true },
    description: { type: String },
    repoOwner: { type: String },
    repoName: { type: String },
    lastOpenedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

projectSchema.index({ userId: 1, path: 1 }, { unique: true });

export const ProjectModel: Model<IProject> =
  mongoose.models.Project || mongoose.model<IProject>("Project", projectSchema);
