const mongoose = require("mongoose");

const facilityIssueSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    facility: {
      type: String,
      default: "Computer Labs",
    },
    labName: { type: String, default: "", trim: true },
    location: { type: String, required: true, trim: true },
    equipmentOrItems: { type: String, default: "", trim: true },
    description: { type: String, required: true },
    urgency: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    committee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Committee",
      default: null,
    },
    status: {
      type: String,
      enum: ["open", "in_progress", "resolved"],
      default: "open",
    },
    assignedTask: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Task",
      default: null,
    },
    resolutionNotes: { type: String, default: "" },
    resolvedAt: { type: Date, default: null },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    acknowledgedByReporter: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("FacilityIssue", facilityIssueSchema);
