const mongoose = require("mongoose");

const clubMembershipSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    committee: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", required: true },
    role: {
      type: String,
      enum: ["member", "core_member", "chairperson"],
      default: "member",
    },
    isCoreMember: { type: Boolean, default: false },
    isChairperson: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["pending", "active", "rejected", "withdrawn", "removed"],
      default: "active",
    },
    joinedAt: { type: Date, default: Date.now },
    appointedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

clubMembershipSchema.index({ user: 1, committee: 1 }, { unique: true });

module.exports = mongoose.model("ClubMembership", clubMembershipSchema);

