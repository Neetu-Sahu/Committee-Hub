const mongoose = require("mongoose");

const meetingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    agenda: { type: String, required: true },
    date: { type: Date, required: true },
    time: { type: String, default: "" },
    startTime: { type: String, default: "" },
    endTime: { type: String, default: "" },
    venue: { type: String, default: "Society Meeting Room" },
    locationType: {
      type: String,
      enum: ["in_person", "online", "hybrid"],
      default: "in_person",
    },
    meetingLink: { type: String, default: "" },
    // committee field (synced with targetCommittee for backward compatibility)
    committee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Committee",
      required: true,
    },
    targetCommittee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Committee",
      default: null, // null means institute-wide administrative meeting
    },
    // Meeting Visibility Type:
    // "club" (or legacy "all_members"): Visible & accessible to ALL members of this club
    // "event" (or legacy "coordinators_only"): Visible & accessible strictly to Event Coordinators of this specific event
    meetingType: {
      type: String,
      enum: ["club", "event", "coordinators_only", "all_members"],
      default: "club",
      required: true,
    },
    // If meetingType === "event", references the specific event whose coordinators attend
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["scheduled", "completed", "cancelled"],
      default: "scheduled",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Meeting", meetingSchema);
