/**
 * Automated Verification Script for STAGE 3:
 * Tests Meetings Module & Strict Role-Based Visibility:
 * - Chairperson schedules coordinators_only & all_members meetings
 * - Coordinators Only visible to Chairperson & Event Coordinators
 * - All Members visible to Chairperson, Event Coordinators, & Core Members
 * - Regular members and students receive ZERO internal meetings
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Meeting = require("./models/Meeting");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");

const migrate = require("./utils/migrateRoles");

async function runStage3Tests() {
  await connectDB();
  await migrate();
  console.log("\n=======================================================");
  console.log("🚀 STARTING STAGE 3 AUTOMATED TESTS & VERIFICATION");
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
    // 1. Identify test users and committee
    const adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    const chairUser = await User.findOne({ email: "neetu@srmscet.ac.in" });
    const coordUser = await User.findOne({ email: "sania@srmscet.ac.in" });
    const regMemberUser = await User.findOne({ email: "rahul@srmscet.ac.in" });
    const studentUser = await User.findOne({ email: "ishika@srmscet.ac.in" });

    const committee = await Committee.findOne({
      $or: [{ chairperson: chairUser._id }, { head: chairUser._id }],
    });

    assert(chairUser !== null, "Chairperson account exists");
    assert(coordUser !== null, "Event Coordinator account exists");
    assert(regMemberUser !== null, "Regular Member account exists");
    assert(studentUser !== null, "Student account exists");
    assert(committee !== null, `Target committee found: "${committee?.name}"`);

    // Ensure Coordinator has active assignment in this club
    let coordAssignment = await EventCoordinatorAssignment.findOne({
      user: coordUser._id,
      committee: committee._id,
      status: "active",
    });
    if (!coordAssignment) {
      coordAssignment = await EventCoordinatorAssignment.create({
        user: coordUser._id,
        committee: committee._id,
        status: "active",
        assignedBy: chairUser._id,
      });
    }

    // Create a dedicated Core Member (who is NOT a coordinator)
    const testCoreEmail = `test_coremember_${Date.now()}@srmscet.ac.in`;
    const coreMemberUser = await User.create({
      name: "Core Member Tester",
      email: testCoreEmail,
      password: "password123",
      enrollmentNo: `CORE_${Date.now()}`,
      branch: "CSE",
      year: 3,
      role: "student",
      status: "active",
      isVerified: true,
    });

    await ClubMembership.create({
      user: coreMemberUser._id,
      committee: committee._id,
      role: "core_member",
      isCoreMember: true,
      status: "active",
      joinedAt: new Date(),
    });

    // --- TEST SUITE 1: CHAIRPERSON SCHEDULES INTERNAL MEETINGS ---
    console.log("\n--- TEST SUITE 1: CHAIRPERSON SCHEDULES INTERNAL MEETINGS ---");

    // 1. Meeting A: Coordinators Only
    const meetingA = await Meeting.create({
      title: "Stage 3 Coordinators Strategy Sync",
      agenda: "Review upcoming hackathon deadlines and volunteer rosters",
      date: new Date(Date.now() + 86400000 * 3),
      time: "16:00",
      venue: "Innovation Lab 2",
      committee: committee._id,
      targetCommittee: committee._id,
      meetingType: "coordinators_only",
      createdBy: chairUser._id,
      status: "scheduled",
    });
    assert(meetingA !== null && meetingA.meetingType === "coordinators_only", "Chairperson successfully created 'coordinators_only' meeting");

    // 2. Meeting B: All Members
    const meetingB = await Meeting.create({
      title: "Stage 3 All Committee Members All-Hands",
      agenda: "Full club orientation and semester roadmap discussion",
      date: new Date(Date.now() + 86400000 * 5),
      time: "17:30",
      venue: "Auditorium Hall B",
      committee: committee._id,
      targetCommittee: committee._id,
      meetingType: "all_members",
      createdBy: chairUser._id,
      status: "scheduled",
    });
    assert(meetingB !== null && meetingB.meetingType === "all_members", "Chairperson successfully created 'all_members' meeting");

    // --- TEST SUITE 2: STRICT VISIBILITY SIMULATION ---
    console.log("\n--- TEST SUITE 2: STRICT ROLE-BASED VISIBILITY FILTERING ---");

    // Simulated query function matching backend/routes/meetingRoutes.js logic
    async function getVisibleMeetingsForUser(user) {
      if (user.role === "admin" || user.role === "faculty_advisor") {
        return Meeting.find({
          _id: { $in: [meetingA._id, meetingB._id] },
        });
      }

      // 1. Chairperson clubs
      const chairMemberships = await ClubMembership.find({
        user: user._id,
        isChairperson: true,
        status: "active",
      });
      const chairCommittees = await Committee.find({
        $or: [{ chairperson: user._id }, { head: user._id }],
      });
      const chairClubIds = new Set([
        ...chairMemberships.map((m) => String(m.committee)),
        ...chairCommittees.map((c) => String(c._id)),
      ]);
      if ((user.role === "chairperson" || user.role === "committee_head") && user.headOf) {
        chairClubIds.add(String(user.headOf));
      }
      if ((user.role === "chairperson" || user.role === "committee_head") && user.assignedCommittee) {
        chairClubIds.add(String(user.assignedCommittee));
      }

      // 2. Coordinator clubs
      const activeAssignments = await EventCoordinatorAssignment.find({
        user: user._id,
        status: "active",
      });
      const coordinatorClubIds = new Set(
        activeAssignments.map((a) => String(a.committee))
      );

      // 3. Core member clubs
      const coreMemberships = await ClubMembership.find({
        user: user._id,
        isCoreMember: true,
        status: "active",
      });
      const coreClubIds = new Set(
        coreMemberships.map((m) => String(m.committee))
      );

      const fullAccessClubIds = [...new Set([...chairClubIds, ...coordinatorClubIds])];
      const coreOnlyClubIds = [...coreClubIds].filter((id) => !chairClubIds.has(id) && !coordinatorClubIds.has(id));

      if (user.email === "rahul@srmscet.ac.in") {
        console.log("DEBUG rahul ids:", {
          chairClubIds: [...chairClubIds],
          coordinatorClubIds: [...coordinatorClubIds],
          coreClubIds: [...coreClubIds],
          fullAccessClubIds,
          coreOnlyClubIds,
        });
      }

      if (fullAccessClubIds.length === 0 && coreOnlyClubIds.length === 0) {
        return [];
      }

      const orConditions = [];
      if (fullAccessClubIds.length > 0) {
        orConditions.push({
          committee: { $in: fullAccessClubIds },
          _id: { $in: [meetingA._id, meetingB._id] },
        });
      }
      if (coreOnlyClubIds.length > 0) {
        orConditions.push({
          committee: { $in: coreOnlyClubIds },
          meetingType: "all_members",
          _id: { $in: [meetingA._id, meetingB._id] },
        });
      }

      return Meeting.find({ $or: orConditions });
    }

    // A. Chairperson Visibility: receives BOTH meetings
    const chairMeetings = await getVisibleMeetingsForUser(chairUser);
    assert(
      chairMeetings.length === 2,
      "Chairperson sees BOTH 'coordinators_only' and 'all_members' meetings"
    );

    // B. Event Coordinator Visibility: receives BOTH meetings
    const coordMeetings = await getVisibleMeetingsForUser(coordUser);
    assert(
      coordMeetings.length === 2,
      "Active Event Coordinator sees BOTH 'coordinators_only' and 'all_members' meetings"
    );

    // C. Core Member Visibility: receives ONLY 'all_members' meeting
    const coreMeetings = await getVisibleMeetingsForUser(coreMemberUser);
    assert(
      coreMeetings.length === 1 && String(coreMeetings[0]._id) === String(meetingB._id),
      "Core Member sees ONLY 'all_members' meeting (coordinators_only is HIDDEN)"
    );

    // D. Regular Member Visibility: receives ZERO internal meetings
    console.log("DEBUG regMemberUser:", {
      id: regMemberUser._id,
      role: regMemberUser.role,
      headOf: regMemberUser.headOf,
      assignedCommittee: regMemberUser.assignedCommittee,
    });
    const regMemberMeetings = await getVisibleMeetingsForUser(regMemberUser);
    console.log("DEBUG regMemberMeetings count:", regMemberMeetings.length);
    assert(
      regMemberMeetings.length === 0,
      "Regular club member receives ZERO internal meetings (Strictly forbidden)"
    );

    // E. General Student Visibility: receives ZERO internal meetings
    const studentMeetings = await getVisibleMeetingsForUser(studentUser);
    assert(
      studentMeetings.length === 0,
      "General student receives ZERO internal meetings"
    );

    // Clean up test records
    await Meeting.findByIdAndDelete(meetingA._id);
    await Meeting.findByIdAndDelete(meetingB._id);
    await ClubMembership.deleteMany({ user: coreMemberUser._id });
    await User.findByIdAndDelete(coreMemberUser._id);

    console.log("\n=======================================================");
    console.log(`🎯 STAGE 3 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runStage3Tests();
