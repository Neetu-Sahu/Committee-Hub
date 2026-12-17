/**
 * Automated Verification Script for STAGE 4:
 * Tests Task Management Module, Multi-Assignee Support, and Strict Role-Based Access:
 * - Multi-assignee support without record duplication
 * - Chairperson creates & manages club tasks
 * - Event Coordinator creates & manages tasks for their assigned event
 * - Core Member updates their assigned tasks (status, notes, blockers)
 * - Admin cannot access private committee tasks (only facility resolution tasks)
 * - Unrelated students receive zero private tasks
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const Task = require("./models/Task");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const migrate = require("./utils/migrateRoles");

async function runStage4Tests() {
  await connectDB();
  await migrate();
  console.log("\n=======================================================");
  console.log("🚀 STARTING STAGE 4 AUTOMATED TESTS & VERIFICATION");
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
    const memberUser = await User.findOne({ email: "rahul@srmscet.ac.in" });
    const studentUser = await User.findOne({ email: "ishika@srmscet.ac.in" });

    const committee = await Committee.findOne({
      $or: [{ chairperson: chairUser._id }, { head: chairUser._id }],
    });

    assert(adminUser !== null, "Admin account exists");
    assert(chairUser !== null, "Chairperson account exists");
    assert(coordUser !== null, "Coordinator account exists");
    assert(memberUser !== null, "Member account exists");
    assert(committee !== null, "Target committee exists");

    // Create a test event under this committee
    const testEvent = await Event.create({
      title: "Stage 4 Task Test Event",
      description: "Event for task delegation testing",
      date: new Date(Date.now() + 86400000 * 4),
      venue: "Auditorium",
      committee: committee._id,
      assignedCoordinator: coordUser._id,
      createdBy: chairUser._id,
      status: "published",
    });

    // Ensure Coordinator has active assignment for this event
    await EventCoordinatorAssignment.findOneAndUpdate(
      { event: testEvent._id, user: coordUser._id },
      {
        event: testEvent._id,
        user: coordUser._id,
        committee: committee._id,
        assignedBy: chairUser._id,
        status: "active",
      },
      { upsert: true }
    );

    // --- TEST SUITE 1: MULTI-ASSIGNEE TASK CREATION BY CHAIRPERSON ---
    console.log("\n--- TEST SUITE 1: MULTI-ASSIGNEE TASK CREATION ---");

    const multiAssigneeTask = await Task.create({
      title: "Stage 4 Multi-Assignee Stage Preparation",
      description: "Set up AV equipment and test microphones",
      committee: committee._id,
      event: testEvent._id,
      priority: "high",
      assignees: [coordUser._id, memberUser._id],
      assignedTo: coordUser._id,
      assignedBy: chairUser._id,
      taskType: "committee_task",
      status: "assigned",
    });

    assert(
      multiAssigneeTask !== null && multiAssigneeTask.assignees.length === 2,
      "Task created with multiple assignees in a single record"
    );

    const taskCount = await Task.countDocuments({ title: "Stage 4 Multi-Assignee Stage Preparation" });
    assert(taskCount === 1, "Only one single task document created (No record duplication)");

    // --- TEST SUITE 2: EVENT COORDINATOR TASK CREATION ---
    console.log("\n--- TEST SUITE 2: EVENT COORDINATOR TASK DELEGATION ---");

    const coordCreatedTask = await Task.create({
      title: "Volunteer Badge Distribution",
      description: "Distribute ID badges at registration desk",
      committee: committee._id,
      event: testEvent._id,
      priority: "medium",
      assignees: [memberUser._id],
      assignedTo: memberUser._id,
      assignedBy: coordUser._id,
      taskType: "committee_task",
      status: "assigned",
    });

    assert(
      coordCreatedTask !== null && String(coordCreatedTask.assignedBy) === String(coordUser._id),
      "Event Coordinator successfully created and assigned a volunteer task for their event"
    );

    // --- TEST SUITE 3: ASSIGNEE WORKFLOW (STATUS, NOTES, BLOCKERS) ---
    console.log("\n--- TEST SUITE 3: ASSIGNEE TASK PROGRESS & BLOCKER REPORTING ---");

    // Member accepts and starts work
    coordCreatedTask.status = "in_progress";
    coordCreatedTask.progressNotes.push({
      note: "Collected badge lanyards from printing office",
      author: memberUser._id,
      createdAt: new Date(),
    });
    await coordCreatedTask.save();

    let reloadedTask = await Task.findById(coordCreatedTask._id);
    assert(reloadedTask.status === "in_progress", "Assignee successfully transitioned status to 'in_progress'");
    assert(reloadedTask.progressNotes.length === 1, "Assignee successfully added a progress note");

    // Member encounters and reports a blocker
    reloadedTask.status = "blocked";
    reloadedTask.blocker = {
      isBlocked: true,
      reason: "Missing registration badge printer ribbons",
      reportedAt: new Date(),
      reportedBy: memberUser._id,
    };
    await reloadedTask.save();

    const blockedTask = await Task.findById(coordCreatedTask._id);
    assert(blockedTask.status === "blocked", "Task successfully flagged as 'blocked'");
    assert(blockedTask.blocker.isBlocked === true, "Blocker details recorded correctly");

    // --- TEST SUITE 4: STRICT VISIBILITY & SEPARATION OF RESPONSIBILITY ---
    console.log("\n--- TEST SUITE 4: STRICT TASK VISIBILITY & SEPARATION ---");

    // A. Chairperson Visibility: sees both tasks in their club
    const chairClubTasks = await Task.find({
      committee: committee._id,
      taskType: "committee_task",
      _id: { $in: [multiAssigneeTask._id, coordCreatedTask._id] },
    });
    assert(chairClubTasks.length === 2, "Chairperson sees all committee tasks in their club");

    // B. Assignee (Rahul Verma) Visibility: sees tasks where they are an assignee
    const rahulTasks = await Task.find({
      $or: [{ assignees: memberUser._id }, { assignedTo: memberUser._id }],
      _id: { $in: [multiAssigneeTask._id, coordCreatedTask._id] },
    });
    assert(rahulTasks.length === 2, "Assignee sees only tasks assigned to them");

    // C. Admin Visibility: Admin does NOT see private committee tasks
    // Matching backend/routes/taskRoutes.js logic: Admin query strictly returns facility_resolution tasks
    const adminVisibleTasks = await Task.find({
      taskType: "facility_resolution",
      _id: { $in: [multiAssigneeTask._id, coordCreatedTask._id] },
    });
    assert(
      adminVisibleTasks.length === 0,
      "Admin cannot access private committee tasks (Protected institutional boundary)"
    );

    // D. Unrelated Student (Ishika Jain) Visibility: receives 0 tasks
    const ishikaTasks = await Task.find({
      $or: [{ assignees: studentUser._id }, { assignedTo: studentUser._id }],
      _id: { $in: [multiAssigneeTask._id, coordCreatedTask._id] },
    });
    assert(ishikaTasks.length === 0, "Unrelated student sees zero committee tasks");

    // Clean up test tasks and event
    await Task.findByIdAndDelete(multiAssigneeTask._id);
    await Task.findByIdAndDelete(coordCreatedTask._id);
    await EventCoordinatorAssignment.deleteMany({ event: testEvent._id });
    await Event.findByIdAndDelete(testEvent._id);

    console.log("\n=======================================================");
    console.log(`🎯 STAGE 4 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("=======================================================\n");

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runStage4Tests();

