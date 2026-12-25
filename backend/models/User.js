const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    enrollmentNo: { type: String, trim: true, sparse: true },
    branch: { type: String, trim: true },
    year: { type: Number },
    phone: { type: String, trim: true, default: "" },

    // Account status & security flags
    status: {
      type: String,
      enum: ["active", "pending_verification", "suspended", "deactivated"],
      default: "active",
    },
    isVerified: { type: Boolean, default: true },
    resetPasswordToken: { type: String, default: null },
    resetPasswordExpires: { type: Date, default: null },

    // Email OTP Verification fields
    otpHash: { type: String, default: null },
    otpExpires: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    lastOtpSentAt: { type: Date, default: null },
    totalFailedOtpAttempts: { type: Number, default: 0 },
    verificationLockoutUntil: { type: Date, default: null },
    otpGenerationsInWindow: { type: Number, default: 0 },
    otpGenerationWindowStart: { type: Date, default: null },

    // Global account role: Only "admin" and "student" are official global roles.
    // Legacy roles (chairperson, coordinator, member) are retained for migration backward compatibility.
    role: {
      type: String,
      enum: [
        "admin",
        "student",
        "chairperson",
        "coordinator",
        "member",
        "fresher",
        "committee_head",
        "faculty_advisor",
      ],
      default: "student",
    },

    // Interests/skills captured at onboarding (freshers/students) - drives recommendations & admin new committee formation
    interests: [{ type: String, trim: true, lowercase: true }],
    skills: [{ type: String, trim: true, lowercase: true }],
    onboardingComplete: { type: Boolean, default: false },

    // Primary committee assignment for chairperson, coordinator, member
    assignedCommittee: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", default: null },

    // Committees this user is a member of
    committees: [{ type: mongoose.Schema.Types.ObjectId, ref: "Committee" }],

    // Legacy headOf pointer
    headOf: { type: mongoose.Schema.Types.ObjectId, ref: "Committee", default: null },

    avatarUrl: { type: String, default: "" },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.otpHash;
  delete obj.resetPasswordToken;
  delete obj.totalFailedOtpAttempts;
  delete obj.verificationLockoutUntil;
  delete obj.otpGenerationsInWindow;
  delete obj.otpGenerationWindowStart;
  return obj;
};

module.exports = mongoose.model("User", userSchema);
