/**
 * HTTP Integration Test Suite for /api/appointments endpoints
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Committee = require("./models/Committee");
const ClubMembership = require("./models/ClubMembership");
const AuthorizedEmail = require("./models/AuthorizedEmail");
const generateToken = require("./utils/generateToken");

async function runAppointmentApiIntegrationSuite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("🌐 HTTP INTEGRATION: /api/appointments ENDPOINTS TEST SUITE");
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
  const testStudentEmail = `api_student_${timestamp}@srmscet.ac.in`;
  const testUnregisteredEmail = `api_unregistered_${timestamp}@srmscet.ac.in`;
  const committeeName = `API Test Club ${timestamp}`;

  let adminUser = null;
  let regularStudent = null;
  let committee = null;

  try {
    adminUser = await User.findOne({ email: "admin@srmscet.ac.in" });
    if (!adminUser) {
      adminUser = await User.create({
        name: "Admin User",
        email: "admin@srmscet.ac.in",
        password: "AdminPassword123!",
        role: "admin",
        isVerified: true,
        status: "active",
      });
    }

    regularStudent = await User.create({
      name: "Regular Student",
      email: testStudentEmail,
      password: "password123",
      role: "student",
      isVerified: true,
      status: "active",
      phone: "+91 9876543299",
      year: 2,
      branch: "CSE",
    });

    committee = await Committee.create({
      name: committeeName,
      category: "technical",
      description: "API testing committee",
      chairperson: null,
      members: [],
    });

    const adminToken = generateToken(adminUser._id, "admin");
    const studentToken = generateToken(regularStudent._id, "student");

    const baseUrl = "http://localhost:5000/api/appointments/chairpersons";

    // -------------------------------------------------------------------------
    // TEST 1: Non-Admin Cannot Access Appointment APIs (HTTP 403)
    // -------------------------------------------------------------------------
    console.log("▶ TEST 1: Security Authorization (Non-Admin Rejection)");

    const nonAdminGet = await fetch(baseUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(nonAdminGet.status === 403, `Non-admin GET rejected with HTTP 403 (got ${nonAdminGet.status})`);

    const nonAdminPost = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        committeeId: committee._id,
        name: "Hacker",
        email: "hacker@srmscet.ac.in",
      }),
    });
    assert(nonAdminPost.status === 403, `Non-admin POST rejected with HTTP 403 (got ${nonAdminPost.status})`);

    const nonAdminDelete = await fetch(`${baseUrl}/${committee._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(nonAdminDelete.status === 403, `Non-admin DELETE rejected with HTTP 403 (got ${nonAdminDelete.status})`);

    // -------------------------------------------------------------------------
    // TEST 2: Admin GET /api/appointments/chairpersons
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 2: Admin GET Appointments List");

    const adminGet = await fetch(baseUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(adminGet.status === 200, `Admin GET returns HTTP 200 (got ${adminGet.status})`);
    const list = await adminGet.json();
    assert(Array.isArray(list) && list.length > 0, "Returns array of committee appointment items");
    const foundComm = list.find((c) => String(c.committeeId) === String(committee._id));
    assert(foundComm && foundComm.assignedStatus === "vacant", "Newly created committee displays assignedStatus: 'vacant'");

    // -------------------------------------------------------------------------
    // TEST 3: Admin POST Appoints Existing Verified Student
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 3: Admin POST Appoint Existing Verified Student");

    const appointRes = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        committeeId: committee._id,
        name: regularStudent.name,
        email: regularStudent.email,
        phone: regularStudent.phone,
        year: regularStudent.year,
      }),
    });
    assert(appointRes.status === 201, `Appoint existing student returns HTTP 201 (got ${appointRes.status})`);
    const appointData = await appointRes.json();
    assert(appointData.success === true, "Response has success: true");
    assert(appointData.status === "active", "Appointment status is immediately 'active'");

    // Verify in database
    const commAfterAppoint = await Committee.findById(committee._id);
    assert(String(commAfterAppoint.chairperson) === String(regularStudent._id), "Database Committee.chairperson updated to student ID");

    const memRecord = await ClubMembership.findOne({ user: regularStudent._id, committee: committee._id });
    assert(memRecord && memRecord.isChairperson === true, "ClubMembership has isChairperson === true");

    // -------------------------------------------------------------------------
    // TEST 4: Admin POST Appoints Unregistered Candidate (Replaces Existing)
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 4: Admin POST Appoint Unregistered Candidate (Replaces Existing)");

    const unregAppointRes = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        committeeId: committee._id,
        name: "Pending Candidate",
        email: testUnregisteredEmail,
        phone: "+91 9888877777",
        year: 1,
      }),
    });
    assert(unregAppointRes.status === 201, `Appoint unregistered candidate returns HTTP 201 (got ${unregAppointRes.status})`);
    const unregData = await unregAppointRes.json();
    assert(unregData.status === "pending", "Unregistered appointment receives status: 'pending'");

    // Previous student loses chairperson flag on membership
    const prevMem = await ClubMembership.findOne({ user: regularStudent._id, committee: committee._id });
    assert(prevMem.isChairperson === false, "Previous chairperson membership demoted to isChairperson: false");

    // Verify GET list now reports pending_activation
    const listAfterUnreg = await (await fetch(baseUrl, { headers: { Authorization: `Bearer ${adminToken}` } })).json();
    const commPendingView = listAfterUnreg.find((c) => String(c.committeeId) === String(committee._id));
    assert(commPendingView && commPendingView.assignedStatus === "pending_activation", "Committee status now reports 'pending_activation'");
    assert(commPendingView.currentAppointment.email === testUnregisteredEmail, "Reports pending candidate email");

    // -------------------------------------------------------------------------
    // TEST 5: Admin DELETE Revokes Appointment (Committee Vacant)
    // -------------------------------------------------------------------------
    console.log("\n▶ TEST 5: Admin DELETE Revokes Appointment");

    const deleteRes = await fetch(`${baseUrl}/${committee._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(deleteRes.status === 200, `Revoke returns HTTP 200 (got ${deleteRes.status})`);

    const listAfterDelete = await (await fetch(baseUrl, { headers: { Authorization: `Bearer ${adminToken}` } })).json();
    const commVacantView = listAfterDelete.find((c) => String(c.committeeId) === String(committee._id));
    assert(commVacantView && commVacantView.assignedStatus === "vacant", "Committee is now reported as 'vacant'");

    // -------------------------------------------------------------------------
    // CLEANUP
    // -------------------------------------------------------------------------
    await User.deleteOne({ _id: regularStudent._id });
    await Committee.deleteOne({ _id: committee._id });
    await ClubMembership.deleteMany({ committee: committee._id });
    await AuthorizedEmail.deleteMany({ committee: committee._id });
    console.log("\n🧹 Cleaned up API integration test records.");

    console.log("\n==========================================================================");
    console.log(`🏁 API TEST RESULTS: ${totalPassed} PASSED, ${totalFailed} FAILED`);
    console.log("==========================================================================\n");

    if (totalFailed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("API test failed:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runAppointmentApiIntegrationSuite();
}

module.exports = runAppointmentApiIntegrationSuite;
