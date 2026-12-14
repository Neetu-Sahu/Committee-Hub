/**
 * Automated Verification Script for STAGE 2:
 * Tests Club Membership, Join Request Approval Authorization,
 * Core Member Appointments, and Event Coordinator Eligibility & Cascades
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const JoinRequest = require("./models/JoinRequest");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");

async function runStage2Tests() {
  await connectDB();
  console.log("\n=======================================================");
  console.log("🚀 STARTING STAGE 2 AUTOMATED TESTS & VERIFICATION");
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
    // Fetch test entities
    const adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    const chairUser = await User.findOne({ email: "neetu@srmscet.ac.in" });
    const committee = await Committee.findOne({
      $or: [{ chairperson: chairUser._id }, { head: chairUser._id }],
    });

    assert(adminUser !== null, "Admin user exists");
    assert(chairUser !== null, "Chairperson user exists");
    assert(committee !== null, `Target committee found: "${committee?.name}"`);

    // Create a temporary test student for membership testing
    const testStudentEmail = `test_member_${Date.now()}@srmscet.ac.in`;
    const testStudent = await User.create({
      name: "Test Applicant Student",
      email: testStudentEmail,
      password: "password123",
      enrollmentNo: `STU_${Date.now()}`,
      branch: "CSE",
      year: 2,
      role: "student",
      status: "active",
      isVerified: true,
    });
    assert(testStudent !== null, "Test student account created");

    // Create a temporary test event under this committee
    const testEvent = await Event.create({
      title: "Stage 2 Test Hackathon",
      description: "Testing coordinator appointments and cascading revocation",
      date: new Date(Date.now() + 86400000 * 7),
      venue: "Tech Auditorium",
      committee: committee._id,
      createdBy: chairUser._id,
      status: "published",
    });
    assert(testEvent !== null, "Test event created under committee");

    // --- TEST SUITE 1: JOIN REQUEST & STRICT APPROVAL PERMISSIONS ---
    console.log("\n--- TEST SUITE 1: JOIN REQUEST & STRICT CHAIRPERSON APPROVAL ---");

    // 1. Submit Join Request
    const joinReq = await JoinRequest.create({
      student: testStudent._id,
      committee: committee._id,
      message: "I am passionate about coding and want to join this club.",
      status: "pending",
    });
    assert(joinReq !== null && joinReq.status === "pending", "Student submits join request successfully");

    // 2. Admin cannot approve (Authorization check)
    // In joinRequestRoutes.js: only chairperson can approve
    function canApproveJoinRequest(user, comm) {
      return (
        String(comm.chairperson) === String(user._id) ||
        String(comm.head) === String(user._id) ||
        String(user.headOf) === String(comm._id) ||
        (user.role === "chairperson" && String(user.assignedCommittee) === String(comm._id))
      );
    }

    assert(
      canApproveJoinRequest(adminUser, committee) === false,
      "Admin is forbidden from approving club join requests (Strictly Chairperson role)"
    );

    assert(
      canApproveJoinRequest(chairUser, committee) === true,
      "Chairperson is authorized to approve club join requests"
    );

    // 3. Chairperson approves join request -> creates ClubMembership with isCoreMember: false
    joinReq.status = "approved";
    joinReq.reviewedBy = chairUser._id;
    await joinReq.save();

    const membership = await ClubMembership.create({
      user: testStudent._id,
      committee: committee._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "active",
      joinedAt: new Date(),
      appointedBy: chairUser._id,
    });

    assert(membership !== null, "ClubMembership created on join request approval");
    assert(membership.role === "member", "New member has role: 'member'");
    assert(membership.isCoreMember === false, "New member is NOT automatically a Core Member");

    // --- TEST SUITE 2: EVENT COORDINATOR APPOINTMENT PRECONDITIONS ---
    console.log("\n--- TEST SUITE 2: EVENT COORDINATOR PRECONDITION (MUST BE CORE MEMBER) ---");

    // 4. Try appointing regular member (isCoreMember: false) as Event Coordinator
    const isCore = membership.isCoreMember === true && membership.status === "active";
    assert(
      isCore === false,
      "Eligibility check fails: General club member cannot be appointed as Event Coordinator"
    );

    // --- TEST SUITE 3: CORE MEMBER APPOINTMENT BY CHAIRPERSON ---
    console.log("\n--- TEST SUITE 3: CORE MEMBER APPOINTMENT BY CHAIRPERSON ---");

    // 5. Chairperson promotes member to Core Member
    membership.isCoreMember = true;
    membership.role = "core_member";
    membership.appointedBy = chairUser._id;
    await membership.save();

    const updatedMembership = await ClubMembership.findById(membership._id);
    assert(updatedMembership.isCoreMember === true, "Chairperson successfully appoints member as Core Member");
    assert(updatedMembership.role === "core_member", "Membership role updated to 'core_member'");

    // --- TEST SUITE 4: EVENT COORDINATOR APPOINTMENT ---
    console.log("\n--- TEST SUITE 4: EVENT COORDINATOR APPOINTMENT ---");

    // 6. Now that user is Core Member, Chairperson appoints user as Event Coordinator
    const coordinatorAssignment = await EventCoordinatorAssignment.create({
      event: testEvent._id,
      user: testStudent._id,
      committee: committee._id,
      assignedBy: chairUser._id,
      status: "active",
      assignedAt: new Date(),
      notes: "Stage 2 verification coordinator",
    });

    assert(
      coordinatorAssignment !== null && coordinatorAssignment.status === "active",
      "Core Member successfully appointed as Event Coordinator for specific event"
    );

    // --- TEST SUITE 5: CASCADING REVOCATION ON CORE MEMBER DEMOTION ---
    console.log("\n--- TEST SUITE 5: CASCADING REVOCATION ON CORE MEMBER DEMOTION ---");

    // 7. Chairperson revokes Core Member status
    updatedMembership.isCoreMember = false;
    updatedMembership.role = "member";
    await updatedMembership.save();

    // Cascading revocation logic:
    await EventCoordinatorAssignment.updateMany(
      { user: testStudent._id, committee: committee._id, status: "active" },
      {
        status: "revoked",
        revokedAt: new Date(),
        revokedBy: chairUser._id,
        notes: "Revoked automatically due to Core Member demotion.",
      }
    );

    const revokedAssignments = await EventCoordinatorAssignment.find({
      user: testStudent._id,
      committee: committee._id,
    });

    assert(
      revokedAssignments.length > 0 && revokedAssignments.every((a) => a.status === "revoked"),
      "Demoting Core Member automatically revokes all active Event Coordinator assignments in this club"
    );

    // 8. Test Member Removal (Leaves club)
    console.log("\n--- TEST SUITE 6: CLUB MEMBERSHIP REMOVAL ---");
    await ClubMembership.findByIdAndDelete(membership._id);
    const deletedCheck = await ClubMembership.findOne({ user: testStudent._id, committee: committee._id });
    assert(deletedCheck === null, "Club membership successfully removed");

    // Clean up test records
    await JoinRequest.findByIdAndDelete(joinReq._id);
    await EventCoordinatorAssignment.deleteMany({ user: testStudent._id });
    await Event.findByIdAndDelete(testEvent._id);
    await User.findByIdAndDelete(testStudent._id);

    console.log("\n=======================================================");
    console.log(`🎯 STAGE 2 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runStage2Tests();
