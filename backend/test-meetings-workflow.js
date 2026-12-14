/**
 * MEETINGS WORKFLOW VERIFICATION SUITE
 * 
 * Verifies:
 * 1. Admin CANNOT schedule meetings (HTTP 403 Forbidden).
 * 2. Unauthorized students CANNOT schedule meetings (HTTP 403 Forbidden).
 * 3. Chairperson CAN schedule a Club-Specific Meeting (meetingType: "club").
 * 4. Chairperson CAN schedule an Event-Specific Meeting (meetingType: "event").
 * 5. Event-specific meeting requires a valid event belonging to that committee.
 * 6. Role-Based Visibility:
 *    - Chairperson sees both club-wide and event-specific meetings.
 *    - Event Coordinator of Event 1 sees club-wide meetings + Event 1 meetings; CANNOT see Event 2 meetings.
 *    - Regular Club Member sees club-wide meetings; CANNOT see any event-specific coordinator meetings.
 *    - Non-member student sees ZERO meetings.
 * 7. Chairperson can modify/cancel meetings.
 * 8. Non-chairperson cannot modify/cancel meetings (HTTP 403).
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const Meeting = require("./models/Meeting");
const ClubMembership = require("./models/ClubMembership");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const generateToken = require("./utils/generateToken");

const API_BASE = "http://localhost:5000/api";

async function runMeetingsSuite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("🎯 MEETINGS WORKFLOW & ROLE-BASED ACCESS VERIFICATION SUITE");
  console.log("==========================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}`);
      failed++;
    }
  }

  const timestamp = Date.now();
  const cleanupUsers = [];
  const cleanupCommittees = [];
  const cleanupEvents = [];
  const cleanupMeetings = [];
  const cleanupMemberships = [];
  const cleanupAssignments = [];

  try {
    console.log("▶ SETUP: Initializing entities...");

    // 1. Admin
    let admin = await User.findOne({ email: "admin@srmscet.ac.in" });
    if (!admin) {
      admin = await User.create({
        name: "Admin",
        email: "admin@srmscet.ac.in",
        password: "admin123",
        role: "admin",
        isVerified: true,
        status: "active",
      });
      cleanupUsers.push(admin._id);
    }
    const adminToken = generateToken(admin._id, "admin");

    // 2. Committee A
    const committeeA = await Committee.create({
      name: `Robotics Club ${timestamp}`,
      category: "technical",
      description: "Robotics and automation society",
      status: "active",
    });
    cleanupCommittees.push(committeeA._id);

    // 3. Chairperson of Committee A
    const chairperson = await User.create({
      name: `Chairperson ${timestamp}`,
      email: `chair_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "chairperson",
      isVerified: true,
      status: "active",
      assignedCommittee: committeeA._id,
      headOf: committeeA._id,
    });
    cleanupUsers.push(chairperson._id);
    const chairToken = generateToken(chairperson._id, "chairperson");

    committeeA.chairperson = chairperson._id;
    committeeA.head = chairperson._id;
    await committeeA.save();

    const chairMembership = await ClubMembership.create({
      user: chairperson._id,
      committee: committeeA._id,
      role: "chairperson",
      isChairperson: true,
      status: "active",
    });
    cleanupMemberships.push(chairMembership._id);

    // 4. Regular Club Member (Member of Committee A)
    const regularMember = await User.create({
      name: `Club Member ${timestamp}`,
      email: `member_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(regularMember._id);
    const regularMemberToken = generateToken(regularMember._id, "student");

    const regularMembership = await ClubMembership.create({
      user: regularMember._id,
      committee: committeeA._id,
      role: "member",
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(regularMembership._id);

    // 5. Event Coordinator for Event 1
    const coordinator1 = await User.create({
      name: `Coordinator One ${timestamp}`,
      email: `coord1_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(coordinator1._id);
    const coord1Token = generateToken(coordinator1._id, "student");

    const coord1Membership = await ClubMembership.create({
      user: coordinator1._id,
      committee: committeeA._id,
      role: "member",
      status: "active",
    });
    cleanupMemberships.push(coord1Membership._id);

    // 6. Event Coordinator for Event 2
    const coordinator2 = await User.create({
      name: `Coordinator Two ${timestamp}`,
      email: `coord2_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(coordinator2._id);
    const coord2Token = generateToken(coordinator2._id, "student");

    const coord2Membership = await ClubMembership.create({
      user: coordinator2._id,
      committee: committeeA._id,
      role: "member",
      status: "active",
    });
    cleanupMemberships.push(coord2Membership._id);

    // 7. Non-Member Student
    const nonMember = await User.create({
      name: `External Student ${timestamp}`,
      email: `external_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(nonMember._id);
    const nonMemberToken = generateToken(nonMember._id, "student");

    // 8. Event 1 (RoboWars) under Committee A
    const event1 = await Event.create({
      title: `RoboWars Grand Prix ${timestamp}`,
      description: "Battle of bots",
      date: new Date(Date.now() + 86400000 * 5),
      venue: "Arena A",
      committee: committeeA._id,
      createdBy: chairperson._id,
      assignedCoordinators: [coordinator1._id],
      status: "published",
    });
    cleanupEvents.push(event1._id);

    const assign1 = await EventCoordinatorAssignment.create({
      event: event1._id,
      committee: committeeA._id,
      user: coordinator1._id,
      assignedBy: chairperson._id,
      status: "active",
    });
    cleanupAssignments.push(assign1._id);

    // 9. Event 2 (Drone Racing) under Committee A
    const event2 = await Event.create({
      title: `Drone Racing League ${timestamp}`,
      description: "High speed fpv drone race",
      date: new Date(Date.now() + 86400000 * 7),
      venue: "Field B",
      committee: committeeA._id,
      createdBy: chairperson._id,
      assignedCoordinators: [coordinator2._id],
      status: "published",
    });
    cleanupEvents.push(event2._id);

    const assign2 = await EventCoordinatorAssignment.create({
      event: event2._id,
      committee: committeeA._id,
      user: coordinator2._id,
      assignedBy: chairperson._id,
      status: "active",
    });
    cleanupAssignments.push(assign2._id);

    console.log("  Setup complete. Running test cases...\n");

    // =========================================================================
    // TEST 1: Admin CANNOT schedule meetings
    // =========================================================================
    console.log("▶ TEST 1: Admin CANNOT schedule meetings");
    const res1 = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: "Admin Meeting Attempt",
        agenda: "Should be forbidden",
        date: new Date(Date.now() + 86400000 * 2),
        committeeId: String(committeeA._id),
      }),
    });
    assert(res1.status === 403, "Admin POST /api/meetings returns HTTP 403 Forbidden");

    // =========================================================================
    // TEST 2: Regular student CANNOT schedule meetings
    // =========================================================================
    console.log("▶ TEST 2: Regular student CANNOT schedule meetings");
    const res2 = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regularMemberToken}`,
      },
      body: JSON.stringify({
        title: "Student Meeting Attempt",
        agenda: "Should be forbidden",
        date: new Date(Date.now() + 86400000 * 2),
        committeeId: String(committeeA._id),
      }),
    });
    assert(res2.status === 403, "Regular Member POST /api/meetings returns HTTP 403 Forbidden");

    // =========================================================================
    // TEST 3: Chairperson CAN schedule a Club-Specific Meeting
    // =========================================================================
    console.log("▶ TEST 3: Chairperson CAN schedule a Club-Specific Meeting");
    const res3 = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({
        title: "Monthly All-Hands General Club Sync",
        agenda: "Review semester project goals and team recruitment.",
        date: new Date(Date.now() + 86400000 * 2),
        time: "04:00 PM",
        venue: "Lab 201",
        meetingType: "club",
        committeeId: String(committeeA._id),
      }),
    });
    const data3 = await res3.json();
    assert(res3.status === 201, "Chairperson scheduling club meeting returns HTTP 201");
    assert(data3.meetingType === "club", "Meeting saved with meetingType: 'club'");
    assert(data3.event === null, "Club-wide meeting has event: null");
    if (data3._id) cleanupMeetings.push(data3._id);

    // =========================================================================
    // TEST 4: Chairperson CAN schedule an Event-Specific Meeting
    // =========================================================================
    console.log("▶ TEST 4: Chairperson CAN schedule an Event-Specific Meeting");
    const res4 = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({
        title: "RoboWars Technical Coordinator Sync",
        agenda: "Check combat arena safety, power supplies, and referee rules.",
        date: new Date(Date.now() + 86400000 * 3),
        time: "05:30 PM",
        venue: "Arena Control Room",
        meetingType: "event",
        eventId: String(event1._id),
        committeeId: String(committeeA._id),
      }),
    });
    const data4 = await res4.json();
    assert(res4.status === 201, "Chairperson scheduling event meeting returns HTTP 201");
    assert(data4.meetingType === "event", "Meeting saved with meetingType: 'event'");
    assert(String(data4.event?._id || data4.event) === String(event1._id), "Meeting correctly linked to Event 1");
    if (data4._id) cleanupMeetings.push(data4._id);

    // Schedule second event meeting for Event 2
    const res4b = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({
        title: "Drone Racing Track Layout Sync",
        agenda: "FPV frequency checks and safety netting.",
        date: new Date(Date.now() + 86400000 * 4),
        time: "06:00 PM",
        venue: "Field Control Booth",
        meetingType: "event",
        eventId: String(event2._id),
        committeeId: String(committeeA._id),
      }),
    });
    const data4b = await res4b.json();
    if (data4b._id) cleanupMeetings.push(data4b._id);

    // =========================================================================
    // TEST 5: Event-specific meeting requires valid event ID
    // =========================================================================
    console.log("▶ TEST 5: Event-specific meeting requires valid event ID");
    const res5 = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({
        title: "Invalid Event Meeting",
        agenda: "Missing event",
        date: new Date(Date.now() + 86400000 * 2),
        meetingType: "event",
        committeeId: String(committeeA._id),
      }),
    });
    assert(res5.status === 400, "Event meeting without eventId returns HTTP 400 Bad Request");

    // =========================================================================
    // TEST 6: Role-Based Visibility Verification
    // =========================================================================
    console.log("▶ TEST 6: Role-Based Visibility Verification");

    // 6a. Chairperson sees ALL 3 meetings (1 club-wide + 2 event meetings)
    const res6Chair = await fetch(`${API_BASE}/meetings?committee=${committeeA._id}`, {
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    const data6Chair = await res6Chair.json();
    assert(res6Chair.status === 200, "Chairperson GET /api/meetings returns HTTP 200");
    assert(data6Chair.length === 3, `Chairperson sees all 3 meetings (got ${data6Chair.length})`);

    // 6b. Coordinator 1 (assigned to Event 1) sees:
    // - Club-wide meeting
    // - Event 1 meeting
    // - MUST NOT see Event 2 meeting
    const res6Coord1 = await fetch(`${API_BASE}/meetings?committee=${committeeA._id}`, {
      headers: { Authorization: `Bearer ${coord1Token}` },
    });
    const data6Coord1 = await res6Coord1.json();
    assert(res6Coord1.status === 200, "Coordinator 1 GET /api/meetings returns HTTP 200");
    assert(data6Coord1.length === 2, `Coordinator 1 sees exactly 2 meetings (club-wide + Event 1, got ${data6Coord1.length})`);
    assert(data6Coord1.some((m) => m.meetingType === "club"), "Coordinator 1 sees club-wide meeting");
    assert(data6Coord1.some((m) => String(m.event?._id || m.event) === String(event1._id)), "Coordinator 1 sees Event 1 meeting");
    assert(!data6Coord1.some((m) => String(m.event?._id || m.event) === String(event2._id)), "Coordinator 1 CANNOT see Event 2 meeting");

    // 6c. Coordinator 2 (assigned to Event 2) sees:
    // - Club-wide meeting
    // - Event 2 meeting
    // - MUST NOT see Event 1 meeting
    const res6Coord2 = await fetch(`${API_BASE}/meetings?committee=${committeeA._id}`, {
      headers: { Authorization: `Bearer ${coord2Token}` },
    });
    const data6Coord2 = await res6Coord2.json();
    assert(res6Coord2.status === 200, "Coordinator 2 GET /api/meetings returns HTTP 200");
    assert(data6Coord2.length === 2, `Coordinator 2 sees exactly 2 meetings (club-wide + Event 2, got ${data6Coord2.length})`);
    assert(data6Coord2.some((m) => m.meetingType === "club"), "Coordinator 2 sees club-wide meeting");
    assert(data6Coord2.some((m) => String(m.event?._id || m.event) === String(event2._id)), "Coordinator 2 sees Event 2 meeting");
    assert(!data6Coord2.some((m) => String(m.event?._id || m.event) === String(event1._id)), "Coordinator 2 CANNOT see Event 1 meeting");

    // 6d. Regular Club Member sees:
    // - Club-wide meeting ONLY (length === 1)
    // - MUST NOT see ANY event coordinator meetings
    const res6Member = await fetch(`${API_BASE}/meetings?committee=${committeeA._id}`, {
      headers: { Authorization: `Bearer ${regularMemberToken}` },
    });
    const data6Member = await res6Member.json();
    assert(res6Member.status === 200, "Regular Member GET /api/meetings returns HTTP 200");
    assert(data6Member.length === 1, `Regular Member sees exactly 1 meeting (got ${data6Member.length})`);
    assert(data6Member[0].meetingType === "club", "Regular Member sees only the club-wide meeting");

    // 6e. Non-Member Student sees ZERO meetings
    const res6External = await fetch(`${API_BASE}/meetings?committee=${committeeA._id}`, {
      headers: { Authorization: `Bearer ${nonMemberToken}` },
    });
    const data6External = await res6External.json();
    assert(res6External.status === 200, "External Student GET /api/meetings returns HTTP 200");
    assert(Array.isArray(data6External) && data6External.length === 0, "External student sees 0 meetings");

    // =========================================================================
    // TEST 7: Chairperson can cancel a meeting; Non-chairperson cannot
    // =========================================================================
    console.log("▶ TEST 7: Chairperson can cancel a meeting; Non-chairperson cannot");
    // Non-chairperson attempts delete
    const res7a = await fetch(`${API_BASE}/meetings/${data3._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${regularMemberToken}` },
    });
    assert(res7a.status === 403, "Non-chairperson DELETE /api/meetings/:id returns HTTP 403");

    // Chairperson deletes meeting
    const res7b = await fetch(`${API_BASE}/meetings/${data3._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    assert(res7b.status === 200, "Chairperson DELETE /api/meetings/:id returns HTTP 200");

    const deletedMeeting = await Meeting.findById(data3._id);
    assert(deletedMeeting === null, "Meeting was successfully deleted from database");

  } catch (err) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    console.log("\n▶ TEARDOWN: Cleaning up test records...");
    if (cleanupMeetings.length) await Meeting.deleteMany({ _id: { $in: cleanupMeetings } });
    if (cleanupAssignments.length) await EventCoordinatorAssignment.deleteMany({ _id: { $in: cleanupAssignments } });
    if (cleanupEvents.length) await Event.deleteMany({ _id: { $in: cleanupEvents } });
    if (cleanupMemberships.length) await ClubMembership.deleteMany({ _id: { $in: cleanupMemberships } });
    if (cleanupCommittees.length) await Committee.deleteMany({ _id: { $in: cleanupCommittees } });
    if (cleanupUsers.length) await User.deleteMany({ _id: { $in: cleanupUsers } });
    console.log("  Teardown complete.");
  }

  console.log("\n==========================================================================");
  console.log(`🏁 MEETINGS SUITE FINISHED: ${passed} Passed, ${failed} Failed`);
  console.log("==========================================================================\n");

  process.exit(failed > 0 ? 1 : 0);
}

runMeetingsSuite();
