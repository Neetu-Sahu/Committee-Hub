const mongoose = require("mongoose");

const eventCoordinatorAssignmentSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    committee: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", required: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active",
    },
    assignedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

// Indexes
eventCoordinatorAssignmentSchema.index({ user: 1, status: 1 });
eventCoordinatorAssignmentSchema.index({ committee: 1, status: 1 });

// Ensure strictly one active coordinator assignment per event and user
eventCoordinatorAssignmentSchema.index(
  { event: 1, user: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" },
  }
);

// Helper to ensure clean indexes
eventCoordinatorAssignmentSchema.statics.ensureCleanIndexes = async function () {
  try {
    const coll = this.collection;
    const idxs = await coll.indexes().catch(() => []);
    if (idxs.some((i) => i.name === "event_1_user_1" && !i.partialFilterExpression)) {
      await coll.dropIndex("event_1_user_1");
    }
  } catch (err) {
    // Ignore if index doesn't exist
  }
};

module.exports =
  mongoose.models.EventCoordinatorAssignment ||
  mongoose.model("EventCoordinatorAssignment", eventCoordinatorAssignmentSchema);
