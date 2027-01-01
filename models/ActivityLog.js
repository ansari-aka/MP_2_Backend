import mongoose from "mongoose";

const activityLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: [
      "lead.created",
      "lead.status_changed",
      "lead.updated",
      "lead.reassigned",
      "lead.deleted",
      "lead.bulk_updated",
      "lead.imported",
      "comment.created",
      "comment.deleted",
      "agent.created",
      "agent.deleted",
      "user.registered",
      "user.role_updated",
      "user.deleted",
    ],
  },
  entityType: {
    type: String,
    required: true,
    enum: ["lead", "comment", "agent", "user"],
  },
  entityId: {
    type: String,
    default: "",
  },
  entityName: {
    type: String,
    default: "",
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  actorName: {
    type: String,
    required: true,
  },
  actorRole: {
    type: String,
    required: true,
  },
  summary: {
    type: String,
    required: true,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

activityLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

export default mongoose.models.ActivityLog ||
  mongoose.model("ActivityLog", activityLogSchema);
