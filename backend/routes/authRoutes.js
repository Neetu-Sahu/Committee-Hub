const express = require("express");
const crypto = require("crypto");
const User = require("../models/User");
const Committee = require("../models/Committee");
const ClubMembership = require("../models/ClubMembership");
const AuthorizedEmail = require("../models/AuthorizedEmail");
const generateToken = require("../utils/generateToken");
const { getUserContext } = require("../utils/userContext");
const { protect } = require("../middleware/auth");
const { sendOtpEmail } = require("../services/emailService");

const router = express.Router();

// In-memory IP rate limiter map for anti-abuse protection
const ipRateLimits = new Map();

function checkIpRateLimit(ip, actionKey, maxHits = 15, windowMs = 15 * 60 * 1000) {
  const cleanIp = ip || "unknown";
  const key = `${cleanIp}:${actionKey}`;
  const now = Date.now();
  const entry = ipRateLimits.get(key);

  if (!entry || now - entry.startTime > windowMs) {
    ipRateLimits.set(key, { count: 1, startTime: now });
    return { allowed: true };
  }

  if (entry.count >= maxHits) {
    const retryAfterSec = Math.ceil((windowMs - (now - entry.startTime)) / 1000);
    return { allowed: false, retryAfterSec };
  }

  entry.count += 1;
  return { allowed: true };
}

/**
 * Helper: Automatically activate any pending Chairperson appointments
 * registered by College Admin for this exact email.
 */
async function activatePendingChairpersonAppointments(user, trimmedEmail) {
  const pendingAppointments = await AuthorizedEmail.find({
    email: trimmedEmail,
    status: "pending",
  });

  let isChairpersonAppointed = false;
  for (const appt of pendingAppointments) {
    try {
      const committee = await Committee.findById(appt.committee);
      if (committee) {
        // Shift previous chairperson to Core Member if replacing
        const previousChairpersonId = committee.chairperson || committee.head;
        if (previousChairpersonId && String(previousChairpersonId) !== String(user._id)) {
          await ClubMembership.findOneAndUpdate(
            { user: previousChairpersonId, committee: committee._id },
            { isChairperson: false, isCoreMember: true, role: "core_member", status: "active" },
            { upsert: true }
          );
          await User.findByIdAndUpdate(previousChairpersonId, {
            role: "student",
            headOf: null,
          });
        }

        // Create or update ClubMembership for this committee with Chairperson designation
        await ClubMembership.findOneAndUpdate(
          { user: user._id, committee: committee._id },
          {
            user: user._id,
            committee: committee._id,
            role: "chairperson",
            isChairperson: true,
            status: "active",
            joinedAt: new Date(),
            appointedBy: appt.authorizedBy,
          },
          { upsert: true, new: true }
        );

        // Update Committee references
        committee.chairperson = user._id;
        committee.head = user._id;
        if (!committee.members.some((m) => String(m) === String(user._id))) {
          committee.members.push(user._id);
        }
        await committee.save();

        // Link committee to user & promote role to chairperson
        await User.findByIdAndUpdate(user._id, {
          role: "chairperson",
          $addToSet: { committees: committee._id },
          headOf: committee._id,
          assignedCommittee: committee._id,
        });

        user.role = "chairperson";
        user.assignedCommittee = committee._id;
        user.headOf = committee._id;
        isChairpersonAppointed = true;

        // Mark appointment record as active and linked to this user
        appt.status = "active";
        appt.user = user._id;
        appt.activatedAt = new Date();
        await appt.save();
      }
    } catch (activationErr) {
      console.error("[AppointmentActivation] Failed to auto-activate appointment:", activationErr.message);
    }
  }
  return isChairpersonAppointed;
}

