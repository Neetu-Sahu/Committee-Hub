const mongoose = require("mongoose");

const suggestionSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["new_committee", "club_activity", "campus_life", "other"],
      default: "new_committee",
    },
    description: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "reviewed", "implemented"],
      default: "pending",
    },
    adminNotes: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Suggestion", suggestionSchema);
