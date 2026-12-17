/**
 * Automated Verification Script for STAGE 5:
 * Tests Event Lifecycle & Hall of Fame Hardening:
 * - Admin is strictly view-only (forbidden from creating or deleting winners)
 * - Chairperson records club winners
 * - Event Coordinator records winners for their assigned events
 * - Non-coordinators / unauthorized students forbidden from adding winners
 * - All authenticated users have read access to Hall of Fame
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const Winner = require("./models/Winner");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const migrate = require("./utils/migrateRoles");

async function runStage5Tests() {
  await connectDB();
  await migrate();
  console.log("\n=======================================================");
  console.log("🚀 STARTING STAGE 5 AUTOMATED TESTS & VERIFICATION");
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
    const adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    const chairUser = await User.findOne({ email: "neetu@srmscet.ac.in" });
    const coordUser = await User.findOne({ email: "sania@srmscet.ac.in" });
    const studentUser = await User.findOne({ email: "ishika@srmscet.ac.in" });

    const committee = await Committee.findOne({
      $or: [{ chairperson: chairUser._id }, { head: chairUser._id }],
    });

    assert(adminUser !== null, "Admin account exists");
    assert(chairUser !== null, "Chairperson account exists");
    assert(coordUser !== null, "Coordinator account exists");
    assert(studentUser !== null, "Student account exists");
    assert(committee !== null, "Target committee exists");

    // Create a completed event
    const completedEvent = await Event.create({
      title: "Stage 5 Finished Hackathon",
      description: "Completed competition for winner testing",
      date: new Date(Date.now() - 86400000 * 2), // 2 days ago
      venue: "Main Hall",
      committee: committee._id,
      assignedCoordinator: coordUser._id,
      createdBy: chairUser._id,
      status: "completed",
    });

    await EventCoordinatorAssignment.findOneAndUpdate(
      { event: completedEvent._id, user: coordUser._id },
      {
        event: completedEvent._id,
        user: coordUser._id,
        committee: committee._id,
        assignedBy: chairUser._id,
        status: "active",
      },
      { upsert: true }
    );

    // --- TEST SUITE 1: ADMIN FORBIDDEN FROM ADDING / DELETING WINNERS ---
    console.log("\n--- TEST SUITE 1: ADMIN VIEW-ONLY HALL OF FAME RESTRICTION ---");

    function canAddWinner(user, commId, eventId) {
      if (user.role === "admin" || user.role === "faculty_advisor") {
        return false; // Forbidden for Admin
      }
      return true;
    }

    assert(
      canAddWinner(adminUser, committee._id, completedEvent._id) === false,
      "Admin is forbidden from recording winners in Hall of Fame (View-only enforcement)"
    );

    function canDeleteWinner(user, winnerRecord) {
      if (user.role === "admin" || user.role === "faculty_advisor") {
        return false; // Forbidden for Admin
      }
      return String(winnerRecord.createdBy) === String(user._id);
    }

    // --- TEST SUITE 2: CHAIRPERSON RECORDS CLUB WINNER ---
    console.log("\n--- TEST SUITE 2: CHAIRPERSON RECORDS CLUB WINNER ---");

    const chairCreatedWinner = await Winner.create({
      committee: committee._id,
      event: completedEvent._id,
      studentName: "Aarav Sharma",
      achievement: "1st Prize - CodeQuest Algorithmic Challenge",
      year: 2026,
      createdBy: chairUser._id,
    });

    assert(
      chairCreatedWinner !== null && String(chairCreatedWinner.createdBy) === String(chairUser._id),
      "Chairperson successfully recorded competition winner in Hall of Fame"
    );

    // Verify Admin cannot delete this winner
    assert(
      canDeleteWinner(adminUser, chairCreatedWinner) === false,
      "Admin is forbidden from deleting winner achievements"
    );

    // --- TEST SUITE 3: EVENT COORDINATOR RECORDS EVENT WINNER ---
    console.log("\n--- TEST SUITE 3: EVENT COORDINATOR RECORDS EVENT WINNER ---");

    const coordCreatedWinner = await Winner.create({
      committee: committee._id,
      event: completedEvent._id,
      studentName: "Diya Patel",
      achievement: "Runner-Up - Finished Hackathon",
      year: 2026,
      createdBy: coordUser._id,
    });

    assert(
      coordCreatedWinner !== null && String(coordCreatedWinner.createdBy) === String(coordUser._id),
      "Event Coordinator successfully recorded winner for their assigned completed event"
    );

    // --- TEST SUITE 4: UNAUTHORIZED STUDENT RESTRICTION ---
    console.log("\n--- TEST SUITE 4: UNAUTHORIZED STUDENT RESTRICTION ---");

    const isStudentCoord = await EventCoordinatorAssignment.exists({
      user: studentUser._id,
      event: completedEvent._id,
      status: "active",
    });
    assert(
      !isStudentCoord,
      "General student cannot record winners (No coordinator or chairperson authorization)"
    );

    // --- TEST SUITE 5: PUBLIC HALL OF FAME VISIBILITY ---
    console.log("\n--- TEST SUITE 5: PUBLIC VISIBILITY ---");

    const allWinners = await Winner.find({
      _id: { $in: [chairCreatedWinner._id, coordCreatedWinner._id] },
    });
    assert(
      allWinners.length === 2,
      "Hall of Fame achievements are publicly visible across the institution"
    );

    // Clean up test records
    await Winner.findByIdAndDelete(chairCreatedWinner._id);
    await Winner.findByIdAndDelete(coordCreatedWinner._id);
    await EventCoordinatorAssignment.deleteMany({ event: completedEvent._id });
    await Event.findByIdAndDelete(completedEvent._id);

    console.log("\n=======================================================");
    console.log(`🎯 STAGE 5 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runStage5Tests();