// @route  POST /api/auth/register
// @desc   Public Registration - Direct active signup (Email OTP verification bypassed for now).
//         Automatically activates any pending Chairperson appointment matching this email.
router.post("/register", async (req, res) => {
  try {
    const { name, email, password, enrollmentNo, branch, year, phone } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Full Name, College Email and Password are required." });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters long." });
    }

    const trimmedEmail = email.trim().toLowerCase();
    // Enforce genuine Gmail or verified college institutional domain
    const emailRegex = /^[a-zA-Z0-9._%+-]+@(gmail\.com|srmscet\.ac\.in)$/i;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({
        message: "Registration restricted: Only official institutional emails (@srmscet.ac.in) or verified Gmail accounts (@gmail.com) are permitted.",
      });
    }

    // Check if user with this email already exists
    let user = await User.findOne({ email: trimmedEmail });
    if (user) {
      if (user.isVerified && user.status === "active") {
        return res.status(409).json({ message: "An account with this college email already exists. Please sign in." });
      }

      // If user was previously pending or unverified, activate them directly
      user.name = name.trim();
      user.password = password; // Hashed by User model pre-save hook
      user.enrollmentNo = enrollmentNo ? enrollmentNo.trim() : user.enrollmentNo;
      user.branch = branch ? branch.trim() : user.branch;
      user.year = Number(year) || user.year || 1;
      user.phone = phone ? phone.trim() : user.phone;
      user.isVerified = true;
      user.status = "active";
      user.otpHash = null;
      user.otpExpires = null;
      await user.save();
    } else {
      // Check student ID / Roll No uniqueness if provided
      if (enrollmentNo && enrollmentNo.trim()) {
        const existingRoll = await User.findOne({ enrollmentNo: enrollmentNo.trim() });
        if (existingRoll && (existingRoll.isVerified || existingRoll.status === "active")) {
          return res.status(409).json({ message: "An account with this Student ID / Roll Number already exists." });
        }
      }

      // Create new user directly as verified active user
      user = await User.create({
        name: name.trim(),
        email: trimmedEmail,
        password,
        enrollmentNo: enrollmentNo ? enrollmentNo.trim() : "",
        branch: branch ? branch.trim() : "",
        year: Number(year) || 1,
        phone: phone ? phone.trim() : "",
        role: "student",
        status: "active",
        isVerified: true,
        onboardingComplete: false,
      });
    }

    // Match and activate any Chairperson appointments pre-assigned by Admin for this email
    const isChairpersonAppointed = await activatePendingChairpersonAppointments(user, trimmedEmail);

    return res.status(201).json({
      success: true,
      requiresOtp: false,
      message: isChairpersonAppointed
        ? "Registration successful! Your Committee Chairperson appointment has been pre-activated. Please sign in to continue."
        : "Registration successful! Please sign in with your email and password.",
    });
  } catch (err) {
    res.status(500).json({ message: "Registration failed", error: err.message });
  }
});

