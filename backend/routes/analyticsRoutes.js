const express = require("express");
const User = require("../models/User");
const Committee = require("../models/Committee");
const JoinRequest = require("../models/JoinRequest");
const { protect, authorize } = require("../middleware/auth");
const { termMatchesCategory, wordMatchesText } = require("../utils/matchScore");

const router = express.Router();

function capitalize(str) {
  if (!str) return "";
  return str
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Evaluates how well existing active committees cover a specific interest or skill tag.
 * Returns: { bestCommittee, matchStrength, coverageStatus, gapStatus, suggestion, score }
 */
function evaluateCoverage(term, studentCount, committees) {
  const normTerm = (term || "").toString().toLowerCase().trim();
  if (!normTerm || !committees || committees.length === 0) {
    return {
      bestCommittee: null,
      matchStrength: "absent",
      coverageStatus: "absent",
      gapStatus: "potential_gap",
      suggestion: `No existing committee covers this topic (${studentCount} student${studentCount > 1 ? "s" : ""}). Candidate for a new committee.`,
      score: 0,
    };
  }

  let bestComm = null;
  let bestScore = 0;
  let bestReason = "";

  for (const c of committees) {
    let commScore = 0;
    let reason = "";

    const cTags = (c.tags || []).map((t) => (t || "").toString().toLowerCase().trim());
    const cName = (c.name || "").toString().toLowerCase();
    const cDesc = (c.description || "").toString().toLowerCase();
    const cCat = (c.category || "").toString().toLowerCase();

    // 1. Tag match (Score: 10 - Strong)
    if (cTags.some((t) => t === normTerm || wordMatchesText(normTerm, t))) {
      commScore = 10;
      reason = "Direct committee tag match";
    }
    // 2. Name match (Score: 9 - Strong)
    else if (wordMatchesText(normTerm, cName)) {
      commScore = 9;
      reason = "Prominent in committee name";
    }
    // 3. Category match (Score: 7 - Strong/Partial)
    else if (termMatchesCategory(normTerm, cCat)) {
      commScore = 7;
      reason = `Matches committee category (${c.category})`;
    }
    // 4. Description match (Score: 3 to 5 - Partial or Uncertain)
    else if (wordMatchesText(normTerm, cDesc)) {
      // If the term is multi-word or description mentions it clearly
      if (normTerm.length >= 4 && !["general", "other", "work"].includes(normTerm)) {
        commScore = 5;
        reason = "Mentioned in committee description";
      } else {
        commScore = 3;
        reason = "Brief mention in description (uncertain)";
      }
    }

    if (commScore > bestScore) {
      bestScore = commScore;
      bestComm = c;
      bestReason = reason;
    }
  }

  if (bestScore >= 7) {
    return {
      bestCommittee: {
        _id: bestComm._id,
        name: bestComm.name,
        category: bestComm.category,
      },
      matchStrength: "strong",
      coverageStatus: "strong",
      gapStatus: "adequate",
      suggestion: `Well covered by ${bestComm.name} (${bestReason}).`,
      score: bestScore,
    };
  } else if (bestScore >= 5) {
    return {
      bestCommittee: {
        _id: bestComm._id,
        name: bestComm.name,
        category: bestComm.category,
      },
      matchStrength: "partial",
      coverageStatus: "partial",
      gapStatus: studentCount >= 8 ? "potential_gap" : "adequate",
      suggestion: `Partially covered by ${bestComm.name} (${bestReason}). Monitor if dedicated club is needed.`,
      score: bestScore,
    };
  } else if (bestScore >= 3) {
    return {
      bestCommittee: {
        _id: bestComm._id,
        name: bestComm.name,
        category: bestComm.category,
      },
      matchStrength: "uncertain",
      coverageStatus: "uncertain",
      gapStatus: "under_review",
      suggestion: `Possible match with ${bestComm.name}, but coverage is uncertain. Flagged for Admin review.`,
      score: bestScore,
    };
  }

  return {
    bestCommittee: null,
    matchStrength: "absent",
    coverageStatus: "absent",
    gapStatus: "potential_gap",
    suggestion: `No existing committee covers this topic (${studentCount} student${studentCount > 1 ? "s" : ""}). Strong candidate for Admin to form a new committee.`,
    score: 0,
  };
}

// Inferred category for suggested committees
function inferCategory(term) {
  const t = (term || "").toLowerCase();
  if (termMatchesCategory(t, "technical")) return "technical";
  if (termMatchesCategory(t, "cultural")) return "cultural";
  if (termMatchesCategory(t, "sports")) return "sports";
  if (termMatchesCategory(t, "literary")) return "literary";
  if (termMatchesCategory(t, "social")) return "social";
  if (termMatchesCategory(t, "research")) return "research";
  if (termMatchesCategory(t, "placement")) return "placement";
  return "other";
}

// @route  GET /api/analytics/overview
// @desc   Basic counts for the admin dashboard
router.get("/overview", protect, authorize("admin", "faculty_advisor"), async (req, res) => {
  try {
    const [userCount, committeeCount, freshersPendingOnboarding] = await Promise.all([
      User.countDocuments({ status: "active" }),
      Committee.countDocuments({ status: "active" }),
      User.countDocuments({ role: { $in: ["student", "fresher"] }, onboardingComplete: false, status: "active" }),
    ]);
    res.json({ userCount, committeeCount, freshersPendingOnboarding });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch overview metrics", error: err.message });
  }
});

// @route  GET /api/analytics/student-interest-insights
// @desc   Comprehensive Student Interest & Skills Insights for College Admin:
//         - Aggregates distinct active students per interest and skill
//         - Assesses coverage against active committee name, category, description, and tags
//         - Classifies matches into strong, partial, uncertain, or absent
//         - Surfaces potential gaps and committee recommendations for Admin consideration
router.get("/student-interest-insights", protect, authorize("admin", "faculty_advisor"), async (req, res) => {
  try {
    // Only aggregate verified active students to prevent distorted data
    const activeStudentFilter = {
      status: "active",
      isVerified: true,
      role: { $in: ["student", "fresher", "member", "core_member"] },
    };

    // 1. Total surveyed students
    const totalStudentsSurveyed = await User.countDocuments({
      ...activeStudentFilter,
      $or: [
        { interests: { $exists: true, $ne: [] } },
        { skills: { $exists: true, $ne: [] } },
      ],
    });

    // 2. Aggregate distinct students per interest
    const interestCounts = await User.aggregate([
      { $match: { ...activeStudentFilter, interests: { $exists: true, $ne: [] } } },
      { $project: { uniqueInterests: { $setUnion: ["$interests", []] } } },
      { $unwind: "$uniqueInterests" },
      { $match: { uniqueInterests: { $ne: "" } } },
      { $group: { _id: "$uniqueInterests", studentCount: { $sum: 1 } } },
      { $sort: { studentCount: -1, _id: 1 } },
    ]);

    // 3. Aggregate distinct students per skill
    const skillCounts = await User.aggregate([
      { $match: { ...activeStudentFilter, skills: { $exists: true, $ne: [] } } },
      { $project: { uniqueSkills: { $setUnion: ["$skills", []] } } },
      { $unwind: "$uniqueSkills" },
      { $match: { uniqueSkills: { $ne: "" } } },
      { $group: { _id: "$uniqueSkills", studentCount: { $sum: 1 } } },
      { $sort: { studentCount: -1, _id: 1 } },
    ]);

    // 4. Fetch all active committees with relevant matching attributes
    const committees = await Committee.find({ status: "active" })
      .select("name category description tags members coordinators")
      .lean();

    // 5. Evaluate coverage for Interests
    const interestInsights = interestCounts.map((row) => {
      const term = row._id;
      const count = row.studentCount;
      const coverage = evaluateCoverage(term, count, committees);

      return {
        name: term,
        type: "interest",
        studentCount: count,
        coverageStatus: coverage.coverageStatus, // strong | partial | uncertain | absent
        matchStrength: coverage.matchStrength,   // strong | partial | uncertain | absent
        matchingCommittee: coverage.bestCommittee,
        gapStatus: coverage.gapStatus,           // adequate | potential_gap | under_review
        suggestion: coverage.suggestion,
      };
    });

    // 6. Evaluate coverage for Skills
    const skillInsights = skillCounts.map((row) => {
      const term = row._id;
      const count = row.studentCount;
      const coverage = evaluateCoverage(term, count, committees);

      return {
        name: term,
        type: "skill",
        studentCount: count,
        coverageStatus: coverage.coverageStatus,
        matchStrength: coverage.matchStrength,
        matchingCommittee: coverage.bestCommittee,
        gapStatus: coverage.gapStatus,
        suggestion: coverage.suggestion,
      };
    });

    // 7. Extract potential committee suggestions for Admin consideration
    // (Only for absent coverage or severe under-coverage with student demand)
    const suggestedCommittees = [];
    const seenSuggested = new Set();

    for (const item of interestInsights) {
      if (item.gapStatus === "potential_gap" && item.studentCount >= 1 && !seenSuggested.has(item.name)) {
        seenSuggested.add(item.name);
        const inferredCat = inferCategory(item.name);
        suggestedCommittees.push({
          suggestedName: `${capitalize(item.name)} Club`,
          targetInterest: item.name,
          category: inferredCat,
          studentCount: item.studentCount,
          reason: `${item.studentCount} student${item.studentCount > 1 ? "s" : ""} expressed interest in "${item.name}" with zero or inadequate committee coverage.`,
          confidence: "potential_suggestion",
        });
      }
    }

    const potentialGapCount = interestInsights.filter((i) => i.gapStatus === "potential_gap").length;
    const underReviewCount = interestInsights.filter((i) => i.gapStatus === "under_review").length;
    const coveredCount = interestInsights.filter((i) => i.gapStatus === "adequate").length;

    res.json({
      generatedAt: new Date(),
      totalStudentsWithProfiles: totalStudentsSurveyed,
      totalInterestsTracked: interestInsights.length,
      totalSkillsTracked: skillInsights.length,
      potentialGapCount,
      underReviewCount,
      coveredCount,
      topInterests: interestInsights.slice(0, 10),
      topSkills: skillInsights.slice(0, 10),
      interestInsights,
      skillInsights,
      suggestedCommittees,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to generate student interest insights", error: err.message });
  }
});

// @route  GET /api/analytics/interest-gap
// @desc   Backward-compatible interest gap report for Admin
router.get("/interest-gap", protect, authorize("admin", "faculty_advisor"), async (req, res) => {
  try {
    const activeStudentFilter = {
      status: "active",
      isVerified: true,
      role: { $in: ["student", "fresher", "member", "core_member"] },
    };

    const interestCounts = await User.aggregate([
      { $match: { ...activeStudentFilter, interests: { $exists: true, $ne: [] } } },
      { $project: { uniqueInterests: { $setUnion: ["$interests", []] } } },
      { $unwind: "$uniqueInterests" },
      { $match: { uniqueInterests: { $ne: "" } } },
      { $group: { _id: "$uniqueInterests", studentCount: { $sum: 1 } } },
      { $sort: { studentCount: -1, _id: 1 } },
    ]);

    const committees = await Committee.find({ status: "active" })
      .select("name category description tags members")
      .lean();

    const gapReport = interestCounts.map((row) => {
      const tag = row._id;
      const count = row.studentCount;
      const coverage = evaluateCoverage(tag, count, committees);

      const existingCommitteesCount = coverage.bestCommittee ? (coverage.matchStrength === "strong" ? 1 : 0) : 0;
      const gapScore = Math.round((count / (existingCommitteesCount + 1)) * 10) / 10;

      return {
        tag,
        studentCount: count,
        existingCommittees: existingCommitteesCount,
        matchStrength: coverage.matchStrength,
        matchingCommittee: coverage.bestCommittee,
        gapScore,
        suggestion: coverage.suggestion,
      };
    });

    gapReport.sort((a, b) => b.gapScore - a.gapScore);

    const totalSurveyed = await User.countDocuments({
      ...activeStudentFilter,
      interests: { $exists: true, $ne: [] },
    });

    res.json({
      generatedAt: new Date(),
      totalStudentsSurveyed: totalSurveyed,
      gaps: gapReport,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to compute interest gap", error: err.message });
  }
});

// @route  GET /api/analytics/pending-join-requests
router.get(
  "/pending-join-requests",
  protect,
  authorize("admin", "faculty_advisor"),
  async (req, res) => {
    const count = await JoinRequest.countDocuments({ status: "pending" });
    res.json({ pendingCount: count });
  }
);

module.exports = router;
