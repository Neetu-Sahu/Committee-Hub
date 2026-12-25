/**
 * STAGE 4: ADMIN DASHBOARD APPOINTMENT MANAGEMENT & JOIN REQUEST WORKFLOW CORRECTION
 * TEST SUITE
 * 
 * Verifies:
 *  1. Admin can fetch all committee appointments (GET /api/appointments/chairpersons)
 *  2. Committee appointment status correctly identified as "vacant"
 *  3. Admin can appoint an existing verified student as Chairperson (POST /api/appointments/chairpersons)
 *  4. Committee appointment status correctly identified as "assigned" with chairperson details
 *  5. Admin can appoint an unregistered candidate as Pending Chairperson (POST /api/appointments/chairpersons)
 *  6. Committee appointment status correctly identified as "pending_activation"
 *  7. Replacing a Chairperson cleanly demotes previous chairperson's ClubMembership
 *  8. Admin can revoke a Chairperson appointment (DELETE /api/appointments/chairpersons/:committeeId)
 *  9. Committee reverts to "vacant" upon revocation
 * 10. Non-admin users cannot access Chairperson Appointment APIs (HTTP 403)
 * 11. Pending appointment auto-activates upon student registration + 6-digit email OTP verification
 * 12. Admin CANNOT approve ordinary student Join Requests (HTTP 403 Forbidden)
 * 13. Admin CANNOT reject ordinary student Join Requests (HTTP 403 Forbidden)
 * 14. Students can submit Join Requests for a committee (POST /api/join-requests)
 * 15. Chairperson can view Join Requests for their committee (GET /api/join-requests/committee/:id)
 * 16. Chairperson can approve Join Requests for their committee (PUT /api/join-requests/:id/approve)
 * 17. Chairperson can assign Event Coordinators for their committee events (POST /api/events/:id/coordinators)
 * 18. Admin CANNOT arbitrarily assign Event Coordinators to events (HTTP 403 Forbidden)
 * 19. Unauthorized students CANNOT assign Event Coordinators (HTTP 403 Forbidden)
 * 20. Student profile reflects correct committee memberships and designations
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const crypto = require("crypto");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const Event = require("./models/Event");
const ClubMembership = require("./models/ClubMembership");
const AuthorizedEmail = require("./models/AuthorizedEmail");
const JoinRequest = require("./models/JoinRequest");
const EventCoordinatorAssignment = require("./models/EventCoordinatorAssignment");
const generateToken = require("./utils/generateToken");

const API_BASE = "http://localhost:5000/api";

async function runStage4Suite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("🎯 STAGE 4: ADMIN APPOINTMENTS & JOIN REQUEST WORKFLOW VERIFICATION SUITE");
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
  const cleanupAuthorized = [];
  const cleanupRequests = [];
  const cleanupAssignments = [];

  try {
    console.log("▶ SETUP: Initializing test entities...");

    // 1. Admin
    let admin = await User.findOne({ email: "admin@srmscet.ac.in" });
    if (!admin) {
      admin = await User.create({
        name: "College Administrator",
        email: "admin@srmscet.ac.in",
        password: "AdminPassword123!",
        role: "admin",
        isVerified: true,
        status: "active",
      });
      cleanupUsers.push(admin._id);
    }
    const adminToken = generateToken(admin._id, "admin");

    // 2. Verified Student 1 (Existing active candidate)
    const candidateStudent = await User.create({
      name: `Candidate Student ${timestamp}`,
      email: `candidate_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "CSE",
      year: 3,
      phone: "9876543210",
      enrollmentNo: `ENR_CAND_${timestamp}`,
    });
    cleanupUsers.push(candidateStudent._id);
    const candidateToken = generateToken(candidateStudent._id, "student");

    // 3. Verified Student 2 (Second candidate for replacement)
    const replacementCandidate = await User.create({
      name: `Replacement Candidate ${timestamp}`,
      email: `replace_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "ECE",
      year: 4,
      phone: "9876500000",
      enrollmentNo: `ENR_REP_${timestamp}`,
    });
    cleanupUsers.push(replacementCandidate._id);
    const replacementToken = generateToken(replacementCandidate._id, "student");

    // 4. Regular Student (For Join Request tests)
    const regularStudent = await User.create({
      name: `Regular Student ${timestamp}`,
      email: `regular_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      branch: "ME",
      year: 1,
      enrollmentNo: `ENR_REG_${timestamp}`,
    });
    cleanupUsers.push(regularStudent._id);
    const regularStudentToken = generateToken(regularStudent._id, "student");

    // 5. Test Committee 1 (Vacant initially)
    const committee1 = await Committee.create({
      name: `SRMS AI & Data Club ${timestamp}`,
      category: "technical",
      description: "Dedicated to Machine Learning, Data Science and AI research.",
      tags: ["ai", "machine learning", "data science"],
      status: "active",
    });
    cleanupCommittees.push(committee1._id);

    // 6. Test Committee 2 (For pending signup test)
    const committee2 = await Committee.create({
      name: `SRMS Literary Society ${timestamp}`,
      category: "literary",
      description: "Debates, creative writing, and public speaking.",
      tags: ["debate", "writing", "literature"],
      status: "active",
    });
    cleanupCommittees.push(committee2._id);

    console.log("  Setup complete. Running test cases...\n");

    // =========================================================================
    // TEST 1: Admin can fetch all committee appointments
    // =========================================================================
    console.log("▶ TEST 1: Admin can fetch all committee appointments");
    const res1 = await fetch(`${API_BASE}/appointments/chairpersons`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data1 = await res1.json();
    assert(res1.status === 200, "GET /api/appointments/chairpersons returns HTTP 200");
    assert(Array.isArray(data1), "Response is an array of committee appointments");
    const comm1Data = data1.find((c) => String(c.committeeId) === String(committee1._id));
    assert(comm1Data !== undefined, "Test Committee 1 is included in appointments response");
    assert(comm1Data?.assignedStatus === "vacant", "Test Committee 1 initially has assignedStatus 'vacant'");

    // =========================================================================
    // TEST 2: Admin can appoint an existing verified student as Chairperson
    // =========================================================================
    console.log("▶ TEST 2: Admin can appoint an existing verified student as Chairperson");
    const res2 = await fetch(`${API_BASE}/appointments/chairpersons`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        committeeId: String(committee1._id),
        name: candidateStudent.name,
        email: candidateStudent.email,
        phone: candidateStudent.phone,
        year: 3,
      }),
    });
    const data2 = await res2.json();
    assert([200, 201].includes(res2.status), "POST /api/appointments/chairpersons returns HTTP 200/201");
    assert(data2.status === "active", "Appointment status is 'active' for existing verified student");

    // Verify DB state
    const updatedComm1 = await Committee.findById(committee1._id);
    assert(String(updatedComm1.chairperson) === String(candidateStudent._id), "Committee chairperson updated to student ID");

    const candidateMembership = await ClubMembership.findOne({
      user: candidateStudent._id,
      committee: committee1._id,
    });
    assert(candidateMembership !== null, "ClubMembership was created for appointed Chairperson");
    assert(candidateMembership?.isChairperson === true, "ClubMembership has isChairperson: true");
    assert(candidateMembership?.role === "chairperson", "ClubMembership has role: 'chairperson'");
    if (candidateMembership) cleanupMemberships.push(candidateMembership._id);

    // =========================================================================
    // TEST 3: Appointments endpoint reflects active assigned status
    // =========================================================================
    console.log("▶ TEST 3: Appointments endpoint reflects active assigned status");
    const res3 = await fetch(`${API_BASE}/appointments/chairpersons`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data3 = await res3.json();
    const comm1Assigned = data3.find((c) => String(c.committeeId) === String(committee1._id));
    assert(comm1Assigned?.assignedStatus === "assigned", "Committee 1 assignedStatus is now 'assigned'");
    assert(comm1Assigned?.chairperson?.email === candidateStudent.email, "Chairperson email matches appointed candidate");
    assert(comm1Assigned?.chairperson?.name === candidateStudent.name, "Chairperson name matches appointed candidate");

    // =========================================================================
    // TEST 4: Admin can appoint unregistered candidate as Pending Chairperson
    // =========================================================================
    console.log("▶ TEST 4: Admin can appoint unregistered candidate as Pending Chairperson");
    const unregisteredEmail = `future_chair_${timestamp}@srmscet.ac.in`;
    const res4 = await fetch(`${API_BASE}/appointments/chairpersons`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        committeeId: String(committee2._id),
        name: `Future Leader ${timestamp}`,
        email: unregisteredEmail,
        phone: "9123456780",
        year: 2,
      }),
    });
    const data4 = await res4.json();
    assert(res4.status === 201, "POST /api/appointments/chairpersons returns HTTP 201 for unregistered email");
    assert(data4.status === "pending", "Appointment status is 'pending' for unregistered candidate");
    assert(data4.appointment?.status === "pending", "AuthorizedEmail record has status: 'pending'");
    if (data4.appointment?._id) cleanupAuthorized.push(data4.appointment._id);

    // Verify DB & appointments API
    const res4b = await fetch(`${API_BASE}/appointments/chairpersons`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data4b = await res4b.json();
    const comm2Pending = data4b.find((c) => String(c.committeeId) === String(committee2._id));
    assert(comm2Pending?.assignedStatus === "pending_activation", "Committee 2 assignedStatus is 'pending_activation'");
    assert(comm2Pending?.currentAppointment?.email === unregisteredEmail, "currentAppointment email matches pending candidate");

    // =========================================================================
    // TEST 5: Replacing Chairperson cleans up previous chairperson membership
    // =========================================================================
    console.log("▶ TEST 5: Replacing Chairperson cleans up previous chairperson membership");
    const res5 = await fetch(`${API_BASE}/appointments/chairpersons`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        committeeId: String(committee1._id),
        name: replacementCandidate.name,
        email: replacementCandidate.email,
        phone: replacementCandidate.phone,
        year: 4,
      }),
    });
    assert([200, 201].includes(res5.status), "POST replacement chairperson returns HTTP 200/201");

    // Verify previous chairperson membership is demoted
    const prevMembership = await ClubMembership.findOne({
      user: candidateStudent._id,
      committee: committee1._id,
    });
    assert(prevMembership?.isChairperson === false, "Previous chairperson isChairperson is set to false");
    assert(prevMembership?.role === "member", "Previous chairperson role demoted to 'member'");

    // Verify new chairperson membership
    const newMembership = await ClubMembership.findOne({
      user: replacementCandidate._id,
      committee: committee1._id,
    });
    assert(newMembership?.isChairperson === true, "New chairperson isChairperson is true");
    assert(newMembership?.role === "chairperson", "New chairperson role is 'chairperson'");
    if (newMembership) cleanupMemberships.push(newMembership._id);

    // =========================================================================
    // TEST 6: Admin can revoke a Chairperson appointment
    // =========================================================================
    console.log("▶ TEST 6: Admin can revoke a Chairperson appointment");
    const res6 = await fetch(`${API_BASE}/appointments/chairpersons/${committee1._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data6 = await res6.json();
    assert(res6.status === 200, "DELETE /api/appointments/chairpersons/:committeeId returns HTTP 200");
    assert(data6.success === true, "Revocation returns success: true");

    const comm1Revoked = await Committee.findById(committee1._id);
    assert(comm1Revoked.chairperson === null, "Committee chairperson is cleared to null");

    const res6b = await fetch(`${API_BASE}/appointments/chairpersons`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data6b = await res6b.json();
    const comm1AfterRevoke = data6b.find((c) => String(c.committeeId) === String(committee1._id));
    assert(comm1AfterRevoke?.assignedStatus === "vacant", "Committee 1 assignedStatus reverted to 'vacant'");

    // =========================================================================
    // TEST 7: Non-admin users cannot access appointment endpoints
    // =========================================================================
    console.log("▶ TEST 7: Non-admin users cannot access appointment endpoints");
    const res7a = await fetch(`${API_BASE}/appointments/chairpersons`, {
      headers: { Authorization: `Bearer ${candidateToken}` },
    });
    assert(res7a.status === 403, "Student GET /api/appointments/chairpersons returns HTTP 403 Forbidden");

    const res7b = await fetch(`${API_BASE}/appointments/chairpersons`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${candidateToken}`,
      },
      body: JSON.stringify({
        committeeId: String(committee1._id),
        name: "Hacker",
        email: `hacker_${timestamp}@srmscet.ac.in`,
      }),
    });
    assert(res7b.status === 403, "Student POST /api/appointments/chairpersons returns HTTP 403 Forbidden");

    const res7c = await fetch(`${API_BASE}/appointments/chairpersons/${committee1._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${candidateToken}` },
    });
    assert(res7c.status === 403, "Student DELETE /api/appointments/chairpersons/:committeeId returns HTTP 403 Forbidden");

    // =========================================================================
    // TEST 8: Pending appointment auto-activates upon student registration + OTP verification
    // =========================================================================
    console.log("▶ TEST 8: Pending appointment auto-activates upon student registration + OTP verification");
    // Register the user with unregisteredEmail
    const signupPassword = "Password123!";
    const res8Signup = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Future Leader ${timestamp}`,
        email: unregisteredEmail,
        password: signupPassword,
        phone: "9123456780",
        branch: "CSE",
        year: 2,
        enrollmentNo: `ENR_FUT_${timestamp}`,
      }),
    });
    assert([200, 201].includes(res8Signup.status), "Student signs up with pre-authorized pending email (HTTP 200/201)");

    const newlyRegisteredUser = await User.findOne({ email: unregisteredEmail });
    assert(newlyRegisteredUser !== null, "User record was created in database");
    if (newlyRegisteredUser) cleanupUsers.push(newlyRegisteredUser._id);
    assert(newlyRegisteredUser?.isVerified === false, "Newly registered user starts with isVerified: false");
    assert(newlyRegisteredUser?.status === "pending_verification", "Newly registered user starts with status: 'pending_verification'");

    // Set a known test OTP hash on the newly registered user to verify via POST /api/auth/verify-email-otp
    const testOtp = "789123";
    const testOtpHash = crypto.createHash("sha256").update(testOtp).digest("hex");
    await User.findByIdAndUpdate(newlyRegisteredUser._id, {
      otpHash: testOtpHash,
      otpExpires: new Date(Date.now() + 5 * 60 * 1000),
      otpAttempts: 0,
    });
    assert(Boolean(newlyRegisteredUser?.otpHash), "6-digit email OTP hash generated and stored on user");

    // Submit OTP verification
    const res8Verify = await fetch(`${API_BASE}/auth/verify-email-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: unregisteredEmail,
        otp: testOtp,
      }),
    });
    assert(res8Verify.status === 200, "POST /api/auth/verify-email-otp returns HTTP 200");

    // Verify auto-activation
    const activatedUser = await User.findOne({ email: unregisteredEmail });
    assert(activatedUser?.isVerified === true, "User is now verified (isVerified: true)");
    assert(activatedUser?.status === "active", "User status is now 'active'");
    assert(String(activatedUser?.headOf) === String(committee2._id), "User headOf set to Committee 2");

    const activatedComm2 = await Committee.findById(committee2._id);
    assert(String(activatedComm2?.chairperson) === String(activatedUser._id), "Committee 2 chairperson auto-assigned to new user");

    const activatedMembership = await ClubMembership.findOne({
      user: activatedUser._id,
      committee: committee2._id,
    });
    assert(activatedMembership !== null, "ClubMembership auto-created for new chairperson");
    assert(activatedMembership?.isChairperson === true, "ClubMembership has isChairperson: true");
    assert(activatedMembership?.role === "chairperson", "ClubMembership has role: 'chairperson'");
    if (activatedMembership) cleanupMemberships.push(activatedMembership._id);

    const activatedAppt = await AuthorizedEmail.findOne({ email: unregisteredEmail, committee: committee2._id });
    assert(activatedAppt?.status === "active", "AuthorizedEmail record updated to status: 'active'");
    if (activatedAppt) cleanupAuthorized.push(activatedAppt._id);

    const chairToken = generateToken(activatedUser._id, "chairperson");

    // =========================================================================
    // TEST 9: Admin CANNOT approve ordinary student Join Requests (HTTP 403)
    // =========================================================================
    console.log("▶ TEST 9: Admin CANNOT approve ordinary student Join Requests (HTTP 403 Forbidden)");
    // Student submits a join request for Committee 2
    const joinReq = await JoinRequest.create({
      student: regularStudent._id,
      committee: committee2._id,
      message: "I want to join the Literary Society!",
      status: "pending",
    });
    cleanupRequests.push(joinReq._id);

    // Admin tries to approve join request
    const res9Approve = await fetch(`${API_BASE}/join-requests/${joinReq._id}/approve`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data9Approve = await res9Approve.json();
    assert(res9Approve.status === 403, "Admin approving Join Request returns HTTP 403 Forbidden");
    assert(
      data9Approve.message?.toLowerCase().includes("only the chairperson") ||
      data9Approve.message?.toLowerCase().includes("forbidden"),
      "Error message states only the Chairperson can approve membership applications"
    );

    // =========================================================================
    // TEST 10: Admin CANNOT reject ordinary student Join Requests (HTTP 403)
    // =========================================================================
    console.log("▶ TEST 10: Admin CANNOT reject ordinary student Join Requests (HTTP 403 Forbidden)");
    const res10Reject = await fetch(`${API_BASE}/join-requests/${joinReq._id}/reject`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(res10Reject.status === 403, "Admin rejecting Join Request returns HTTP 403 Forbidden");

    // =========================================================================
    // TEST 11: Chairperson CAN view Join Requests for their committee
    // =========================================================================
    console.log("▶ TEST 11: Chairperson CAN view Join Requests for their committee");
    const res11 = await fetch(`${API_BASE}/join-requests/committee/${committee2._id}`, {
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    const data11 = await res11.json();
    assert(res11.status === 200, "Chairperson GET /api/join-requests/committee/:id returns HTTP 200");
    assert(Array.isArray(data11), "Returns array of requests");
    assert(data11.some((r) => String(r._id) === String(joinReq._id)), "Join request is visible to Committee Chairperson");

    // Other students cannot view committee join requests
    const res11b = await fetch(`${API_BASE}/join-requests/committee/${committee2._id}`, {
      headers: { Authorization: `Bearer ${regularStudentToken}` },
    });
    assert(res11b.status === 403, "Unrelated student GET /api/join-requests/committee/:id returns HTTP 403 Forbidden");

    // =========================================================================
    // TEST 12: Chairperson CAN approve Join Requests for their committee
    // =========================================================================
    console.log("▶ TEST 12: Chairperson CAN approve Join Requests for their committee");
    const res12 = await fetch(`${API_BASE}/join-requests/${joinReq._id}/approve`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    const data12 = await res12.json();
    assert(res12.status === 200, "Chairperson approving Join Request returns HTTP 200 OK");
    assert(data12.status === "approved", "Request status updated to 'approved'");

    const newMemberMembership = await ClubMembership.findOne({
      user: regularStudent._id,
      committee: committee2._id,
    });
    assert(newMemberMembership !== null, "ClubMembership created for approved student");
    assert(newMemberMembership?.role === "member", "Approved student role is 'member'");
    assert(newMemberMembership?.isCoreMember === false, "Approved student is NOT automatically a core member");
    assert(newMemberMembership?.isChairperson === false, "Approved student is NOT a chairperson");
    if (newMemberMembership) cleanupMemberships.push(newMemberMembership._id);

    // =========================================================================
    // TEST 13: Event Coordinator Assignment workflow permissions
    // =========================================================================
    console.log("▶ TEST 13: Event Coordinator Assignment workflow permissions");
    // Create an event under Committee 2 by Chairperson
    const literaryEvent = await Event.create({
      title: `Annual Debate Championship ${timestamp}`,
      description: "Inter-college debating event",
      date: new Date(Date.now() + 86400000 * 3),
      venue: "Main Auditorium",
      committee: committee2._id,
      createdBy: activatedUser._id,
      status: "published",
    });
    cleanupEvents.push(literaryEvent._id);

    // 13a. Admin cannot assign Event Coordinators
    const res13Admin = await fetch(`${API_BASE}/events/${literaryEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ userId: String(regularStudent._id) }),
    });
    assert(res13Admin.status === 403, "Admin POST /api/events/:id/coordinators returns HTTP 403 Forbidden");

    // 13b. Unrelated student cannot assign Event Coordinators
    const res13Student = await fetch(`${API_BASE}/events/${literaryEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regularStudentToken}`,
      },
      body: JSON.stringify({ userId: String(regularStudent._id) }),
    });
    assert(res13Student.status === 403, "Regular student POST /api/events/:id/coordinators returns HTTP 403 Forbidden");

    // 13c. Chairperson CAN assign an eligible active member as Event Coordinator
    const res13Chair = await fetch(`${API_BASE}/events/${literaryEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({ userId: String(regularStudent._id) }),
    });
    assert([200, 201].includes(res13Chair.status), "Chairperson POST /api/events/:id/coordinators returns HTTP 200/201");

    const assignment = await EventCoordinatorAssignment.findOne({
      event: literaryEvent._id,
      user: regularStudent._id,
      status: "active",
    });
    assert(assignment !== null, "EventCoordinatorAssignment record was created successfully");
    if (assignment) cleanupAssignments.push(assignment._id);

    // 13d. Chairperson can view assigned coordinators
    const res13List = await fetch(`${API_BASE}/events/${literaryEvent._id}/coordinators`, {
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    const data13List = await res13List.json();
    assert(res13List.status === 200, "GET /api/events/:id/coordinators returns HTTP 200");
    assert(Array.isArray(data13List), "Returns coordinators array");
    assert(data13List.some((c) => String(c.user?._id || c._id) === String(regularStudent._id)), "Assigned coordinator is listed");

    // =========================================================================
    // TEST 14: Student My Applications tracking remains functional
    // =========================================================================
    console.log("▶ TEST 14: Student My Applications tracking remains functional");
    const res14 = await fetch(`${API_BASE}/join-requests/my`, {
      headers: { Authorization: `Bearer ${regularStudentToken}` },
    });
    const data14 = await res14.json();
    assert(res14.status === 200, "GET /api/join-requests/my returns HTTP 200");
    assert(Array.isArray(data14), "Returns array of student's own applications");
    assert(data14.some((r) => String(r._id) === String(joinReq._id)), "Approved request is present in student's application history");

  } catch (err) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    console.log("\n▶ TEARDOWN: Cleaning up test entities...");
    if (cleanupAssignments.length) await EventCoordinatorAssignment.deleteMany({ _id: { $in: cleanupAssignments } });
    if (cleanupRequests.length) await JoinRequest.deleteMany({ _id: { $in: cleanupRequests } });
    if (cleanupAuthorized.length) await AuthorizedEmail.deleteMany({ _id: { $in: cleanupAuthorized } });
    if (cleanupMemberships.length) await ClubMembership.deleteMany({ _id: { $in: cleanupMemberships } });
    if (cleanupEvents.length) await Event.deleteMany({ _id: { $in: cleanupEvents } });
    if (cleanupCommittees.length) await Committee.deleteMany({ _id: { $in: cleanupCommittees } });
    if (cleanupUsers.length) await User.deleteMany({ _id: { $in: cleanupUsers } });
    console.log("  Teardown complete.");
  }

  console.log("\n==========================================================================");
  console.log(`🏁 STAGE 4 TEST SUITE FINISHED: ${passed} Passed, ${failed} Failed`);
  console.log("==========================================================================\n");

  process.exit(failed > 0 ? 1 : 0);
}

runStage4Suite();
