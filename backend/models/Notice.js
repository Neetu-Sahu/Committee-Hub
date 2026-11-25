const mongoose = require("mongoose");

const noticeSchema = new mongoose.Schema(
  {
    committee: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", default: null },
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", default: null },
    isInstituteWide: { type: Boolean, default: false },
    title: { type: String, required: true, trim: true },
    content: { type: String, default: "" },
    attachmentUrl: { type: String, default: "" },
    attachmentName: { type: String, default: "" },
    attachmentType: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Notice", noticeSchema);
