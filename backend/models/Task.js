const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
  {
    committee: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", default: null },
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", default: null },
    facilityIssue: { type: mongoose.Schema.Types.ObjectId, ref: "FacilityIssue", default: null },
    taskType: {
      type: String,
      enum: ["committee_task", "facility_resolution"],
      default: "committee_task",
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent", "critical"],
      default: "medium",
    },
    urgency: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    // Multi-assignee support without duplicating task records
    assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // Primary assignee
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    dueDate: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        "pending",
        "assigned",
        "accepted",
        "in_progress",
        "blocked",
        "completed",
        "cancelled",
      ],
      default: "pending",
    },
    blocker: {
      isBlocked: { type: Boolean, default: false },
      reason: { type: String, default: "" },
      reportedAt: { type: Date, default: null },
      reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    },
    progressNotes: [
      {
        note: { type: String, required: true },
        author: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    resolutionNotes: { type: String, default: "" },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    submission: { type: String, default: "" },
    submissionDate: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Task", taskSchema);
