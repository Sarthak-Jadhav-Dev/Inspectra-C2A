import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IUser extends Document {
  email: string;
  name: string;
  avatar?: string;
  passwordHash?: string;
  providers: {
    google?: {
      id: string;
      email?: string;
    };
    github?: {
      id: string;
      username?: string;
      accessToken?: string;
    };
  };
  lastLoginAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    avatar: { type: String },
    passwordHash: { type: String, select: false },
    providers: {
      google: {
        id: { type: String, sparse: true },
        email: { type: String },
      },
      github: {
        id: { type: String, sparse: true },
        username: { type: String },
        accessToken: { type: String, select: false },
      },
    },
    lastLoginAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);
