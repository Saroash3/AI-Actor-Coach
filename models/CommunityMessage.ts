import mongoose, { Schema, Document } from "mongoose"

// One message in the global Community Chat. The author's name and role are copied in
// when the message is sent, so the chat can be shown without a join to the users table.
export interface ICommunityMessage extends Document {
  userId: string
  authorName: string
  authorRole: string
  text: string
  seed?: boolean // demo messages created by scripts/seed-community-chat.mjs
  createdAt: Date
}

const communityMessageSchema: Schema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    authorName: { type: String, required: true },
    authorRole: { type: String, default: "student" },
    text: { type: String, required: true, maxlength: 500 },
    seed: { type: Boolean },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { collection: "community_messages", versionKey: false },
)

export default mongoose.models.CommunityMessage ||
  mongoose.model<ICommunityMessage>("CommunityMessage", communityMessageSchema)
