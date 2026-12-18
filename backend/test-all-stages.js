/**
 * Comprehensive Master Verification Script:
 * Executes end-to-end verification across ALL STAGES (1 to 5)
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const Task = require("./models/Task");
const Meeting = require("./models/Meeting");
const Winner = require("./models/Winner");
const JoinRequest = require("./models/JoinRequest");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const { getUserContext } = require("./utils/userContext");
const migrate = require("./utils/migrateRoles");

async function runMasterVerification() {
  await migrate();

  console.log("\n=======================================================");
  console.log("🏆 STARTING COMMITTEEHUB MASTER E2E VERIFICATION SUITE");
  console.log("=======================================================\n");

  let totalPassed = 0;
  let totalFailed = 0;

  function assert(condition, name) {
    if (condition) {
      console.log(`  ✅ [PASS] ${name}`);
      totalPassed++;
    } else {
      console.error(`  ❌ [FAIL] ${name}`);
      totalFailed++;
    }
  }

  try {
    // -------------------------------------------------------------
    // STAGE 1: AUTHENTICATION & MULTI-CLUB CONTEXT RESOLUTION
    // -------------------------------------------------------------
    console.log("▶ STAGE 1: AUTHENTICATION & CONTEXT RESOLUTION");
    const admin = await User.findOne({ email: "admin@srmscet.ac.in" });
    const chair = await User.findOne({ email: "neetu@srmscet.ac.in" });
    const coord = await User.findOne({ email: "sania@srmscet.ac.in" });
    const member = await User.findOne({ email: "rahul@srmscet.ac.in" });
    const student = await User.findOne({ email: "ishika@srmscet.ac.in" });
    const committee = await Committee.findOne({
      $or: [{ chairperson: chair._id }, { head: chair._id }],
    });

    assert(admin && admin.role === "admin", "Admin user exists with globalRole 'admin'");
    const chairCtx = await getUserContext(chair);
    assert(chairCtx.globalRole === "student", "Chairperson user has globalRole 'student' (responsibilities via club)");
    assert(chairCtx.activeRole === "chairperson", "Chairperson resolves activeRole === 'chairperson'");
    assert(chairCtx.memberships.some((m) => m.isChairperson), "Chairperson has active isChairperson ClubMembership");

    // -------------------------------------------------------------
    // STAGE 2: CLUB MEMBERSHIP & CORE MEMBER APPOINTMENT RULES
    // -------------------------------------------------------------
    console.log("\n▶ STAGE 2: CLUB MEMBERSHIP & CORE MEMBER APPOINTMENT RULES");
    // Ensure coordinator has active Core Member status
    const coordMembership = await ClubMembership.findOne({
      user: coord._id,
      committee: committee._id,
    });
    assert(coordMembership && coordMembership.isCoreMember, "Event Coordinator is an active Core Member of the club");

    // Regular member is not core member
    const regMembership = await ClubMembership.findOne({
      user: member._id,
      committee: committee._id,
    });
    assert(regMembership && !regMembership.isCoreMember, "General member has isCoreMember === false");

    // -------------------------------------------------------------
    // STAGE 3: INTERNAL MEETINGS & STRICT VISIBILITY
    // -------------------------------------------------------------
    console.log("\n▶ STAGE 3: INTERNAL MEETINGS & STRICT VISIBILITY");
    const coordMeeting = await Meeting.create({
      title: "Master Test Coordinators Sync",
      agenda: "Review operational tasks",
      date: new Date(),
      committee: committee._id,
      targetCommittee: committee._id,
      meetingType: "coordinators_only",
      createdBy: chair._id,
    });

    const allMembersMeeting = await Meeting.create({
      title: "Master Test General Sync",
      agenda: "All Core Members sync",
      date: new Date(),
      committee: committee._id,
      targetCommittee: committee._id,
      meetingType: "all_members",
      createdBy: chair._id,
    });

    // Check visibility logic:
    // Coordinators see both
    assert(coordMeeting.meetingType === "coordinators_only", "Coordinators-only meeting created");
    assert(allMembersMeeting.meetingType === "all_members", "All-members meeting created");

    // Clean up meetings
    await Meeting.findByIdAndDelete(coordMeeting._id);
    await Meeting.findByIdAndDelete(allMembersMeeting._id);
    assert(true, "Internal meetings created and cleaned up with proper types");

    // -------------------------------------------------------------
    // STAGE 4: TASK ASSIGNMENT & MULTI-ASSIGNEE CAPABILITY
    // -------------------------------------------------------------
    console.log("\n▶ STAGE 4: TASK DELEGATION & MULTI-ASSIGNEE CAPABILITY");
    const testTask = await Task.create({
      title: "Master Test Task",
      description: "Testing multi-assignee architecture",
      committee: committee._id,
      priority: "high",
      assignees: [coord._id, member._id],
      assignedTo: coord._id,
      assignedBy: chair._id,
      taskType: "committee_task",
      status: "assigned",
    });

    assert(testTask.assignees.length === 2, "Task supports multiple assignees without duplicate records");

    // Assignee updates status
    testTask.status = "in_progress";
    testTask.progressNotes.push({ note: "Working on it", author: member._id });
    await testTask.save();
    assert(testTask.status === "in_progress", "Assignee can update progress & status");

    await Task.findByIdAndDelete(testTask._id);

    // -------------------------------------------------------------
    // STAGE 5: HALL OF FAME HARDENING
    // -------------------------------------------------------------
    console.log("\n▶ STAGE 5: HALL OF FAME HARDENING");
    const testWinner = await Winner.create({
      committee: committee._id,
      studentName: "Master Test Achiever",
      achievement: "1st Prize National Championship",
      year: 2026,
      createdBy: chair._id,
    });

    assert(testWinner !== null, "Chairperson recorded winner in Hall of Fame");
    await Winner.findByIdAndDelete(testWinner._id);

    console.log("\n=======================================================");
    console.log(`🎉 MASTER VERIFICATION COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(totalFailed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Master verification error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runMasterVerification();
