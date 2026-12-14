/**
 * STAGE 2: EVENT COORDINATOR ASSIGNMENT AND ELIGIBILITY TEST SUITE
 * 
 * Verifies all 20 required scenarios:
 *  1. Create event without coordinators
 *  2. Create event with eligible General Member
 *  3. Create event with eligible Core Member
 *  4. Create event with multiple eligible members
 *  5. Active General Member accepted post-creation
 *  6. Active Core Member accepted post-creation
 *  7. Pending applicant rejected with HTTP 400
 *  8. Inactive or rejected member rejected with HTTP 400
 *  9. Unregistered email or non-existent user rejected with HTTP 400
 * 10. Member of another committee (without membership in this committee) rejected
 * 11. Chairperson assigns coordinator after event creation
 * 12. Duplicate assignment rejected / prevented (HTTP 400)
 * 13. Chairperson removes assigned coordinator
 * 14. Removing assignment does not affect member's other event assignments
 * 15. Chairperson from another committee cannot manage event (HTTP 403)
 * 16. Event Coordinator cannot appoint another coordinator (HTTP 403)
 * 17. Event Coordinator cannot access unrelated committee management endpoints
 * 18. User retains independent responsibilities across multiple committees
 * 19. userContext.js resolves all applicable active assignments correctly
 * 20. Existing event registration, attendance, and OTP login remain working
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
const generateToken = require("./utils/generateToken");
const { getUserContext } = require("./utils/userContext");

const API_BASE = "http://localhost:5000/api";

async function runStage2CoordinatorsSuite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("⭐ STAGE 2: EVENT COORDINATOR ASSIGNMENT & ELIGIBILITY VERIFICATION SUITE");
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
  const cleanupMemberships = [];
  const cleanupAssignments = [];

  try {
    // -------------------------------------------------------------------------
    // SETUP: Users, Committees, Memberships, and Tokens
    // -------------------------------------------------------------------------
    console.log("▶ SETUP: Initializing test environment & actors...");

    // 1. Admin
    let admin = await User.findOne({ email: "admin@srmscet.ac.in" });
    if (!admin) {
      admin = await User.create({
        name: "Admin User",
        email: "admin@srmscet.ac.in",
        password: "AdminPassword123!",
        role: "admin",
        isVerified: true,
        status: "active",
      });
      cleanupUsers.push(admin._id);
    }
    const adminToken = generateToken(admin._id, "admin");

    // 2. Chairperson for Committee A
    const chairUserA = await User.create({
      name: `Chairperson Alpha ${timestamp}`,
      email: `chair_a_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "chairperson",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(chairUserA._id);
    const chairAToken = generateToken(chairUserA._id, "chairperson");

    // 3. Chairperson for Committee B (External)
    const chairUserB = await User.create({
      name: `Chairperson Beta ${timestamp}`,
      email: `chair_b_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "chairperson",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(chairUserB._id);
    const chairBToken = generateToken(chairUserB._id, "chairperson");

    // 4. Eligible General Member for Committee A
    const generalMemberA = await User.create({
      name: `General Member A ${timestamp}`,
      email: `gen_mem_a_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "CSE",
      year: 2,
    });
    cleanupUsers.push(generalMemberA._id);
    const generalMemberAToken = generateToken(generalMemberA._id, "student");

    // 5. Eligible Core Member for Committee A
    const coreMemberA = await User.create({
      name: `Core Member A ${timestamp}`,
      email: `core_mem_a_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "IT",
      year: 3,
    });
    cleanupUsers.push(coreMemberA._id);
    const coreMemberAToken = generateToken(coreMemberA._id, "student");

    // 6. Another Eligible General Member for Committee A
    const generalMemberA2 = await User.create({
      name: `General Member A2 ${timestamp}`,
      email: `gen_mem_a2_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "ME",
      year: 2,
    });
    cleanupUsers.push(generalMemberA2._id);
    const generalMemberA2Token = generateToken(generalMemberA2._id, "student");

    // 7. Another Eligible Core Member for Committee A
    const coreMemberA2 = await User.create({
      name: `Core Member A2 ${timestamp}`,
      email: `core_mem_a2_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "EC",
      year: 4,
    });
    cleanupUsers.push(coreMemberA2._id);
    const coreMemberA2Token = generateToken(coreMemberA2._id, "student");

    // 8. Pending applicant (in Committee A)
    const pendingStudent = await User.create({
      name: `Pending Student ${timestamp}`,
      email: `pending_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(pendingStudent._id);
    const pendingStudentToken = generateToken(pendingStudent._id, "student");

    // 9. Rejected / Inactive applicant
    const rejectedStudent = await User.create({
      name: `Rejected Student ${timestamp}`,
      email: `rejected_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(rejectedStudent._id);

    // 10. Member of Committee B ONLY (External Member)
    const otherClubMember = await User.create({
      name: `Other Club Member ${timestamp}`,
      email: `other_club_mem_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(otherClubMember._id);

    // 11. Regular Student (Unassigned to any committee)
    const regularStudent = await User.create({
      name: `Regular Student ${timestamp}`,
      email: `regular_student_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(regularStudent._id);
    const regularStudentToken = generateToken(regularStudent._id, "student");

    // Committees
    const commA = await Committee.create({
      name: `Tech Robotics Club ${timestamp}`,
      category: "technical",
      description: "Robotics and Automation Club",
      chairperson: chairUserA._id,
      head: chairUserA._id,
      members: [chairUserA._id, generalMemberA._id, coreMemberA._id, generalMemberA2._id, coreMemberA2._id],
    });
    cleanupCommittees.push(commA._id);

    const commB = await Committee.create({
      name: `Cultural Music Club ${timestamp}`,
      category: "cultural",
      description: "Music and Performing Arts",
      chairperson: chairUserB._id,
      head: chairUserB._id,
      members: [chairUserB._id, otherClubMember._id],
    });
    cleanupCommittees.push(commB._id);

    // Update Chairpersons' assignedCommittee
    chairUserA.assignedCommittee = commA._id;
    chairUserA.headOf = commA._id;
    await chairUserA.save();

    chairUserB.assignedCommittee = commB._id;
    chairUserB.headOf = commB._id;
    await chairUserB.save();

    // Create Club Memberships
    // Chair A membership
    const memChairA = await ClubMembership.create({
      user: chairUserA._id,
      committee: commA._id,
      role: "chairperson",
      isChairperson: true,
      isCoreMember: false,
      status: "active",
    });
    cleanupMemberships.push(memChairA._id);

    // Chair B membership
    const memChairB = await ClubMembership.create({
      user: chairUserB._id,
      committee: commB._id,
      role: "chairperson",
      isChairperson: true,
      isCoreMember: false,
      status: "active",
    });
    cleanupMemberships.push(memChairB._id);

    // General Member A (active member, role: 'member', isCoreMember: false)
    const memGenA = await ClubMembership.create({
      user: generalMemberA._id,
      committee: commA._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(memGenA._id);

    // Core Member A (active member, role: 'core_member', isCoreMember: true)
    const memCoreA = await ClubMembership.create({
      user: coreMemberA._id,
      committee: commA._id,
      role: "core_member",
      isCoreMember: true,
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(memCoreA._id);

    // General Member A2
    const memGenA2 = await ClubMembership.create({
      user: generalMemberA2._id,
      committee: commA._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(memGenA2._id);

    // Core Member A2
    const memCoreA2 = await ClubMembership.create({
      user: coreMemberA2._id,
      committee: commA._id,
      role: "core_member",
      isCoreMember: true,
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(memCoreA2._id);

    // Pending member
    const memPending = await ClubMembership.create({
      user: pendingStudent._id,
      committee: commA._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "pending",
    });
    cleanupMemberships.push(memPending._id);

    // Rejected member
    const memRejected = await ClubMembership.create({
      user: rejectedStudent._id,
      committee: commA._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "rejected",
    });
    cleanupMemberships.push(memRejected._id);

    // Other club member (active in commB, NOT commA)
    const memOtherClub = await ClubMembership.create({
      user: otherClubMember._id,
      committee: commB._id,
      role: "member",
      isCoreMember: false,
      isChairperson: false,
      status: "active",
    });
    cleanupMemberships.push(memOtherClub._id);

    console.log("  Setup complete. Running test cases...\n");

    // =========================================================================
    // SCENARIO 1: Create event without coordinators
    // =========================================================================
    console.log("▶ SCENARIO 1: Create event without coordinators");
    const res1 = await fetch(`${API_BASE}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({
        title: `RoboWars Solo ${timestamp}`,
        description: "Event with no coordinators assigned at creation",
        date: new Date(Date.now() + 86400000 * 5),
        venue: "Hall A",
        committeeId: commA._id,
        coordinatorIds: [],
      }),
    });
    const data1 = await res1.json();
    assert(res1.status === 201, `Status is 201 Created (got ${res1.status})`);
    assert(data1._id && data1.assignedCoordinators?.length === 0, "Event created with empty assignedCoordinators array");
    if (data1._id) cleanupEvents.push(data1._id);

    // =========================================================================
    // SCENARIO 2: Create event with eligible General Member
    // =========================================================================
    console.log("\n▶ SCENARIO 2: Create event with eligible General Member");
    const res2 = await fetch(`${API_BASE}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({
        title: `RoboExpo GenMember ${timestamp}`,
        description: "Event with active General Member assigned as coordinator",
        date: new Date(Date.now() + 86400000 * 6),
        venue: "Hall B",
        committeeId: commA._id,
        coordinatorIds: [generalMemberA._id],
      }),
    });
    const data2 = await res2.json();
    assert(res2.status === 201, `Status is 201 Created (got ${res2.status})`);
    assert(
      data2.assignedCoordinators?.some((c) => String(c._id || c) === String(generalMemberA._id)),
      "Event includes General Member in assignedCoordinators"
    );
    const assign2 = await EventCoordinatorAssignment.findOne({
      event: data2._id,
      user: generalMemberA._id,
      status: "active",
    });
    assert(assign2 !== null, "Active EventCoordinatorAssignment record created for General Member");
    if (data2._id) cleanupEvents.push(data2._id);

    // =========================================================================
    // SCENARIO 3: Create event with eligible Core Member
    // =========================================================================
    console.log("\n▶ SCENARIO 3: Create event with eligible Core Member");
    const res3 = await fetch(`${API_BASE}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({
        title: `RoboRace CoreMember ${timestamp}`,
        description: "Event with active Core Member assigned as coordinator",
        date: new Date(Date.now() + 86400000 * 7),
        venue: "Hall C",
        committeeId: commA._id,
        coordinatorIds: [coreMemberA._id],
      }),
    });
    const data3 = await res3.json();
    assert(res3.status === 201, `Status is 201 Created (got ${res3.status})`);
    assert(
      data3.assignedCoordinators?.some((c) => String(c._id || c) === String(coreMemberA._id)),
      "Event includes Core Member in assignedCoordinators"
    );
    const assign3 = await EventCoordinatorAssignment.findOne({
      event: data3._id,
      user: coreMemberA._id,
      status: "active",
    });
    assert(assign3 !== null, "Active EventCoordinatorAssignment record created for Core Member");
    if (data3._id) cleanupEvents.push(data3._id);

    // =========================================================================
    // SCENARIO 4: Create event with multiple eligible members
    // =========================================================================
    console.log("\n▶ SCENARIO 4: Create event with multiple eligible members (Core + General)");
    const res4 = await fetch(`${API_BASE}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({
        title: `MultiCoord Summit ${timestamp}`,
        description: "Event with both General Member and Core Member assigned simultaneously",
        date: new Date(Date.now() + 86400000 * 8),
        venue: "Auditorium Main",
        committeeId: commA._id,
        coordinatorIds: [generalMemberA._id, coreMemberA._id],
      }),
    });
    const data4 = await res4.json();
    assert(res4.status === 201, `Status is 201 Created (got ${res4.status})`);
    assert(data4.assignedCoordinators?.length === 2, `Event assignedCoordinators count is 2 (got ${data4.assignedCoordinators?.length})`);
    const assignCount4 = await EventCoordinatorAssignment.countDocuments({
      event: data4._id,
      status: "active",
    });
    assert(assignCount4 === 2, `Database has 2 active EventCoordinatorAssignment records for this event`);
    if (data4._id) cleanupEvents.push(data4._id);

    // Create a base event for post-creation operations
    const baseEvent = await Event.create({
      title: `Operations Base Event ${timestamp}`,
      description: "Base event for post-creation coordinator assignments",
      date: new Date(Date.now() + 86400000 * 10),
      venue: "Lab 4",
      committee: commA._id,
      createdBy: chairUserA._id,
      assignedCoordinators: [],
      status: "published",
    });
    cleanupEvents.push(baseEvent._id);

    // =========================================================================
    // SCENARIO 5: Active General Member accepted post-creation
    // =========================================================================
    console.log("\n▶ SCENARIO 5: Active General Member accepted post-creation");
    const res5 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: generalMemberA2._id }),
    });
    const data5 = await res5.json();
    assert(res5.status === 200 || res5.status === 201, `POST coordinator returns 200/201 (got ${res5.status})`);
    const assign5 = await EventCoordinatorAssignment.findOne({
      event: baseEvent._id,
      user: generalMemberA2._id,
      status: "active",
    });
    assert(assign5 !== null, "Active assignment persisted for General Member A2");

    // =========================================================================
    // SCENARIO 6: Active Core Member accepted post-creation
    // =========================================================================
    console.log("\n▶ SCENARIO 6: Active Core Member accepted post-creation");
    const res6 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: coreMemberA2._id }),
    });
    const data6 = await res6.json();
    assert(res6.status === 200 || res6.status === 201, `POST coordinator returns 200/201 (got ${res6.status})`);
    const assign6 = await EventCoordinatorAssignment.findOne({
      event: baseEvent._id,
      user: coreMemberA2._id,
      status: "active",
    });
    assert(assign6 !== null, "Active assignment persisted for Core Member A2");

    // =========================================================================
    // SCENARIO 7: Pending applicant rejected with HTTP 400
    // =========================================================================
    console.log("\n▶ SCENARIO 7: Pending applicant rejected with HTTP 400");
    const res7 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: pendingStudent._id }),
    });
    const data7 = await res7.json();
    assert(res7.status === 400, `Pending applicant rejected with HTTP 400 (got ${res7.status})`);
    assert(
      data7.message && /active|eligible/i.test(data7.message),
      `Error explains active membership required: "${data7.message}"`
    );

    // =========================================================================
    // SCENARIO 8: Inactive or rejected member rejected with HTTP 400
    // =========================================================================
    console.log("\n▶ SCENARIO 8: Inactive or rejected member rejected with HTTP 400");
    const res8 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: rejectedStudent._id }),
    });
    const data8 = await res8.json();
    assert(res8.status === 400, `Rejected/inactive member rejected with HTTP 400 (got ${res8.status})`);

    // =========================================================================
    // SCENARIO 9: Unregistered email or non-existent user rejected with HTTP 400
    // =========================================================================
    console.log("\n▶ SCENARIO 9: Unregistered email or non-existent user rejected with HTTP 400");
    const fakeUserId = new mongoose.Types.ObjectId();
    const res9 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: fakeUserId }),
    });
    const data9 = await res9.json();
    assert(res9.status === 400 || res9.status === 404, `Non-existent user rejected with HTTP 400/404 (got ${res9.status})`);

    // Also test non-existent user during event creation
    const res9b = await fetch(`${API_BASE}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({
        title: `Invalid Coord Event ${timestamp}`,
        date: new Date(Date.now() + 86400000 * 9),
        committeeId: commA._id,
        coordinatorIds: [fakeUserId],
      }),
    });
    assert(res9b.status === 400, `Creation with non-existent coordinator rejected with HTTP 400 (got ${res9b.status})`);

    // =========================================================================
    // SCENARIO 10: Member of another committee (without membership here) rejected
    // =========================================================================
    console.log("\n▶ SCENARIO 10: Member of another committee rejected (HTTP 400)");
    const res10 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: otherClubMember._id }),
    });
    const data10 = await res10.json();
    assert(res10.status === 400, `Member of external club rejected with HTTP 400 (got ${res10.status})`);
    assert(
      /active|eligible|not an active member/i.test(data10.message || ""),
      `Clear error on external club member: "${data10.message}"`
    );

    // =========================================================================
    // SCENARIO 11: Chairperson assigns coordinator after event creation
    // =========================================================================
    console.log("\n▶ SCENARIO 11: Chairperson assigns coordinator after event creation");
    // Verify baseEvent now reflects coordinators assigned in Scenario 5 & 6
    const updatedBaseEvent = await Event.findById(baseEvent._id);
    assert(
      updatedBaseEvent.assignedCoordinators.some((c) => String(c) === String(generalMemberA2._id)),
      "baseEvent.assignedCoordinators contains generalMemberA2"
    );
    assert(
      updatedBaseEvent.assignedCoordinators.some((c) => String(c) === String(coreMemberA2._id)),
      "baseEvent.assignedCoordinators contains coreMemberA2"
    );

    // Also check GET /api/events/:id/coordinators
    const res11 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      headers: { Authorization: `Bearer ${chairAToken}` },
    });
    const list11 = await res11.json();
    assert(res11.status === 200, `GET /api/events/:id/coordinators returns 200 (got ${res11.status})`);
    assert(list11.length >= 2, `Coordinators list contains at least 2 active assignments (got ${list11.length})`);

    // =========================================================================
    // SCENARIO 12: Duplicate assignment rejected / prevented
    // =========================================================================
    console.log("\n▶ SCENARIO 12: Duplicate assignment rejected (HTTP 400)");
    const res12 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairAToken}`,
      },
      body: JSON.stringify({ userId: generalMemberA2._id }),
    });
    const data12 = await res12.json();
    assert(res12.status === 400, `Duplicate assignment rejected with HTTP 400 (got ${res12.status})`);
    assert(
      /already/i.test(data12.message || ""),
      `Duplicate message specifies already assigned: "${data12.message}"`
    );

    // =========================================================================
    // SCENARIO 13: Chairperson removes assigned coordinator
    // =========================================================================
    console.log("\n▶ SCENARIO 13: Chairperson removes assigned coordinator");
    const res13 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators/${generalMemberA2._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${chairAToken}` },
    });
    const data13 = await res13.json();
    assert(res13.status === 200, `DELETE coordinator returns 200 (got ${res13.status})`);
    const revokedAssign13 = await EventCoordinatorAssignment.findOne({
      event: baseEvent._id,
      user: generalMemberA2._id,
    });
    assert(revokedAssign13.status === "revoked", "Assignment record status updated to 'revoked'");
    const refreshedBaseEvent = await Event.findById(baseEvent._id);
    assert(
      !refreshedBaseEvent.assignedCoordinators.some((c) => String(c) === String(generalMemberA2._id)),
      "User removed from event.assignedCoordinators"
    );

    // =========================================================================
    // SCENARIO 14: Removing assignment does not affect member's other event assignments
    // =========================================================================
    console.log("\n▶ SCENARIO 14: Removal does not affect member's other event assignments");
    // Assign coreMemberA to event 2 and event 3
    const secondEvent = await Event.create({
      title: `Parallel Event 2 ${timestamp}`,
      description: "Testing non-interference across events",
      date: new Date(Date.now() + 86400000 * 12),
      venue: "Hall X",
      committee: commA._id,
      createdBy: chairUserA._id,
      assignedCoordinators: [coreMemberA._id],
      status: "published",
    });
    cleanupEvents.push(secondEvent._id);

    const assignEv2 = await EventCoordinatorAssignment.create({
      event: secondEvent._id,
      user: coreMemberA._id,
      committee: commA._id,
      assignedBy: chairUserA._id,
      status: "active",
      designation: "Event Coordinator",
    });

    const thirdEvent = await Event.create({
      title: `Parallel Event 3 ${timestamp}`,
      description: "Testing non-interference across events",
      date: new Date(Date.now() + 86400000 * 13),
      venue: "Hall Y",
      committee: commA._id,
      createdBy: chairUserA._id,
      assignedCoordinators: [coreMemberA._id],
      status: "published",
    });
    cleanupEvents.push(thirdEvent._id);

    const assignEv3 = await EventCoordinatorAssignment.create({
      event: thirdEvent._id,
      user: coreMemberA._id,
      committee: commA._id,
      assignedBy: chairUserA._id,
      status: "active",
      designation: "Event Coordinator",
    });

    // Chairperson removes coreMemberA from secondEvent ONLY
    const res14 = await fetch(`${API_BASE}/events/${secondEvent._id}/coordinators/${coreMemberA._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${chairAToken}` },
    });
    assert(res14.status === 200, `Revoked from Event 2 with status 200 (got ${res14.status})`);

    // Verify Event 3 assignment is still active!
    const assignEv3Check = await EventCoordinatorAssignment.findById(assignEv3._id);
    assert(assignEv3Check.status === "active", "Event 3 assignment remains active after Event 2 revocation");

    // Verify member's club membership is completely unaffected
    const memberCheck14 = await ClubMembership.findOne({ user: coreMemberA._id, committee: commA._id });
    assert(memberCheck14.status === "active", "Member's ClubMembership remains active");

    // =========================================================================
    // SCENARIO 15: Chairperson from another committee cannot manage event (HTTP 403)
    // =========================================================================
    console.log("\n▶ SCENARIO 15: External Chairperson cannot manage event (HTTP 403)");
    const res15Post = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairBToken}`, // Chairperson of commB
      },
      body: JSON.stringify({ userId: generalMemberA._id }),
    });
    assert(res15Post.status === 403, `External Chairperson POST rejected with HTTP 403 (got ${res15Post.status})`);

    const res15Delete = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators/${coreMemberA2._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${chairBToken}` },
    });
    assert(res15Delete.status === 403, `External Chairperson DELETE rejected with HTTP 403 (got ${res15Delete.status})`);

    // =========================================================================
    // SCENARIO 16: Event Coordinator cannot appoint another coordinator (HTTP 403)
    // =========================================================================
    console.log("\n▶ SCENARIO 16: Event Coordinator cannot appoint another coordinator (HTTP 403)");
    // coreMemberA2 is currently an active coordinator of baseEvent
    const res16 = await fetch(`${API_BASE}/events/${baseEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coreMemberA2Token}`,
      },
      body: JSON.stringify({ userId: generalMemberA._id }),
    });
    assert(res16.status === 403, `Event Coordinator appointment attempt rejected with HTTP 403 (got ${res16.status})`);

    // =========================================================================
    // SCENARIO 17: Event Coordinator cannot access unrelated committee management endpoints
    // =========================================================================
    console.log("\n▶ SCENARIO 17: Event Coordinator cannot access committee admin endpoints");
    const res17DeleteComm = await fetch(`${API_BASE}/committees/${commA._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${coreMemberA2Token}` },
    });
    assert(res17DeleteComm.status === 403, `Coordinator cannot delete committee (got ${res17DeleteComm.status})`);

    const res17CoreAppoint = await fetch(`${API_BASE}/committees/${commA._id}/core-members`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coreMemberA2Token}`,
      },
      body: JSON.stringify({ userId: generalMemberA._id }),
    });
    assert(res17CoreAppoint.status === 403, `Coordinator cannot appoint core members (got ${res17CoreAppoint.status})`);

    // =========================================================================
    // SCENARIO 18: User retains independent responsibilities across multiple committees
    // =========================================================================
    console.log("\n▶ SCENARIO 18: User retains independent responsibilities across multiple committees");
    // Make generalMemberA also an active Core Member in Committee B
    const multiMemberB = await ClubMembership.create({
      user: generalMemberA._id,
      committee: commB._id,
      role: "core_member",
      isCoreMember: true,
      status: "active",
    });
    cleanupMemberships.push(multiMemberB._id);

    const userMemberships = await ClubMembership.find({
      user: generalMemberA._id,
      status: "active",
    });
    assert(userMemberships.length === 2, `User holds active memberships in both committees (count: ${userMemberships.length})`);
    const commARole = userMemberships.find((m) => String(m.committee) === String(commA._id))?.role;
    const commBRole = userMemberships.find((m) => String(m.committee) === String(commB._id))?.role;
    assert(commARole === "member", `Role in Committee A is 'member' (got '${commARole}')`);
    assert(commBRole === "core_member", `Role in Committee B is 'core_member' (got '${commBRole}')`);

    // =========================================================================
    // SCENARIO 19: userContext.js resolves all applicable active assignments correctly
    // =========================================================================
    console.log("\n▶ SCENARIO 19: userContext.js resolves assignments without granting global roles");
    const ctx = await getUserContext(generalMemberA._id);
    assert(ctx.globalRole === "student", `User retains globalRole 'student' (got '${ctx.globalRole}')`);
    assert(Array.isArray(ctx.memberships) && ctx.memberships.length === 2, "Context includes both memberships");
    assert(Array.isArray(ctx.coordinatorAssignments), "Context includes coordinatorAssignments array");
    assert(
      ctx.coordinatorAssignments.some((a) => String(a.event?._id || a.event) === String(data2._id)),
      "Context includes active event coordinator assignment for Event 2"
    );

    // =========================================================================
    // SCENARIO 20: Existing event registration, attendance, and OTP login remain working
    // =========================================================================
    console.log("\n▶ SCENARIO 20: Event registration, attendance marking & OTP login remain working");

    // Regular student participates in event
    const res20Part = await fetch(`${API_BASE}/events/${baseEvent._id}/participate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${regularStudentToken}` },
    });
    const data20Part = await res20Part.json();
    assert(res20Part.status === 200, `Regular student participates successfully (got ${res20Part.status})`);

    // Active Coordinator (coreMemberA2) marks attendance
    const res20AttCoord = await fetch(`${API_BASE}/events/${baseEvent._id}/attendance`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coreMemberA2Token}`,
      },
      body: JSON.stringify({
        studentId: regularStudent._id,
        attended: true,
      }),
    });
    assert(res20AttCoord.status === 200, `Active coordinator marks attendance with HTTP 200 (got ${res20AttCoord.status})`);

    // Unassigned student attempts to mark attendance (Forbidden HTTP 403)
    const res20AttFail = await fetch(`${API_BASE}/events/${baseEvent._id}/attendance`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regularStudentToken}`,
      },
      body: JSON.stringify({
        studentId: regularStudent._id,
        attended: true,
      }),
    });
    assert(res20AttFail.status === 403, `Non-coordinator student attendance mark rejected with HTTP 403 (got ${res20AttFail.status})`);

    // Verify OTP user login flow intact
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: regularStudent.email,
        password: "Password123!",
      }),
    });
    const loginData = await loginRes.json();
    assert(loginRes.status === 200 && loginData.token, "Verified student login succeeds with JWT token");

    // =========================================================================
    // FINAL RESULTS & CLEANUP
    // =========================================================================
    console.log("\n==========================================================================");
    console.log(`🎯 STAGE 2 TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
    console.log("==========================================================================\n");

  } catch (err) {
    console.error("Critical test execution failure:", err);
    failed++;
  } finally {
    console.log("🧹 Cleaning up temporary test records...");
    try {
      if (cleanupEvents.length > 0) {
        await Event.deleteMany({ _id: { $in: cleanupEvents } });
        await EventCoordinatorAssignment.deleteMany({ event: { $in: cleanupEvents } });
      }
      if (cleanupMemberships.length > 0) {
        await ClubMembership.deleteMany({ _id: { $in: cleanupMemberships } });
      }
      if (cleanupCommittees.length > 0) {
        await Committee.deleteMany({ _id: { $in: cleanupCommittees } });
      }
      if (cleanupUsers.length > 0) {
        await User.deleteMany({ _id: { $in: cleanupUsers } });
      }
    } catch (cleanErr) {
      console.warn("Cleanup warning:", cleanErr.message);
    }

    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runStage2CoordinatorsSuite();
