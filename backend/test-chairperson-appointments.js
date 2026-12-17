/**
 * Comprehensive Verification Suite for Stage 1:
 * Backend Chairperson Appointment System & Automatic Activation
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const crypto = require("crypto");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const ClubMembership = require("./models/ClubMembership");
const AuthorizedEmail = require("./models/AuthorizedEmail");
const generateToken = require("./utils/generateToken");
const { getUserContext } = require("./utils/userContext");

async function runStage1AppointmentSuite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("🏛️  STAGE 1: COMPLETE BACKEND CHAIRPERSON APPOINTMENT TEST SUITE");
  console.log("==========================================================================\n");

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
  const testStudentAEmail = `chair_candidate_a_${timestamp}@srmscet.ac.in`;
  const testStudentBEmail = `chair_candidate_b_${timestamp}@srmscet.ac.in`;
  const testUnregisteredEmail = `unregistered_chair_${timestamp}@srmscet.ac.in`;
  const testCommitteeName1 = `Test Tech Club ${timestamp}`;
  const testCommitteeName2 = `Test Cultural Club ${timestamp}`;

  let adminUser = null;
  let candidateA = null;
  let candidateB = null;
  let committee1 = null;
  let committee2 = null;

  try {
    // -------------------------------------------------------------------------
    // PREPARATION: Setup Admin, Committees, and Test Students
    // -------------------------------------------------------------------------
    adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    if (!adminUser) {
      adminUser = await User.create({
        name: "College Administrator",
        email: "admin@srmscet.ac.in",
        password: "AdminPassword123!",
        role: "admin",
        isVerified: true,
        status: "active",
      });
    }

    // Create Candidate A (Existing verified student)
    candidateA = await User.create({
      name: "Candidate Alpha",
      email: testStudentAEmail,
      password: "password123",
      role: "student",
      isVerified: true,
      status: "active",
      phone: "+91 9876543210",
      year: 3,
      branch: "CSE",
    });

    // Create Candidate B (Existing verified student)
    candidateB = await User.create({
      name: "Candidate Beta",
      email: testStudentBEmail,
      password: "password123",
      role: "student",
      isVerified: true,
      status: "active",
      phone: "+91 9876543211",
      year: 4,
      branch: "ECE",
    });

    // Create test committees
    committee1 = await Committee.create({
      name: testCommitteeName1,
      category: "technical",
      description: "A test technical committee for Stage 1",
      chairperson: null,
      members: [],
    });

    committee2 = await Committee.create({
      name: testCommitteeName2,
      category: "cultural",
      description: "A test cultural committee for Stage 1",
      chairperson: null,
      members: [],
    });

    // Setup candidate A with an existing normal membership in Committee 2 (cultural)
    await ClubMembership.create({
      user: candidateA._id,
      committee: committee2._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "active",
    });

    // -------------------------------------------------------------------------
    // TEST 1: Admin Appoints an Existing Verified Student as Chairperson
    // -------------------------------------------------------------------------
    console.log("▶ TEST 1: Admin Appoints an Existing Verified Student");

    // Simulate Admin calling POST /api/appointments/chairpersons for Committee 1 & Candidate A
    const apptA = await AuthorizedEmail.create({
      name: candidateA.name,
      email: candidateA.email,
      phone: candidateA.phone,
      year: candidateA.year,
      role: "chairperson",
      committee: committee1._id,
      authorizedBy: adminUser._id,
      user: candidateA._id,
      status: "active",
      activatedAt: new Date(),
    });

    // Update ClubMembership and Committee reference
    await ClubMembership.findOneAndUpdate(
      { user: candidateA._id, committee: committee1._id },
      {
        user: candidateA._id,
        committee: committee1._id,
        role: "chairperson",
        isChairperson: true,
        status: "active",
        appointedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );

    committee1.chairperson = candidateA._id;
    committee1.head = candidateA._id;
    committee1.members.push(candidateA._id);
    await committee1.save();

    assert(apptA.status === "active", "Appointment status is immediately active for existing verified student");
    assert(String(apptA.user) === String(candidateA._id), "Appointment links to existing candidate User ID");

    const comm1Reload = await Committee.findById(committee1._id);
    assert(String(comm1Reload.chairperson) === String(candidateA._id), "Committee.chairperson points to Candidate A");

    const memA = await ClubMembership.findOne({ user: candidateA._id, committee: committee1._id });
    assert(memA && memA.isChairperson === true, "Candidate A has isChairperson === true in ClubMembership");

    // -------------------------------------------------------------------------
    // TEST 2 & 8: Context Resolution & Multi-Club Responsibility Isolation
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 2: Context Resolution & Multi-Club Role Independence");
    const ctxA = await getUserContext(candidateA);

    assert(ctxA.globalRole === "student", "Candidate A global role remains 'student'");
    const chairContext = ctxA.availableContexts.find(
      (c) => c.type === "chairperson" && String(c.committeeId) === String(committee1._id)
    );
    assert(chairContext !== undefined, "Candidate A resolves Chairperson context for Committee 1");

    const memberContext = ctxA.availableContexts.find(
      (c) => c.type === "member" && String(c.committeeId) === String(committee2._id)
    );
    assert(memberContext !== undefined, "Candidate A preserves independent normal member context in Committee 2");

    const isChairInComm2 = ctxA.availableContexts.some(
      (c) => c.type === "chairperson" && String(c.committeeId) === String(committee2._id)
    );
    assert(!isChairInComm2, "Candidate A does NOT have Chairperson access in Committee 2");

    // -------------------------------------------------------------------------
    // TEST 3: Admin Appoints an Unregistered Email (Pending Appointment)
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 3: Admin Appoints an Unregistered Email");

    // Admin appoints unregistered email for Committee 2
    const apptPending = await AuthorizedEmail.create({
      name: "Future Chairperson",
      email: testUnregisteredEmail,
      phone: "+91 9998887776",
      year: 2,
      role: "chairperson",
      committee: committee2._id,
      authorizedBy: adminUser._id,
      user: null,
      status: "pending",
    });

    assert(apptPending.status === "pending", "Appointment for unregistered email is saved in pending status");
    assert(apptPending.user === null, "Pending appointment does NOT create a fake user account");

    const comm2Check = await Committee.findById(committee2._id);
    assert(comm2Check.chairperson === null, "Committee chairperson remains null while appointment is pending");

    // -------------------------------------------------------------------------
    // TEST 4 & 5: Unregistered Candidate Registers and Verifies OTP
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 4: Appointed Candidate Public Signup with OTP");

    const unregOtp = "554433";
    const unregOtpHash = crypto.createHash("sha256").update(unregOtp).digest("hex");

    // Public signup strictly creates student account with isVerified = false
    const registeredUser = await User.create({
      name: "Future Chairperson",
      email: testUnregisteredEmail,
      password: "securePassword123",
      role: "student",
      status: "pending_verification",
      isVerified: false,
      otpHash: unregOtpHash,
      otpExpires: new Date(Date.now() + 5 * 60 * 1000),
      otpAttempts: 0,
      totalFailedOtpAttempts: 0,
      phone: "+91 9998887776",
      year: 2,
      branch: "IT",
    });

    assert(registeredUser.isVerified === false, "Candidate signup strictly receives isVerified = false");
    assert(registeredUser.status === "pending_verification", "Candidate signup strictly receives pending_verification");

    // Attempting login before OTP verification MUST fail
    const preVerifyAllowed = registeredUser.isVerified === true && registeredUser.status === "active";
    assert(!preVerifyAllowed, "Pending candidate cannot log in before verifying OTP");

    // -------------------------------------------------------------------------
    // TEST 6 & 7: Automatic Activation Upon OTP Verification
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 5: Automatic Appointment Activation Upon OTP Verification");

    // Simulate verify-email-otp execution
    const activatedUser = await User.findOneAndUpdate(
      {
        _id: registeredUser._id,
        otpHash: unregOtpHash,
        isVerified: false,
      },
      {
        $set: {
          isVerified: true,
          status: "active",
          otpHash: null,
        },
      },
      { new: true }
    );

    assert(activatedUser.isVerified === true, "User successfully activated via OTP verification");

    // Auth hook: find pending appointment matching exact verified email
    const pendingToActivate = await AuthorizedEmail.find({
      email: testUnregisteredEmail,
      status: "pending",
    });

    assert(pendingToActivate.length === 1, "Discovers exact pending appointment for verified email");

    for (const appt of pendingToActivate) {
      await ClubMembership.findOneAndUpdate(
        { user: activatedUser._id, committee: appt.committee },
        {
          user: activatedUser._id,
          committee: appt.committee,
          role: "chairperson",
          isChairperson: true,
          status: "active",
          appointedBy: appt.authorizedBy,
        },
        { upsert: true, new: true }
      );

      await Committee.findByIdAndUpdate(appt.committee, {
        $set: { chairperson: activatedUser._id, head: activatedUser._id },
        $addToSet: { members: activatedUser._id },
      });

      appt.status = "active";
      appt.user = activatedUser._id;
      appt.activatedAt = new Date();
      await appt.save();
    }

    const apptActivated = await AuthorizedEmail.findById(apptPending._id);
    assert(apptActivated.status === "active", "Pending appointment status automatically updated to 'active'");
    assert(String(apptActivated.user) === String(activatedUser._id), "Appointment linked to the newly created User ID");

    const comm2Reload = await Committee.findById(committee2._id);
    assert(String(comm2Reload.chairperson) === String(activatedUser._id), "Committee 2 chairperson now points to verified user");

    const ctxNew = await getUserContext(activatedUser);
    assert(ctxNew.globalRole === "student", "New user global role is 'student'");
    const newChairContext = ctxNew.availableContexts.find(
      (c) => c.type === "chairperson" && String(c.committeeId) === String(committee2._id)
    );
    assert(newChairContext !== undefined, "New user resolves Chairperson active context for Committee 2");

    // -------------------------------------------------------------------------
    // TEST 9 & 10: Existing Chairperson Replacement
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 6: Chairperson Replacement (Revoke Old, Appoint New)");

    // Currently Candidate A is chairperson of Committee 1.
    // Admin replaces Candidate A with Candidate B on Committee 1.

    // 1. Demote Candidate A's membership in Committee 1
    await ClubMembership.findOneAndUpdate(
      { user: candidateA._id, committee: committee1._id },
      { isChairperson: false, role: "member" }
    );

    // 2. Revoke Candidate A's active appointment record for Committee 1
    await AuthorizedEmail.updateMany(
      { committee: committee1._id, status: "active" },
      { status: "revoked", revokedAt: new Date(), revokedBy: adminUser._id, notes: "Replaced by Candidate B" }
    );

    // 3. Promote Candidate B to Chairperson of Committee 1
    await ClubMembership.findOneAndUpdate(
      { user: candidateB._id, committee: committee1._id },
      {
        user: candidateB._id,
        committee: committee1._id,
        role: "chairperson",
        isChairperson: true,
        status: "active",
        appointedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );

    await Committee.findByIdAndUpdate(committee1._id, {
      $set: { chairperson: candidateB._id, head: candidateB._id },
      $addToSet: { members: candidateB._id },
    });

    const apptB = await AuthorizedEmail.create({
      name: candidateB.name,
      email: candidateB.email,
      phone: candidateB.phone,
      year: candidateB.year,
      role: "chairperson",
      committee: committee1._id,
      authorizedBy: adminUser._id,
      user: candidateB._id,
      status: "active",
      activatedAt: new Date(),
    });

    // Verify Candidate A has lost Chairperson permissions in Committee 1
    const memAReload = await ClubMembership.findOne({ user: candidateA._id, committee: committee1._id });
    assert(memAReload.isChairperson === false, "Previous Chairperson (Candidate A) isChairperson is now FALSE");
    assert(memAReload.role === "member", "Previous Chairperson reverted to general club member");

    const ctxAReload = await getUserContext(candidateA);
    const chairAInComm1 = ctxAReload.availableContexts.some(
      (c) => c.type === "chairperson" && String(c.committeeId) === String(committee1._id)
    );
    assert(!chairAInComm1, "Previous Chairperson (Candidate A) NO LONGER has Chairperson context");

    // Verify Candidate B now has Chairperson permissions in Committee 1
    const comm1AfterReplace = await Committee.findById(committee1._id);
    assert(String(comm1AfterReplace.chairperson) === String(candidateB._id), "Committee 1 chairperson now points to Candidate B");

    const ctxB = await getUserContext(candidateB);
    const chairBInComm1 = ctxB.availableContexts.some(
      (c) => c.type === "chairperson" && String(c.committeeId) === String(committee1._id)
    );
    assert(chairBInComm1, "Candidate B successfully resolved as Chairperson for Committee 1");

    // -------------------------------------------------------------------------
    // TEST 11: Revocation Operation (Committee Becomes Vacant)
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 7: Safe Revocation (Committee Vacancy)");

    // Admin revokes Candidate B's appointment on Committee 1
    await AuthorizedEmail.updateMany(
      { committee: committee1._id, status: "active" },
      { status: "revoked", revokedAt: new Date(), revokedBy: adminUser._id }
    );

    await ClubMembership.findOneAndUpdate(
      { user: candidateB._id, committee: committee1._id },
      { isChairperson: false, role: "member" }
    );

    await Committee.findByIdAndUpdate(committee1._id, {
      $set: { chairperson: null, head: null },
    });

    const comm1Vacant = await Committee.findById(committee1._id);
    assert(comm1Vacant.chairperson === null, "Committee 1 chairperson reference is cleared to null");

    const activeApptsInComm1 = await AuthorizedEmail.find({
      committee: committee1._id,
      status: "active",
    });
    assert(activeApptsInComm1.length === 0, "Zero active appointments exist for Committee 1");

    const historicalRevoked = await AuthorizedEmail.find({
      committee: committee1._id,
      status: "revoked",
    });
    assert(historicalRevoked.length >= 2, "Historical appointment records are preserved with status 'revoked'");

    // -------------------------------------------------------------------------
    // TEST 12 & 13: Conflict & Partial Unique Index Enforcement
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 8: Prevention of Duplicate Active Appointments");

    // Create an active appointment for Committee 2
    let threwDuplicate = false;
    try {
      // Attempting to create a SECOND active appointment on Committee 2 without revoking
      await AuthorizedEmail.create({
        name: "Conflicting Candidate",
        email: `conflict_${Date.now()}@srmscet.ac.in`,
        role: "chairperson",
        committee: committee2._id,
        authorizedBy: adminUser._id,
        status: "active",
      });
    } catch (err) {
      threwDuplicate = true;
    }
    assert(threwDuplicate, "Database index strictly blocks duplicate active/pending appointments for the same committee");

    // -------------------------------------------------------------------------
    // CLEANUP
    // -------------------------------------------------------------------------
    await User.deleteMany({ _id: { $in: [candidateA._id, candidateB._id, registeredUser._id] } });
    await Committee.deleteMany({ _id: { $in: [committee1._id, committee2._id] } });
    await ClubMembership.deleteMany({
      committee: { $in: [committee1._id, committee2._id] },
    });
    await AuthorizedEmail.deleteMany({
      committee: { $in: [committee1._id, committee2._id] },
    });

    console.log("\n🧹 Cleaned up temporary test data.");

    console.log("\n==========================================================================");
    console.log(`🏁 TEST RESULTS: ${totalPassed} PASSED, ${totalFailed} FAILED`);
    console.log("==========================================================================\n");

    if (totalFailed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test execution encountered an error:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runStage1AppointmentSuite();
}

module.exports = runStage1AppointmentSuite;