// @route  POST /api/auth/verify-email-otp
// @desc   Verify 6-digit numeric OTP and activate student account
router.post("/verify-email-otp", async (req, res) => {
  try {
    const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
    const ipCheck = checkIpRateLimit(clientIp, "otp-verify", 30, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      return res.status(429).json({
        message: `Too many verification attempts from this IP address. Please try again after ${Math.ceil(ipCheck.retryAfterSec / 60)} minutes.`,
        retryAfter: ipCheck.retryAfterSec,
      });
    }

    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ message: "College email and 6-digit verification code are required." });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedOtp = otp.toString().trim();

    if (!/^\d{6}$/.test(trimmedOtp)) {
      return res.status(400).json({ message: "Invalid code format. Please provide a 6-digit numeric OTP." });
    }

    const user = await User.findOne({ email: trimmedEmail });
    if (!user) {
      return res.status(404).json({ message: "No registration found for this email address. Please sign up first." });
    }

    if (user.isVerified && user.status === "active") {
      return res.status(400).json({ message: "This account has already been verified. Please log in directly." });
    }

    // Check 15-minute security lockout
    if (user.verificationLockoutUntil && user.verificationLockoutUntil.getTime() > Date.now()) {
      const lockRemainingMin = Math.ceil((user.verificationLockoutUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        message: `Account verification is locked due to repeated failed attempts. Please try again after ${lockRemainingMin} minute${lockRemainingMin === 1 ? "" : "s"}.`,
        locked: true,
      });
    }

    // Check expiration (5 minutes)
    if (!user.otpExpires || user.otpExpires.getTime() < Date.now()) {
      return res.status(400).json({
        message: "Verification code has expired. Please click 'Resend Code' to receive a fresh OTP.",
        expired: true,
      });
    }

    // Check per-code attempt limit (5 attempts)
    if (user.otpAttempts >= 5 || !user.otpHash) {
      return res.status(429).json({
        message: "Maximum verification attempts exceeded (5/5). This code has been invalidated for security. Please request a new code.",
        attemptsExceeded: true,
      });
    }

    // Calculate candidate hash
    const candidateHash = crypto.createHash("sha256").update(trimmedOtp).digest("hex");

    // ATOMIC VERIFICATION: Eliminates race conditions across concurrent requests
    // Only succeeds if otpHash matches, code is unexpired, code attempts < 5, and account is not yet verified
    const activatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        otpHash: candidateHash,
        otpExpires: { $gt: new Date() },
        otpAttempts: { $lt: 5 },
        isVerified: false,
      },
      {
        $set: {
          isVerified: true,
          status: "active",
          otpHash: null,
          otpExpires: null,
          otpAttempts: 0,
          totalFailedOtpAttempts: 0,
          verificationLockoutUntil: null,
        },
      },
      { new: true }
    );

    if (activatedUser) {
      // Automatic Activation of Pending Chairperson Appointments
      // Find any pending appointments registered by College Admin for this exact verified email
      const pendingAppointments = await AuthorizedEmail.find({
        email: trimmedEmail,
        status: "pending",
      });

      for (const appt of pendingAppointments) {
        try {
          const committee = await Committee.findById(appt.committee);
          if (committee) {
            // If another chairperson was previously registered on this committee, shift their membership to Core Member
            const previousChairpersonId = committee.chairperson || committee.head;
            if (previousChairpersonId && String(previousChairpersonId) !== String(activatedUser._id)) {
              await ClubMembership.findOneAndUpdate(
                { user: previousChairpersonId, committee: committee._id },
                { isChairperson: false, isCoreMember: true, role: "core_member", status: "active" },
                { upsert: true }
              );
              await User.findByIdAndUpdate(previousChairpersonId, {
                role: "student",
                headOf: null,
              });
            }

            // Create or update ClubMembership for this committee with Chairperson designation
            await ClubMembership.findOneAndUpdate(
              { user: activatedUser._id, committee: committee._id },
              {
                user: activatedUser._id,
                committee: committee._id,
                role: "chairperson",
                isChairperson: true,
                status: "active",
                joinedAt: new Date(),
                appointedBy: appt.authorizedBy,
              },
              { upsert: true, new: true }
            );

            // Update Committee references
            committee.chairperson = activatedUser._id;
            committee.head = activatedUser._id;
            if (!committee.members.some((m) => String(m) === String(activatedUser._id))) {
              committee.members.push(activatedUser._id);
            }
            await committee.save();

            // Link committee to user
            await User.findByIdAndUpdate(activatedUser._id, {
              $addToSet: { committees: committee._id },
              headOf: committee._id,
              assignedCommittee: committee._id,
            });

            // Mark appointment record as active and linked to this user
            appt.status = "active";
            appt.user = activatedUser._id;
            appt.activatedAt = new Date();
            await appt.save();
          }
        } catch (activationErr) {
          console.error("[AppointmentActivation] Failed to auto-activate appointment:", activationErr.message);
        }
      }

      // Verification Succeeded atomically
      const token = generateToken(activatedUser._id, activatedUser.role);
      const userWithContext = await getUserContext(activatedUser);

      return res.status(200).json({
        success: true,
        token,
        user: userWithContext,
        message: pendingAppointments.length > 0
          ? "Email verified successfully! Your Committee Chairperson appointment has been activated."
          : "Email verified successfully! Welcome to CommitteeHub.",
      });
    }

    // If atomic match failed, check if the account was already verified concurrently
    const refreshedUser = await User.findById(user._id);
    if (refreshedUser && refreshedUser.isVerified) {
      return res.status(400).json({
        message: "This account has already been verified. Please log in directly.",
        alreadyVerified: true,
      });
    }

    // If OTP was incorrect, atomically increment per-code and cumulative failed attempts
    const failedUpdate = await User.findOneAndUpdate(
      { _id: user._id, isVerified: false },
      {
        $inc: {
          otpAttempts: 1,
          totalFailedOtpAttempts: 1,
        },
      },
      { new: true }
    );

    if (!failedUpdate) {
      return res.status(400).json({ message: "Verification failed. Please try again." });
    }

    // Anti-Brute-Force Lockout: 10 cumulative failed attempts locks account for 15 minutes
    if (failedUpdate.totalFailedOtpAttempts >= 10) {
      await User.findByIdAndUpdate(user._id, {
        $set: {
          verificationLockoutUntil: new Date(Date.now() + 15 * 60 * 1000),
          otpHash: null,
          otpExpires: null,
        },
      });
      return res.status(429).json({
        message: "Security lockout: 10 failed verification attempts detected. Verification is locked for 15 minutes.",
        locked: true,
      });
    }

    // Invalidate current code if 5 failed attempts on this specific code
    if (failedUpdate.otpAttempts >= 5) {
      await User.findByIdAndUpdate(user._id, {
        $set: { otpHash: null, otpExpires: null },
      });
      return res.status(429).json({
        message: "Maximum verification attempts exceeded (5/5). Code invalidated. Please request a new OTP.",
        attemptsExceeded: true,
      });
    }

    const attemptsRemaining = Math.max(0, 5 - failedUpdate.otpAttempts);
    return res.status(400).json({
      message: `Incorrect verification code. ${attemptsRemaining} attempt${attemptsRemaining === 1 ? "" : "s"} remaining.`,
      attemptsRemaining,
    });
  } catch (err) {
    res.status(500).json({ message: "Verification failed", error: err.message });
  }
});

