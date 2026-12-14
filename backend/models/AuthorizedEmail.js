const mongoose = require("mongoose");

const authorizedEmailSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      default: "Student Candidate",
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    year: {
      type: Number,
      default: 1,
    },
    role: {
      type: String,
      enum: ["chairperson", "admin"],
      default: "chairperson",
    },
    committee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Committee",
      required: true,
    },
    authorizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    status: {
      type: String,
      enum: ["pending", "active", "revoked", "claimed"],
      default: "pending",
    },
    activatedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    notes: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

// Indexes
authorizedEmailSchema.index({ email: 1, status: 1 });
authorizedEmailSchema.index({ committee: 1, status: 1 });

// Ensure only ONE active or pending chairperson appointment can exist per committee at any time
authorizedEmailSchema.index(
  { committee: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["active", "pending"] } },
  }
);

// Ensure no duplicate active/pending appointments for the same candidate and committee
authorizedEmailSchema.index(
  { email: 1, committee: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["active", "pending"] } },
  }
);

// Safe helper to clean legacy indexes if needed
authorizedEmailSchema.statics.ensureCleanIndexes = async function () {
  try {
    const coll = this.collection;
    const idxs = await coll.indexes().catch(() => []);
    if (idxs.some((i) => i.name === "email_1")) {
      await coll.dropIndex("email_1");
    }
  } catch (err) {
    // Ignore if index doesn't exist
  }
};

const AuthorizedEmail =
  mongoose.models.AuthorizedEmail || mongoose.model("AuthorizedEmail", authorizedEmailSchema);

module.exports = AuthorizedEmail;
