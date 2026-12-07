import mongoose, { Schema, Document } from "mongoose"

export interface IPerformanceSession extends Document {
  studentId: string
  scriptId?: string
  sceneId: string
  scriptTitle: string
  sceneTitle: string
  videoPath?: string
  audioPath?: string
  status: string
  duration: number
  overallScore: number
  emotionScore: number | null
  voiceScore: number | null
  accuracyScore: number | null
  faceScore: number | null
  lineCount: number
  dominantEmotion: string
  emotions: Record<string, number>
  paceWpm: number | null
  pitchRangeSt: number | null
  loudnessVarDb: number | null
  pauseShare: number | null
  lines: unknown[]
  recommendations: unknown[]
  strongestLine: unknown | null
  weakestLine: unknown | null
  createdAt: Date
  updatedAt: Date
}

const performanceSessionSchema: Schema = new Schema(
  {
    studentId: { type: String, required: true, index: true },
    scriptId: { type: String },
    sceneId: { type: String, required: true },
    scriptTitle: { type: String, required: true },
    sceneTitle: { type: String, required: true },
    videoPath: { type: String },
    audioPath: { type: String },
    status: { type: String, required: true, default: "completed" },
    duration: { type: Number, default: 0 },
    overallScore: { type: Number, default: 0 },
    emotionScore: { type: Number, default: null },
    voiceScore: { type: Number, default: null },
    accuracyScore: { type: Number, default: null },
    faceScore: { type: Number, default: null },
    lineCount: { type: Number, default: 0 },
    dominantEmotion: { type: String, default: "neutral" },
    emotions: { type: Schema.Types.Mixed, default: {} },
    paceWpm: { type: Number, default: null },
    pitchRangeSt: { type: Number, default: null },
    loudnessVarDb: { type: Number, default: null },
    pauseShare: { type: Number, default: null },
    lines: { type: [Schema.Types.Mixed], default: [] },
    recommendations: { type: [Schema.Types.Mixed], default: [] },
    strongestLine: { type: Schema.Types.Mixed, default: null },
    weakestLine: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
)

export default mongoose.models.PerformanceSession ||
  mongoose.model<IPerformanceSession>("PerformanceSession", performanceSessionSchema)
