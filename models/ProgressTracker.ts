import mongoose, { Schema, Document } from "mongoose"

export interface IProgressTracker extends Document {
  studentId: string
  totalSessions: number
  averageScore: number
  bestScore: number
  emotionAccuracy: number
  lastSessionAt?: Date
}

const progressTrackerSchema: Schema = new Schema(
  {
    studentId: { type: String, required: true, unique: true, index: true },
    totalSessions: { type: Number, default: 0 },
    averageScore: { type: Number, default: 0 },
    bestScore: { type: Number, default: 0 },
    emotionAccuracy: { type: Number, default: 0 },
    lastSessionAt: { type: Date },
  },
  { timestamps: true }
)

export default mongoose.models.ProgressTracker ||
  mongoose.model<IProgressTracker>("ProgressTracker", progressTrackerSchema)