// @route  POST /api/auth/resend-email-otp
// @desc   Resend a fresh 6-digit OTP with a strict 60-second cooldown
router.post("/resend-email-otp", async (req, res) => {
  try {
    const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
    const ipCheck = checkIpRateLimit(clientIp, "otp-request", 15, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      return res.status(429).json({
        message: `Too many requests from this IP address. Please try again after ${Math.ceil(ipCheck.retryAfterSec / 60)} minutes.`,
        retryAfter: ipCheck.retryAfterSec,
      });
    }

    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "College email is required." });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: trimmedEmail });

    if (!user) {
      return res.status(404).json({ message: "No pending registration found for this email." });
    }

    if (user.isVerified && user.status === "active") {
      return res.status(400).json({ message: "This account has already been verified. Please log in directly." });
    }

    // Check 15-minute security lockout
    if (user.verificationLockoutUntil && user.verificationLockoutUntil.getTime() > Date.now()) {
      const lockRemainingMin = Math.ceil((user.verificationLockoutUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        message: `Account verification is locked due to repeated failed attempts. Please try again after ${lockRemainingMin} minute${lockRemainingMin === 1 ? "" : "s"}.`,
        locked: true,
      });
    }

    // Check 60-second cooldown
    const now = Date.now();
    const lastSent = user.lastOtpSentAt ? user.lastOtpSentAt.getTime() : 0;
    const elapsed = now - lastSent;
    if (elapsed < 60000) {
      const waitSec = Math.ceil((60000 - elapsed) / 1000);
      return res.status(429).json({
        message: `Please wait ${waitSec} second${waitSec === 1 ? "" : "s"} before requesting another code.`,
        cooldownRemaining: waitSec,
      });
    }

    // Hourly limit check (max 5 generations per hour)
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    if (!user.otpGenerationWindowStart || user.otpGenerationWindowStart.getTime() < oneHourAgo) {
      user.otpGenerationWindowStart = new Date();
      user.otpGenerationsInWindow = 1;
    } else {
      if (user.otpGenerationsInWindow >= 5) {
        const resetMin = Math.ceil((user.otpGenerationWindowStart.getTime() + 60 * 60 * 1000 - Date.now()) / 60000);
        return res.status(429).json({
          message: `Hourly verification code limit reached (max 5 per hour). Please try again in ${resetMin} minute${resetMin === 1 ? "" : "s"}.`,
          hourlyLimitExceeded: true,
        });
      }
      user.otpGenerationsInWindow += 1;
    }

    // Generate fresh 6-digit OTP
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = crypto.createHash("sha256").update(otp).digest("hex");

    user.otpHash = otpHash;
    user.otpExpires = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
    user.otpAttempts = 0; // Reset attempts for this fresh code
    // NOTE: user.totalFailedOtpAttempts is intentionally NOT reset here so attackers cannot bypass cumulative lockout!
    user.lastOtpSentAt = new Date();
    await user.save();

    let emailResult;
    try {
      emailResult = await sendOtpEmail({
        to: trimmedEmail,
        name: user.name,
        otp,
        expiresMinutes: 5,
      });
    } catch (emailErr) {
      // Safe retry: clear lastOtpSentAt so legitimate user is not blocked by 60s cooldown on delivery failure
      user.lastOtpSentAt = null;
      await user.save();
      return res.status(503).json({
        message: "Failed to dispatch verification code. Please check your email configuration or try again.",
        error: emailErr.message,
      });
    }

    res.status(200).json({
      success: true,
      simulated: Boolean(emailResult?.simulated),
      message: emailResult?.simulated
        ? "A fresh verification code was generated [Simulation Mode: SMTP not configured. Check terminal for code]."
        : "A fresh 6-digit verification code has been dispatched to your email.",
      cooldownSeconds: 60,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to resend verification code", error: err.message });
  }
});

