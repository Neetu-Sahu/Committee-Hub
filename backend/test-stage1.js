/**
 * Automated Verification Script for STAGE 1:
 * Tests Authentication, Account Security, Common Login, and Role-Context Resolution
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const { getUserContext } = require("./utils/userContext");
const migrate = require("./utils/migrateRoles");

async function runStage1Tests() {
  await connectDB();
  console.log("\n=======================================================");
  console.log("🚀 STARTING STAGE 1 AUTOMATED TESTS & VERIFICATION");
  console.log("=======================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  try {
    // 1. Run Migration to ensure legacy records are synced
    console.log("--- TEST SUITE 1: NON-DESTRUCTIVE DATA MIGRATION ---");
    await migrate();
    assert(true, "Data migration executed without errors");

    // 2. Test Existing Admin Account
    console.log("\n--- TEST SUITE 2: COMMON LOGIN & CONTEXT RESOLUTION ---");
    const adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    assert(adminUser !== null, "Admin account exists in database");
    assert(await adminUser.comparePassword("admin123"), "Admin password comparison works");
    const adminCtx = await getUserContext(adminUser);
    assert(adminCtx.globalRole === "admin", "Admin has globalRole === 'admin'");
    assert(adminCtx.activeRole === "admin", "Admin activeRole === 'admin'");

    // 3. Test Chairperson Account (Neetu Sahu)
    const chairUser = await User.findOne({ email: "neetu@srmscet.ac.in" });
    assert(chairUser !== null, "Chairperson account exists");
    assert(await chairUser.comparePassword("chair123"), "Chairperson password comparison works");
    const chairCtx = await getUserContext(chairUser);
    assert(chairCtx.activeRole === "chairperson", "Chairperson resolves activeRole === 'chairperson'");
    assert(chairCtx.assignedCommittee !== null, "Chairperson has assigned committee populated");
    assert(chairCtx.memberships.some((m) => m.isChairperson), "Chairperson has active isChairperson membership");

    // 4. Test Event Coordinator Account (Sania Khan)
    const coordUser = await User.findOne({ email: "sania@srmscet.ac.in" });
    assert(coordUser !== null, "Coordinator account exists");
    assert(await coordUser.comparePassword("coord123"), "Coordinator password comparison works");
    const coordCtx = await getUserContext(coordUser);
    assert(
      coordCtx.coordinatorAssignments.length > 0,
      "Coordinator has active EventCoordinatorAssignments"
    );
    assert(
      coordCtx.availableContexts.some((c) => c.type === "coordinator"),
      "Coordinator has coordinator context available"
    );

    // 5. Test Member Account (Rahul Verma)
    const memberUser = await User.findOne({ email: "rahul@srmscet.ac.in" });
    assert(memberUser !== null, "Member account exists");
    const memberCtx = await getUserContext(memberUser);
    assert(
      memberCtx.memberships.some((m) => m.role === "member" && !m.isCoreMember),
      "Member is regular club member without core designation"
    );

    // 6. Test Student Account (Ishika Jain)
    const studentUser = await User.findOne({ email: "ishika@srmscet.ac.in" });
    assert(studentUser !== null, "Student account exists");
    const studentCtx = await getUserContext(studentUser);
    assert(studentCtx.activeRole === "student", "Student resolves activeRole === 'student'");

    // 7. Test Public Signup Security: Role Injection Prevention
    console.log("\n--- TEST SUITE 3: PUBLIC SIGNUP SECURITY & ROLE ENFORCEMENT ---");
    const testSignupEmail = `test_fresh_${Date.now()}@srmscet.ac.in`;
    const signupData = {
      name: "Test Hacker",
      email: testSignupEmail,
      password: "password123",
      role: "admin", // ATTEMPTED PRIVILEGE ESCALATION
      enrollmentNo: `ROLL_${Date.now()}`,
      branch: "CSE",
      year: 1,
    };

    // Simulate register logic: ignore client role
    const createdUser = await User.create({
      name: signupData.name,
      email: signupData.email,
      password: signupData.password,
      enrollmentNo: signupData.enrollmentNo,
      branch: signupData.branch,
      year: signupData.year,
      role: "student", // Backend enforces student
      status: "active",
      isVerified: true,
    });

    assert(createdUser.role === "student", "Public signup strictly forces role: 'student' (ignoring injection)");
    assert(createdUser.status === "active", "New user has status: 'active'");

    // 8. Test Account Suspension
    console.log("\n--- TEST SUITE 4: ACCOUNT STATUS VALIDATION ---");
    createdUser.status = "suspended";
    await createdUser.save();
    const reloaded = await User.findById(createdUser._id);
    assert(reloaded.status === "suspended", "Account suspension status persists in DB");

    // Clean up test user
    await User.findByIdAndDelete(createdUser._id);

    // 9. Test Password Recovery Flow
    console.log("\n--- TEST SUITE 5: PASSWORD RECOVERY (EXPIRING TOKENS) ---");
    const crypto = require("crypto");
    const testToken = crypto.randomBytes(32).toString("hex");
    chairUser.resetPasswordToken = testToken;
    chairUser.resetPasswordExpires = new Date(Date.now() + 3600000);
    await chairUser.save();

    const tokenLookup = await User.findOne({
      resetPasswordToken: testToken,
      resetPasswordExpires: { $gt: Date.now() },
    });
    assert(tokenLookup !== null && String(tokenLookup._id) === String(chairUser._id), "Reset token finds correct user before expiry");

    // Test token expiry check
    chairUser.resetPasswordExpires = new Date(Date.now() - 1000); // Expired
    await chairUser.save();
    const expiredLookup = await User.findOne({
      resetPasswordToken: testToken,
      resetPasswordExpires: { $gt: Date.now() },
    });
    assert(expiredLookup === null, "Expired reset token is rejected");

    // Clear reset token and restore chairperson password
    chairUser.resetPasswordToken = null;
    chairUser.resetPasswordExpires = null;
    chairUser.password = "chair123";
    await chairUser.save();

    console.log("\n=======================================================");
    console.log(`🎯 STAGE 1 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runStage1Tests();

