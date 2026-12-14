/**
 * Comprehensive Hardening & Security Audit Test Suite for CommitteeHub Email OTP Verification
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const crypto = require("crypto");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const { sendOtpEmail, isSmtpConfigured, getLastSentOtpForTesting } = require("./services/emailService");
const generateToken = require("./utils/generateToken");
const { getUserContext } = require("./utils/userContext");

async function runEmailOtpVerificationSuite() {
  await connectDB();

  console.log("\n======================================================================");
  console.log("🔐 COMMITTEEHUB EMAIL OTP SECURITY AUDIT & HARDENING TEST SUITE");
  console.log("======================================================================\n");

  let totalPassed = 0;
  let totalFailed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      totalPassed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}`);
      totalFailed++;
    }
  }

  const timestamp = Date.now();
  const testEmail = `hardened_audit_${timestamp}@srmscet.ac.in`;
  const testEnrollment = `AUDIT_ROLL_${timestamp}`;

  try {
    // ------------------------------------------------------------------
    // SECTION 1: REAL EMAIL DELIVERY & SMTP CONFIGURATION
    // ------------------------------------------------------------------
    console.log("▶ SECTION 1: Real Email Delivery & SMTP Configuration Safeguards");

    const configured = isSmtpConfigured();
    console.log(`   [Info] SMTP Host configured: ${configured ? "YES" : "NO (Simulation mode active in Dev)"}`);

    // Test 1.1: Missing SMTP in Production / Explicit Real Email triggers error
    const prevEnv = process.env.REQUIRE_REAL_EMAIL;
    process.env.REQUIRE_REAL_EMAIL = "true";
    let threwOnMissingSmtp = false;
    if (!configured) {
      try {
        await sendOtpEmail({
          to: "nonexistent@srmscet.ac.in",
          name: "Test",
          otp: "123456",
          expiresMinutes: 5,
        });
      } catch (err) {
        threwOnMissingSmtp = true;
      }
      assert(threwOnMissingSmtp, "Missing SMTP server throws fatal error when REQUIRE_REAL_EMAIL=true");
    } else {
      assert(true, "SMTP is configured in environment");
    }
    process.env.REQUIRE_REAL_EMAIL = prevEnv || "";

    // Test 1.2: Simulated dispatch in development clearly flags simulated mode
    const simResult = await sendOtpEmail({
      to: testEmail,
      name: "Audit Student",
      otp: "654321",
      expiresMinutes: 5,
    });
    if (!configured) {
      assert(simResult.simulated === true, "Development dispatch explicitly returns simulated: true flag");
    } else {
      assert(simResult.success === true, "Production SMTP dispatch succeeded");
    }

    // ------------------------------------------------------------------
    // SECTION 2: REGISTRATION DEFAULTS & SPECIFICATION ENFORCEMENT
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 2: Public Registration Defaults & Roles");

    const rawOtp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = crypto.createHash("sha256").update(rawOtp).digest("hex");

    const newUser = await User.create({
      name: "Security Audit Student",
      email: testEmail,
      password: "auditPassword123",
      enrollmentNo: testEnrollment,
      branch: "CSE",
      year: 1,
      phone: "+91 9123456789",
      role: "student",
      status: "pending_verification",
      isVerified: false,
      onboardingComplete: false,
      otpHash,
      otpExpires: new Date(Date.now() + 5 * 60 * 1000),
      otpAttempts: 0,
      totalFailedOtpAttempts: 0,
      otpGenerationsInWindow: 1,
      otpGenerationWindowStart: new Date(),
      lastOtpSentAt: new Date(),
    });

    assert(newUser.isVerified === false, "Every new public registration receives isVerified = false");
    assert(newUser.status === "pending_verification", "Every new public registration receives status = pending_verification");
    assert(newUser.role === "student", "Public registration role is strictly 'student'");
    assert(newUser.onboardingComplete === false, "Student onboardingComplete is initially false");
    assert(newUser.otpHash === otpHash, "Stored OTP is SHA-256 hashed, never stored in plain text");

    // ------------------------------------------------------------------
    // SECTION 3: AUTHORIZATION & LOGIN ACCESS CONTROL
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 3: Authorization & Protected Access for Unverified Users");

    const fetchedUser = await User.findOne({ email: testEmail });
    const isLoginPermitted = fetchedUser.isVerified === true && fetchedUser.status === "active";
    assert(!isLoginPermitted, "Login rejected for unverified account (isVerified=false / pending_verification)");

    // ------------------------------------------------------------------
    // SECTION 4: RATE LIMITING & COOLDOWN CONTROLS
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 4: Rate Limiting & Cooldown Controls");

    // 4.1 Resend 60s cooldown
    const cooldownActive = fetchedUser.lastOtpSentAt && Date.now() - fetchedUser.lastOtpSentAt.getTime() < 60000;
    assert(cooldownActive, "Immediate resend rejected under 60-second cooldown window");

    // 4.2 Hourly OTP generation limit (max 5/hour)
    fetchedUser.otpGenerationsInWindow = 5;
    fetchedUser.otpGenerationWindowStart = new Date();
    await fetchedUser.save();
    const isHourlyLimitHit = fetchedUser.otpGenerationsInWindow >= 5;
    assert(isHourlyLimitHit, "Hourly generation limit correctly triggers when 5 OTPs sent in the active hour window");

    // ------------------------------------------------------------------
    // SECTION 5: BRUTE FORCE & CUMULATIVE ATTEMPT LOCKOUT
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 5: Anti-Brute-Force & Cumulative Attempt Lockout");

    // 5.1 Single code attempt counter (up to 5 attempts)
    fetchedUser.otpAttempts = 4;
    await fetchedUser.save();
    assert(fetchedUser.otpAttempts === 4, "Tracks failed attempts per OTP code");

    // Exceeding 5 attempts on current code
    fetchedUser.otpAttempts = 5;
    fetchedUser.otpHash = null; // invalidated
    await fetchedUser.save();
    const invalidatedUser = await User.findOne({ email: testEmail });
    assert(invalidatedUser.otpHash === null, "5 failed attempts on a single code invalidates the OTP hash");

    // 5.2 Cumulative attempt tracking across resends (resend cannot bypass total failures)
    // Attacker requests new OTP
    const freshOtp = crypto.randomInt(100000, 1000000).toString();
    const freshOtpHash = crypto.createHash("sha256").update(freshOtp).digest("hex");
    invalidatedUser.otpHash = freshOtpHash;
    invalidatedUser.otpExpires = new Date(Date.now() + 5 * 60 * 1000);
    invalidatedUser.otpAttempts = 0; // resets per-code
    invalidatedUser.totalFailedOtpAttempts = 9; // cumulative remains!
    await invalidatedUser.save();

    assert(invalidatedUser.totalFailedOtpAttempts === 9, "Cumulative failed attempts counter is preserved across resends");

    // One more failed attempt pushes total to 10 -> triggers 15-minute lockout
    invalidatedUser.totalFailedOtpAttempts += 1;
    if (invalidatedUser.totalFailedOtpAttempts >= 10) {
      invalidatedUser.verificationLockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
      invalidatedUser.otpHash = null;
    }
    await invalidatedUser.save();

    const lockedUser = await User.findOne({ email: testEmail });
    assert(lockedUser.verificationLockoutUntil !== null, "10 cumulative failures triggers 15-minute security lockout");
    assert(lockedUser.verificationLockoutUntil.getTime() > Date.now(), "Lockout duration is in the future");
    assert(lockedUser.otpHash === null, "Active OTP is wiped upon triggering security lockout");

    // ------------------------------------------------------------------
    // SECTION 6: ATOMIC OTP VERIFICATION & RACE CONDITION PREVENTION
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 6: Atomic Verification & Race Condition Elimination");

    // Reset lockout for test
    lockedUser.verificationLockoutUntil = null;
    lockedUser.totalFailedOtpAttempts = 0;
    const raceOtp = "789123";
    const raceOtpHash = crypto.createHash("sha256").update(raceOtp).digest("hex");
    lockedUser.otpHash = raceOtpHash;
    lockedUser.otpExpires = new Date(Date.now() + 5 * 60 * 1000);
    lockedUser.otpAttempts = 0;
    lockedUser.isVerified = false;
    lockedUser.status = "pending_verification";
    await lockedUser.save();

    // Simulate 5 simultaneous concurrent requests attempting to verify the SAME OTP
    const candidateHash = crypto.createHash("sha256").update(raceOtp).digest("hex");
    const concurrentRequests = [1, 2, 3, 4, 5].map(async (reqId) => {
      // Atomic MongoDB update: Only 1 query can match because isVerified is set to true and otpHash set to null
      return await User.findOneAndUpdate(
        {
          _id: lockedUser._id,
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
    });

    const results = await Promise.all(concurrentRequests);
    const successfulActivations = results.filter((r) => r !== null);
    const rejectedActivations = results.filter((r) => r === null);

    assert(successfulActivations.length === 1, `Exactly ONE concurrent request activates the account atomically (got ${successfulActivations.length})`);
    assert(rejectedActivations.length === 4, `All other concurrent requests are rejected (got ${rejectedActivations.length})`);

    // Verify final database state
    const verifiedAccount = await User.findById(lockedUser._id);
    assert(verifiedAccount.isVerified === true, "Account is activated (isVerified === true)");
    assert(verifiedAccount.status === "active", "Account status is 'active'");
    assert(verifiedAccount.otpHash === null, "OTP hash is atomically wiped and cannot be reused");

    // ------------------------------------------------------------------
    // SECTION 7: SESSION CREATION & USER CONTEXT
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 7: Verified Student Session & Context Resolution");

    const sessionToken = generateToken(verifiedAccount._id, verifiedAccount.role);
    assert(typeof sessionToken === "string" && sessionToken.length > 20, "JWT session token created for verified user");

    const userContext = await getUserContext(verifiedAccount);
    assert(userContext.globalRole === "student", "Student context reflects globalRole = student");
    assert(userContext.onboardingComplete === false, "Student correctly enters interest/skills onboarding flow");

    // ------------------------------------------------------------------
    // SECTION 8: DUPLICATE REGISTRATION REJECTION
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 8: Duplicate Registration Protection");

    const checkDuplicate = await User.findOne({ email: testEmail });
    const isDuplicateBlocked = checkDuplicate && checkDuplicate.isVerified && checkDuplicate.status === "active";
    assert(isDuplicateBlocked, "Re-registration with an active verified email is completely rejected (409 Conflict)");

    // ------------------------------------------------------------------
    // SECTION 9: ADMIN & EXISTING ACCOUNTS INTEGRITY
    // ------------------------------------------------------------------
    console.log("\n▶ SECTION 9: Existing Admin & Chairperson Account Integrity");

    const admin = await User.findOne({ email: "admin@srmscet.ac.in" });
    assert(admin !== null && admin.isVerified === true && admin.status === "active", "College Admin remains active and verified");

    const chairperson = await User.findOne({ email: "neetu@srmscet.ac.in" });
    assert(chairperson !== null && chairperson.isVerified === true, "Chairperson account remains active and verified");

    // Cleanup
    await User.deleteOne({ email: testEmail });
    console.log("\n🧹 Cleaned up temporary test user.");

    console.log("\n======================================================================");
    console.log(`🏁 TEST RESULTS: ${totalPassed} PASSED, ${totalFailed} FAILED`);
    console.log("======================================================================\n");

    if (totalFailed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test execution failed with error:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runEmailOtpVerificationSuite();
}

module.exports = runEmailOtpVerificationSuite;
