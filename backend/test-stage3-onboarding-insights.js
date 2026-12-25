/**
 * STAGE 3: CUSTOM ONBOARDING, SKILLS AND ADMIN STUDENT INTEREST INSIGHTS TEST SUITE
 * 
 * Verifies all 25 required test scenarios:
 *  1. Student can select multiple predefined interests
 *  2. Student can add custom interests
 *  3. Duplicate interests are prevented (case-insensitive)
 *  4. Student can remove selected interests
 *  5. Student can select predefined skills
 *  6. Student can add custom skills
 *  7. Duplicate skills are prevented (case-insensitive)
 *  8. Student can remove selected skills
 *  9. Interests and skills are stored separately in User profile
 * 10. Profile updates preserve unrelated User fields
 * 11. Existing OTP verification and onboarding sequence still work
 * 12. Existing users can edit their interests and skills later (PUT /api/users/me)
 * 13. Custom interests affect committee recommendations
 * 14. Custom skills affect committee recommendations
 * 15. Committee description, category, and tags contribute to matching
 * 16. Duplicate recommendations are prevented
 * 17. Empty interests and skills are handled correctly without errors
 * 18. Admin can access Student Interest Insights (GET /api/analytics/student-interest-insights)
 * 19. Non-admin users cannot access Admin insights APIs (HTTP 403)
 * 20. Interest and skill counts represent distinct active students accurately
 * 21. Existing committee coverage is identified accurately
 * 22. Uncovered interests appear as potential gaps
 * 23. Uncertain committee matches are flagged for review
 * 24. The system does not create committees or student request workflows automatically
 * 25. Stage 2 coordinator authorization correction (Admin rejected with HTTP 403; Chairperson succeeds)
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
const { computeMatchScore, rankCommitteesForUser } = require("./utils/matchScore");

const API_BASE = "http://localhost:5000/api";

async function runStage3Suite() {
  await connectDB();

  console.log("\n==========================================================================");
  console.log("🎯 STAGE 3: CUSTOM ONBOARDING, SKILLS & ADMIN INSIGHTS VERIFICATION SUITE");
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
    // SETUP: Admin, Students, and Committees
    // -------------------------------------------------------------------------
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

    // 2. Verified Student 1 (Fresh signup through OTP)
    const student1 = await User.create({
      name: `Student One ${timestamp}`,
      email: `student1_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      onboardingComplete: false,
      branch: "CSE",
      year: 1,
      enrollmentNo: `ENR1_${timestamp}`,
    });
    cleanupUsers.push(student1._id);
    const student1Token = generateToken(student1._id, "student");

    // 3. Verified Student 2
    const student2 = await User.create({
      name: `Student Two ${timestamp}`,
      email: `student2_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
      onboardingComplete: false,
      branch: "IT",
      year: 2,
      interests: ["drone photography", "drone photography"], // deliberate duplicate in array
      skills: ["python", "PYTHON"], // deliberate case-insensitive duplicate in array
    });
    cleanupUsers.push(student2._id);
    const student2Token = generateToken(student2._id, "student");

    // 4. Inactive / Suspended Student (Should NOT be counted in Admin Insights)
    const inactiveStudent = await User.create({
      name: `Inactive Student ${timestamp}`,
      email: `inactive_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: false,
      status: "pending_verification",
      interests: ["drone photography", "quantum computing"],
      skills: ["rust"],
    });
    cleanupUsers.push(inactiveStudent._id);

    // 5. Unverified Student
    const unverifiedStudent = await User.create({
      name: `Unverified Student ${timestamp}`,
      email: `unverified_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: false,
      status: "pending_verification",
    });
    cleanupUsers.push(unverifiedStudent._id);
    const unverifiedToken = generateToken(unverifiedStudent._id, "student");

    // 6. Committees for Coverage & Recommendation Tests
    // Committee A: Robotics Club (Technical, covers robotics & hackathon via tags/name)
    const commRobotics = await Committee.create({
      name: `SRMS Robotics Society ${timestamp}`,
      category: "technical",
      description: "Hands-on robotics, embedded systems, microcontrollers, and automation workshops.",
      tags: ["robotics", "embedded systems", "iot", "automation"],
      status: "active",
    });
    cleanupCommittees.push(commRobotics._id);

    // Committee B: Music & Cultural Society (Cultural, covers singing, music, guitar)
    const commMusic = await Committee.create({
      name: `SRMS Rhapsody Music Club ${timestamp}`,
      category: "cultural",
      description: "Vocal and instrumental melodies, classical jamming, and campus fests.",
      tags: ["music", "singing", "guitar", "band"],
      status: "active",
    });
    cleanupCommittees.push(commMusic._id);

    // Committee C: Cyber Security & Ethical Hacking (Mentions 'penetration testing' peripherally in description only)
    const commCyber = await Committee.create({
      name: `Cyber Defenders ${timestamp}`,
      category: "technical",
      description: "Dedicated to network defense, cryptography, and digital forensics. Brief overview of penetration testing concepts.",
      tags: ["cybersecurity", "networking", "cryptography"],
      status: "active",
    });
    cleanupCommittees.push(commCyber._id);

    // Chairperson for Committee A (for Stage 2 authorization test)
    const chairUser = await User.create({
      name: `Chairperson Alpha ${timestamp}`,
      email: `chair_stage3_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "chairperson",
      isVerified: true,
      status: "active",
      assignedCommittee: commRobotics._id,
      headOf: commRobotics._id,
    });
    cleanupUsers.push(chairUser._id);
    const chairToken = generateToken(chairUser._id, "chairperson");

    commRobotics.chairperson = chairUser._id;
    commRobotics.head = chairUser._id;
    await commRobotics.save();

    const chairMembership = await ClubMembership.create({
      user: chairUser._id,
      committee: commRobotics._id,
      role: "chairperson",
      isChairperson: true,
      status: "active",
    });
    cleanupMemberships.push(chairMembership._id);

    // Member in Committee A eligible as Event Coordinator
    const activeMember = await User.create({
      name: `Eligible Member ${timestamp}`,
      email: `member_stage3_${timestamp}@srmscet.ac.in`,
      password: "Password123!",
      role: "student",
      isVerified: true,
      status: "active",
    });
    cleanupUsers.push(activeMember._id);
    const activeMemberMembership = await ClubMembership.create({
      user: activeMember._id,
      committee: commRobotics._id,
      role: "member",
      status: "active",
    });
    cleanupMemberships.push(activeMemberMembership._id);

    // Event under Committee A
    const testEvent = await Event.create({
      title: `RoboWar Grand Prix ${timestamp}`,
      description: "Testing Stage 2 coordinator authorization correction",
      date: new Date(Date.now() + 86400000 * 5),
      venue: "Main Arena",
      committee: commRobotics._id,
      createdBy: chairUser._id,
      status: "published",
    });
    cleanupEvents.push(testEvent._id);

    console.log("  Setup complete. Running test cases...\n");

    // =========================================================================
    // TEST 1: Student can select multiple predefined interests
    // =========================================================================
    console.log("▶ TEST 1: Student can select multiple predefined interests");
    const res1 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding", "robotics", "ai"],
        skills: [],
      }),
    });
    const data1 = await res1.json();
    assert(res1.status === 200, `Onboarding returns HTTP 200 (got ${res1.status})`);
    assert(data1.interests?.length === 3, `User saved 3 predefined interests (got ${data1.interests?.length})`);
    assert(
      data1.interests.includes("coding") && data1.interests.includes("robotics") && data1.interests.includes("ai"),
      "Contains all selected predefined interests"
    );

    // =========================================================================
    // TEST 2: Student can add custom interests
    // =========================================================================
    console.log("\n▶ TEST 2: Student can add custom interests");
    const customInterest1 = `quantum computing ${timestamp}`;
    const customInterest2 = `bioinformatics ${timestamp}`;
    const res2 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding", customInterest1, customInterest2],
        skills: [],
      }),
    });
    const data2 = await res2.json();
    assert(res2.status === 200, `Onboarding with custom interests returns HTTP 200 (got ${res2.status})`);
    assert(data2.interests?.includes(customInterest1.toLowerCase()), "Includes custom interest 1");
    assert(data2.interests?.includes(customInterest2.toLowerCase()), "Includes custom interest 2");

    // =========================================================================
    // TEST 3: Duplicate interests are prevented (case-insensitive)
    // =========================================================================
    console.log("\n▶ TEST 3: Duplicate interests are prevented (case-insensitive)");
    const res3 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["Robotics", "robotics", "ROBOTICS", "  Robotics  ", "coding"],
        skills: [],
      }),
    });
    const data3 = await res3.json();
    const roboticsCount = data3.interests?.filter((i) => i === "robotics").length;
    assert(roboticsCount === 1, `Case-insensitive duplicates deduplicated to 1 (got ${roboticsCount})`);
    assert(data3.interests?.length === 2, `Total unique interests is 2 (got ${data3.interests?.length})`);

    // =========================================================================
    // TEST 4: Student can remove selected interests
    // =========================================================================
    console.log("\n▶ TEST 4: Student can remove selected interests");
    const res4 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding"], // removed 'robotics'
        skills: [],
      }),
    });
    const data4 = await res4.json();
    assert(data4.interests?.length === 1 && data4.interests[0] === "coding", "Removed interest is no longer in profile");

    // =========================================================================
    // TEST 5: Student can select predefined skills
    // =========================================================================
    console.log("\n▶ TEST 5: Student can select predefined skills");
    const res5 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding"],
        skills: ["python", "javascript", "graphic design"],
      }),
    });
    const data5 = await res5.json();
    assert(data5.skills?.length === 3, `Saved 3 predefined skills (got ${data5.skills?.length})`);
    assert(data5.skills.includes("python") && data5.skills.includes("javascript"), "Contains predefined skills");

    // =========================================================================
    // TEST 6: Student can add custom skills
    // =========================================================================
    console.log("\n▶ TEST 6: Student can add custom skills");
    const customSkill = `microcontroller assembly ${timestamp}`;
    const res6 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding"],
        skills: ["python", customSkill],
      }),
    });
    const data6 = await res6.json();
    assert(data6.skills?.includes(customSkill.toLowerCase()), "Includes custom skill in skills array");

    // =========================================================================
    // TEST 7: Duplicate skills are prevented (case-insensitive)
    // =========================================================================
    console.log("\n▶ TEST 7: Duplicate skills are prevented (case-insensitive)");
    const res7 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding"],
        skills: ["Python", "PYTHON", "python", "  Python  ", "javascript"],
      }),
    });
    const data7 = await res7.json();
    const pythonCount = data7.skills?.filter((s) => s === "python").length;
    assert(pythonCount === 1, `Case-insensitive duplicates deduplicated to 1 (got ${pythonCount})`);

    // =========================================================================
    // TEST 8: Student can remove selected skills
    // =========================================================================
    console.log("\n▶ TEST 8: Student can remove selected skills");
    const res8 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding"],
        skills: ["javascript"], // removed python
      }),
    });
    const data8 = await res8.json();
    assert(data8.skills?.length === 1 && data8.skills[0] === "javascript", "Removed skill is no longer in profile");

    // =========================================================================
    // TEST 9: Interests and skills are stored separately
    // =========================================================================
    console.log("\n▶ TEST 9: Interests and skills are stored separately");
    const dbUser1 = await User.findById(student1._id);
    assert(Array.isArray(dbUser1.interests), "dbUser.interests is an array");
    assert(Array.isArray(dbUser1.skills), "dbUser.skills is an array");
    assert(
      !dbUser1.interests.includes("javascript") && dbUser1.skills.includes("javascript"),
      "Skills are NOT leaked into interests array"
    );
    assert(
      !dbUser1.skills.includes("coding") && dbUser1.interests.includes("coding"),
      "Interests are NOT leaked into skills array"
    );

    // =========================================================================
    // TEST 10: Profile updates preserve unrelated User fields
    // =========================================================================
    console.log("\n▶ TEST 10: Profile updates preserve unrelated User fields");
    const res10 = await fetch(`${API_BASE}/users/me`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding", "robotics"],
        skills: ["python"],
        role: "admin", // Malicious attempt to elevate role
        isVerified: false,
      }),
    });
    const data10 = await res10.json();
    assert(res10.status === 200, `PUT /me returns HTTP 200 (got ${res10.status})`);
    const refreshedUser1 = await User.findById(student1._id);
    assert(refreshedUser1.role === "student", "User role cannot be elevated via profile update");
    assert(refreshedUser1.isVerified === true, "isVerified remains true and preserved");
    assert(refreshedUser1.enrollmentNo === `ENR1_${timestamp}`, "enrollmentNo is preserved");

    // =========================================================================
    // TEST 11: Existing OTP verification and onboarding sequence still work
    // =========================================================================
    console.log("\n▶ TEST 11: Unverified user blocked from onboarding until verified");
    const res11 = await fetch(`${API_BASE}/users/onboarding`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${unverifiedToken}`,
      },
      body: JSON.stringify({ interests: ["coding"], skills: [] }),
    });
    assert(res11.status === 403, `Unverified user blocked with HTTP 403 (got ${res11.status})`);

    // =========================================================================
    // TEST 12: Existing users can edit their interests and skills later
    // =========================================================================
    console.log("\n▶ TEST 12: Existing users can edit their interests and skills later via PUT /api/users/me");
    const updatedCustomInterest = `drone racing ${timestamp}`;
    const updatedCustomSkill = `fpv soldering ${timestamp}`;
    const res12 = await fetch(`${API_BASE}/users/me`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${student1Token}`,
      },
      body: JSON.stringify({
        interests: ["coding", updatedCustomInterest],
        skills: ["python", updatedCustomSkill],
      }),
    });
    const data12 = await res12.json();
    assert(res12.status === 200, `PUT /api/users/me returns HTTP 200 (got ${res12.status})`);
    assert(data12.interests?.includes(updatedCustomInterest.toLowerCase()), "User profile updated with new custom interest");
    assert(data12.skills?.includes(updatedCustomSkill.toLowerCase()), "User profile updated with new custom skill");

    // =========================================================================
    // TEST 13: Custom interests affect committee recommendations
    // =========================================================================
    console.log("\n▶ TEST 13: Custom interests affect committee recommendations");
    // Assign custom interest matching Robotics Club description ("automation")
    await User.findByIdAndUpdate(student1._id, {
      interests: ["automation"], // custom interest matching Robotics tags & description
      skills: [],
    });

    const res13 = await fetch(`${API_BASE}/committees`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    const comms13 = await res13.json();
    assert(res13.status === 200, `GET /committees returns HTTP 200 (got ${res13.status})`);
    const roboticsComm13 = comms13.find((c) => String(c._id) === String(commRobotics._id));
    const musicComm13 = comms13.find((c) => String(c._id) === String(commMusic._id));
    assert(roboticsComm13?.matchScore > 0, `Robotics committee receives positive matchScore (got ${roboticsComm13?.matchScore})`);
    assert(roboticsComm13?.recommended === true, "Robotics committee flagged as recommended");
    assert(
      roboticsComm13?.matchScore > (musicComm13?.matchScore || 0),
      "Robotics committee ranked higher than unrelated Music committee"
    );

    // =========================================================================
    // TEST 14: Custom skills affect committee recommendations
    // =========================================================================
    console.log("\n▶ TEST 14: Custom skills affect committee recommendations");
    // Assign custom skill "guitar" matching Music Club
    await User.findByIdAndUpdate(student1._id, {
      interests: [],
      skills: ["guitar"],
    });

    const res14 = await fetch(`${API_BASE}/committees`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    const comms14 = await res14.json();
    const musicComm14 = comms14.find((c) => String(c._id) === String(commMusic._id));
    assert(musicComm14?.matchScore > 0, `Music club receives positive score from custom skill (got ${musicComm14?.matchScore})`);
    assert(musicComm14?.recommended === true, "Music club is flagged as recommended");

    // =========================================================================
    // TEST 15: Committee description, category, and tags contribute to matching
    // =========================================================================
    console.log("\n▶ TEST 15: Committee description, category, and tags contribute to matching");
    // User with interest matching category ("technical") and description ("embedded systems")
    const testUserFactors = {
      interests: ["technical", "embedded systems"],
      skills: [],
    };
    const scoreCategoryAndDesc = computeMatchScore(testUserFactors, commRobotics);
    assert(scoreCategoryAndDesc >= 3, `Score reflects category and tag/description matches (got ${scoreCategoryAndDesc})`);

    // Verify whole-word safety: "ai" must NOT match "chairperson" or "main"
    const testUserAI = { interests: ["ai"], skills: [] };
    const fakeComm = { name: "Main Dining Hall Committee", description: "Email chairperson for details", tags: [] };
    const scoreAI = computeMatchScore(testUserAI, fakeComm);
    assert(scoreAI === 0, `Word 'ai' does NOT falsely match substrings in 'Main' or 'chairperson' (score: ${scoreAI})`);

    // =========================================================================
    // TEST 16: Duplicate recommendations are prevented
    // =========================================================================
    console.log("\n▶ TEST 16: Duplicate recommendations are prevented");
    const rankedComms = rankCommitteesForUser(
      { interests: ["robotics", "automation", "embedded systems"], skills: ["python"] },
      [commRobotics, commRobotics, commMusic] // passed duplicate commRobotics in array
    );
    const roboticsCountInRanked = rankedComms.filter((r) => String(r.committee._id) === String(commRobotics._id)).length;
    assert(roboticsCountInRanked === 1, `Duplicate committees deduplicated to 1 (got ${roboticsCountInRanked})`);

    // =========================================================================
    // TEST 17: Empty interests and skills are handled correctly
    // =========================================================================
    console.log("\n▶ TEST 17: Empty interests and skills handled gracefully");
    const scoreEmpty = computeMatchScore({ interests: [], skills: [] }, commRobotics);
    assert(scoreEmpty === 0, `Empty interests/skills gracefully returns score 0 (got ${scoreEmpty})`);

    // =========================================================================
    // TEST 18: Admin can access Student Interest Insights
    // =========================================================================
    console.log("\n▶ TEST 18: Admin can access Student Interest Insights");
    const res18 = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data18 = await res18.json();
    assert(res18.status === 200, `GET /api/analytics/student-interest-insights returns HTTP 200 (got ${res18.status})`);
    assert(typeof data18.totalStudentsWithProfiles === "number", "Reports totalStudentsWithProfiles count");
    assert(Array.isArray(data18.interestInsights), "Reports interestInsights array");
    assert(Array.isArray(data18.skillInsights), "Reports skillInsights array");
    assert(Array.isArray(data18.suggestedCommittees), "Reports suggestedCommittees array");

    // =========================================================================
    // TEST 19: Non-admin users cannot access Admin insights APIs (HTTP 403)
    // =========================================================================
    console.log("\n▶ TEST 19: Non-admin users cannot access Admin insights APIs (HTTP 403)");
    const res19Student = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    assert(res19Student.status === 403, `Student access rejected with HTTP 403 (got ${res19Student.status})`);

    const res19Chair = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    assert(res19Chair.status === 403, `Chairperson access rejected with HTTP 403 (got ${res19Chair.status})`);

    // =========================================================================
    // TEST 20: Interest and skill counts represent distinct active students accurately
    // =========================================================================
    console.log("\n▶ TEST 20: Interest & skill counts represent distinct active students accurately");
    // Ensure student1 has drone photography
    await User.findByIdAndUpdate(student1._id, {
      interests: ["drone photography", "drone photography"], // duplicate in doc
      skills: ["python"],
    });

    const res20 = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data20 = await res20.json();
    const droneInsight = data20.interestInsights.find((i) => i.name === "drone photography");
    // Student 1 and Student 2 both have 'drone photography' (active). Inactive student has it too.
    // Count should be EXACTLY 2 (distinct active students, excluding duplicates and inactive student)!
    assert(droneInsight?.studentCount === 2, `Distinct active count for 'drone photography' is 2 (got ${droneInsight?.studentCount})`);

    // =========================================================================
    // TEST 21: Existing committee coverage is identified accurately
    // =========================================================================
    console.log("\n▶ TEST 21: Existing committee coverage is identified accurately");
    const uniqueCoverageTag = `micro_robotics_${timestamp}`;
    commRobotics.tags.push(uniqueCoverageTag);
    await commRobotics.save();

    await User.findByIdAndUpdate(student1._id, {
      interests: [uniqueCoverageTag],
      skills: [],
    });
    const res21 = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data21 = await res21.json();
    const uniqueTagInsight = data21.interestInsights.find((i) => i.name === uniqueCoverageTag.toLowerCase());
    assert(
      uniqueTagInsight?.coverageStatus === "strong" || uniqueTagInsight?.coverageStatus === "covered",
      `Interest identified as covered/strong (got ${uniqueTagInsight?.coverageStatus})`
    );
    assert(
      String(uniqueTagInsight?.matchingCommittee?._id) === String(commRobotics._id),
      "Matching committee points specifically to Robotics Society"
    );

    // =========================================================================
    // TEST 22: Uncovered interests appear as potential gaps
    // =========================================================================
    console.log("\n▶ TEST 22: Uncovered interests appear as potential gaps");
    const rareCustomInterest = `astronomy stargazing ${timestamp}`;
    await User.findByIdAndUpdate(student1._id, {
      interests: [rareCustomInterest],
      skills: [],
    });
    const res22 = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data22 = await res22.json();
    const gapInsight = data22.interestInsights.find((i) => i.name === rareCustomInterest.toLowerCase());
    assert(gapInsight?.gapStatus === "potential_gap", `Uncovered interest marked potential_gap (got ${gapInsight?.gapStatus})`);
    assert(gapInsight?.matchStrength === "absent", `Coverage strength marked absent (got ${gapInsight?.matchStrength})`);
    assert(
      data22.suggestedCommittees.some((s) => s.targetInterest === rareCustomInterest.toLowerCase()),
      "Appears in suggestedCommittees for Admin consideration"
    );

    // =========================================================================
    // TEST 23: Uncertain committee matches are flagged for review
    // =========================================================================
    console.log("\n▶ TEST 23: Uncertain committee matches are flagged for review");
    // "penetration testing" only briefly mentioned in Cyber Defenders description
    await User.findByIdAndUpdate(student1._id, {
      interests: ["penetration testing"],
      skills: [],
    });
    const res23 = await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data23 = await res23.json();
    const penTestInsight = data23.interestInsights.find((i) => i.name === "penetration testing");
    assert(
      penTestInsight?.matchStrength === "partial" || penTestInsight?.matchStrength === "uncertain",
      `Weak/uncertain match flagged properly (got matchStrength: ${penTestInsight?.matchStrength})`
    );

    // =========================================================================
    // TEST 24: System does not create committees or student request workflows automatically
    // =========================================================================
    console.log("\n▶ TEST 24: System does not create committees automatically");
    const commCountBefore = await Committee.countDocuments();
    // Re-query insights API
    await fetch(`${API_BASE}/analytics/student-interest-insights`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const commCountAfter = await Committee.countDocuments();
    assert(commCountBefore === commCountAfter, "Insights API is strictly read-only and does NOT create committees");

    // =========================================================================
    // TEST 25: Stage 2 Coordinator Authorization Correction
    // =========================================================================
    console.log("\n▶ TEST 25: Stage 2 Coordinator Authorization Correction");
    // Admin attempting to appoint Event Coordinator must be rejected with HTTP 403!
    const res25AdminAdd = await fetch(`${API_BASE}/events/${testEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ userId: activeMember._id }),
    });
    assert(
      res25AdminAdd.status === 403,
      `Admin appointment rejected with HTTP 403 Forbidden (got ${res25AdminAdd.status})`
    );

    // Chairperson appointing Event Coordinator succeeds!
    const res25ChairAdd = await fetch(`${API_BASE}/events/${testEvent._id}/coordinators`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chairToken}`,
      },
      body: JSON.stringify({ userId: activeMember._id }),
    });
    assert(
      res25ChairAdd.status === 200 || res25ChairAdd.status === 201,
      `Chairperson appointment succeeds with HTTP 200/201 (got ${res25ChairAdd.status})`
    );

    // Admin attempting to remove Event Coordinator must be rejected with HTTP 403!
    const res25AdminDel = await fetch(`${API_BASE}/events/${testEvent._id}/coordinators/${activeMember._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(
      res25AdminDel.status === 403,
      `Admin coordinator revocation rejected with HTTP 403 Forbidden (got ${res25AdminDel.status})`
    );

    // Chairperson removing Event Coordinator succeeds!
    const res25ChairDel = await fetch(`${API_BASE}/events/${testEvent._id}/coordinators/${activeMember._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${chairToken}` },
    });
    assert(
      res25ChairDel.status === 200,
      `Chairperson coordinator revocation succeeds with HTTP 200 (got ${res25ChairDel.status})`
    );

    // =========================================================================
    // FINAL RESULTS & CLEANUP
    // =========================================================================
    console.log("\n==========================================================================");
    console.log(`🎯 STAGE 3 TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
    console.log("==========================================================================\n");

  } catch (err) {
    console.error("Critical test execution failure:", err);
    failed++;
  } finally {
    console.log("🧹 Cleaning up temporary test entities...");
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

runStage3Suite();