// @route  POST /api/auth/login
// @desc   Common Login for all users (Email + Password only, no role dropdown required)
router.post("/login", async (req, res) => {
  try {
    const { email, password, rememberMe } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "College email and password are required." });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: trimmedEmail });

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: "Invalid college email or password." });
    }

    // Account status validation
    if (user.status === "suspended") {
      return res.status(403).json({
        message: "Your account has been suspended by the college administration. Please contact the IT/Student Affairs office.",
      });
    }

    if (user.status === "deactivated") {
      return res.status(403).json({
        message: "This account has been deactivated.",
      });
    }

    // Auto-activate any unverified account (email verification bypassed for now)
    if (user.isVerified === false || user.status === "pending_verification") {
      user.isVerified = true;
      user.status = "active";
      await user.save();
    }

    // Non-student roles (admin, chairperson, coordinator, member, etc.) are always considered onboarded
    if (user.role !== "student" && user.role !== "fresher" && !user.onboardingComplete) {
      user.onboardingComplete = true;
      await user.save();
    }

    // Check and activate any pending Chairperson appointments pre-assigned by Admin
    await activatePendingChairpersonAppointments(user, trimmedEmail);

    // Generate token
    const token = generateToken(user._id, user.role);

    // Resolve user's active club memberships, chairperson appointments, and event coordinator assignments
    const userWithContext = await getUserContext(user);

    res.json({
      token,
      user: userWithContext,
      message: "Login successful.",
    });
  } catch (err) {
    res.status(500).json({ message: "Login failed", error: err.message });
  }
});

// @route  POST /api/auth/switch-context
// @desc   Switch authorized active club/role context (validated on backend)
router.post("/switch-context", protect, async (req, res) => {
  try {
    const { context } = req.body;
    if (!context || !context.type) {
      return res.status(400).json({ message: "Context object with type is required." });
    }

    const updatedUser = await getUserContext(req.user, context);
    res.json({ user: updatedUser });
  } catch (err) {
    res.status(500).json({ message: "Failed to switch context", error: err.message });
  }
});

// @route  POST /api/auth/forgot-password
// @desc   Generate expiring single-use password reset token
router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Please provide your registered college email." });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      // Return success message to prevent user enumeration
      return res.json({
        message: "If that email is registered on CampusHub, a password reset link has been dispatched.",
      });
    }

    // Generate single-use expiring token (valid for 1 hour)
    const resetToken = crypto.randomBytes(32).toString("hex");
    user.resetPasswordToken = resetToken;
    user.resetPasswordExpires = new Date(Date.now() + 3600000); // 1 hour
    await user.save();

    res.json({
      message: "Password reset token generated successfully. In production, this is emailed to your institutional inbox.",
      resetToken, // Returned for dev/testing convenience
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to process forgot password request", error: err.message });
  }
});

// @route  POST /api/auth/reset-password
// @desc   Reset password using valid token
router.post("/reset-password", async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ message: "Reset token and new password are required." });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters long." });
    }

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ message: "Password reset token is invalid or has expired." });
    }

    user.password = newPassword;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    res.json({ message: "Password has been successfully updated. You may now sign in with your new password." });
  } catch (err) {
    res.status(500).json({ message: "Failed to reset password", error: err.message });
  }
});

module.exports = router;
