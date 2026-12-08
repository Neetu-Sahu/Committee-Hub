const express = require("express");
const Committee = require("../models/Committee");
const User = require("../models/User");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect, authorize, optionalAuth } = require("../middleware/auth");
const { rankCommitteesForUser } = require("../utils/matchScore");

const router = express.Router();

// Helper to check committee leadership access
function isCommitteeLeader(user, committee) {
  if (user.role === "admin") return true;
  const commId = String(committee._id || committee);
  if (user.role === "chairperson" || user.role === "committee_head") {
    return (
      String(user.assignedCommittee) === commId ||
      String(user.headOf) === commId ||
      String(committee.chairperson) === String(user._id) ||
      String(committee.head) === String(user._id)
    );
  }
  return false;
}

// Helper to check if user is strictly the Chairperson of this committee
function isStrictChairperson(user, committee) {
  const commId = String(committee._id || committee);
  return (
    String(committee.chairperson) === String(user._id) ||
    String(committee.head) === String(user._id) ||
    String(user.headOf) === commId ||
    (user.role === "chairperson" && String(user.assignedCommittee) === commId)
  );
}

// @route  GET /api/committees
// @desc   Directory of all committees. If the logged-in user is a student/fresher,
//         attach a matchScore and sort recommended-first.
router.get("/", optionalAuth, async (req, res) => {
  try {
    const { category, search } = req.query;
    const filter = { status: "active" };
    if (category) filter.category = category;
    if (search) filter.$text = { $search: search };

    const committees = await Committee.find(filter)
      .populate("chairperson", "name email avatarUrl branch year")
      .populate("coordinators", "name email avatarUrl branch year")
      .populate("head", "name email")
      .populate("facultyAdvisor", "name email")
      .lean();

    const withCounts = committees.map((c) => ({
      ...c,
      memberCount: c.members ? c.members.length : 0,
      coordinatorCount: c.coordinators ? c.coordinators.length : 0,
    }));

    if (req.user) {
      const userMemberships = await ClubMembership.find({
        user: req.user._id,
        status: "active",
      }).lean();

      const userAssignments = await EventCoordinatorAssignment.find({
        user: req.user._id,
        status: "active",
      })
        .populate("event", "title date status")
        .lean();

      const annotatedCommittees = withCounts.map((c) => {
        const commIdStr = String(c._id);
        const membership = userMemberships.find((m) => String(m.committee) === commIdStr);
        const isChair =
          (c.chairperson && String(c.chairperson._id || c.chairperson) === String(req.user._id)) ||
          (c.head && String(c.head._id || c.head) === String(req.user._id)) ||
          Boolean(membership && membership.isChairperson);
        const isCore = Boolean(membership && (membership.isCoreMember || membership.role === "core_member"));
        const commAssignments = userAssignments.filter((a) => String(a.committee) === commIdStr);
        const isCoord = commAssignments.length > 0;
        const isGeneralMember = Boolean(membership);

        let userRole = null;
        let userDesignation = null;
        if (isChair) {
          userRole = "chairperson";
          userDesignation = "👑 Chairperson";
        } else if (isCore) {
          userRole = "core_member";
          userDesignation = "⭐ Core Member";
        } else if (isCoord) {
          userRole = "coordinator";
          userDesignation = "⚡ Event Coordinator";
        } else if (isGeneralMember) {
          userRole = "member";
          userDesignation = "👥 Member";
        }

        return {
          ...c,
          userRole,
          userDesignation,
          isMyCommittee: Boolean(userRole),
          userCoordinatedEvents: commAssignments.map((a) => a.event).filter(Boolean),
        };
      });

      const ranked = rankCommitteesForUser(req.user, annotatedCommittees);
      return res.json(
        ranked.map((r) => ({
          ...r.committee,
          matchScore: r.score,
          recommended: r.score > 0,
        }))
      );
    }

    // Public / unauthenticated view (e.g. registration page)
    res.json(
      withCounts.map((c) => ({
        ...c,
        matchScore: 0,
        recommended: false,
      }))
    );
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch committees", error: err.message });
  }
});

// @route  GET /api/committees/:id
router.get("/:id", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id)
      .populate("chairperson", "name email avatarUrl branch year")
      .populate("coordinators", "name email avatarUrl branch year")
      .populate("head", "name email avatarUrl")
      .populate("facultyAdvisor", "name email")
      .populate("members", "name email branch year avatarUrl role");
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    // Multi-Club Architecture: Load official ClubMembership records
    const memberships = await ClubMembership.find({ committee: committee._id, status: "active" })
      .populate("user", "name email avatarUrl branch year")
      .lean();

    // Load active event coordinator assignments for this committee
    const activeCoordAssignments = await EventCoordinatorAssignment.find({
      committee: committee._id,
      status: "active",
    })
      .populate("event", "title date status")
      .populate("user", "name email")
      .lean();

    const commObj = committee.toObject();
    commObj.memberships = memberships;
    commObj.activeCoordAssignments = activeCoordAssignments;
    commObj.coreMembers = memberships.filter((m) => m.isCoreMember || m.role === "core_member").map((m) => m.user);

    res.json(commObj);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch committee", error: err.message });
  }
});

// @route  GET /api/committees/:id/eligible-coordinators
// @desc   Chairperson or Admin fetches all active committee CORE members eligible to coordinate events
router.get("/:id/eligible-coordinators", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can view eligible event coordinators.",
      });
    }

    // STRICT SPECIFICATION: Only Core Members are eligible to be appointed as Event Coordinators!
    const memberships = await ClubMembership.find({
      committee: committee._id,
      status: "active",
      $or: [{ isCoreMember: true }, { role: "core_member" }],
    })
      .populate("user", "name email branch year avatarUrl")
      .lean();

    const eligible = memberships
      .filter((m) => m.user)
      .map((m) => ({
        _id: m.user._id,
        name: m.user.name,
        email: m.user.email,
        branch: m.user.branch || "",
        year: m.user.year || 1,
        avatarUrl: m.user.avatarUrl || "",
        role: "core_member",
        isCoreMember: true,
        designation: "Core Member",
      }));

    res.json(eligible);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch eligible coordinators", error: err.message });
  }
});

// @route  POST /api/committees
// @desc   Create a new committee (admin only)
router.post("/", protect, authorize("admin"), async (req, res) => {
  try {
    const { name, category, description, logoUrl, tags, chairpersonId, headId } = req.body;
    if (!name || !description) {
      return res.status(400).json({ message: "Name and description are required" });
    }

    const assignedChair = chairpersonId || headId || null;

    const committee = await Committee.create({
      name,
      category,
      description,
      logoUrl: logoUrl || "",
      tags: (tags || []).map((t) => t.toLowerCase().trim()),
      chairperson: assignedChair,
      head: assignedChair,
      members: assignedChair ? [assignedChair] : [],
    });

    if (assignedChair) {
      await User.findByIdAndUpdate(assignedChair, {
        role: "chairperson",
        assignedCommittee: committee._id,
        headOf: committee._id,
        $addToSet: { committees: committee._id },
      });
    }

    res.status(201).json(committee);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "A committee with this name already exists" });
    }
    res.status(500).json({ message: "Failed to create committee", error: err.message });
  }
});

// @route  PUT /api/committees/:id
// @desc   Update committee details
router.put("/:id", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    if (!isCommitteeLeader(req.user, committee)) {
      return res.status(403).json({ message: "Forbidden: Not authorized to manage this committee" });
    }

    const editable = ["description", "logoUrl", "tags", "category"];
    if (req.user.role === "admin") {
      editable.push("name", "status");
    }

    for (const key of editable) {
      if (req.body[key] !== undefined) committee[key] = req.body[key];
    }
    await committee.save();
    res.json(committee);
  } catch (err) {
    res.status(500).json({ message: "Failed to update committee", error: err.message });
  }
});

// @route  POST /api/committees/:id/core-members
// @desc   Chairperson promotes an active member to Core Member
router.post("/:id/core-members", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Forbidden: Only the Chairperson of this club can appoint Core Members." });
    }

    const { userId } = req.body;
    if (!userId) return res.status(400).json({ message: "userId is required" });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Ensure user has active ClubMembership
    let membership = await ClubMembership.findOne({
      user: user._id,
      committee: committee._id,
      status: "active",
    });

    if (!membership) {
      // If user is already in committee.members, auto-create membership
      if (committee.members.some((m) => String(m) === String(user._id))) {
        membership = await ClubMembership.create({
          user: user._id,
          committee: committee._id,
          role: "member",
          status: "active",
        });
      } else {
        return res.status(400).json({
          message: "Eligibility Error: User must first be an active club member before being appointed as Core Member.",
        });
      }
    }

    membership.isCoreMember = true;
    membership.role = "core_member";
    membership.appointedBy = req.user._id;
    await membership.save();

    // Maintain committee coordinators array for backward compatibility
    await Committee.findByIdAndUpdate(committee._id, {
      $addToSet: { coordinators: user._id, members: user._id },
    });

    res.json({ message: `Successfully appointed ${user.name} as Core Member!`, membership });
  } catch (err) {
    res.status(500).json({ message: "Failed to appoint core member", error: err.message });
  }
});

// @route  DELETE /api/committees/:id/core-members/:userId
// @desc   Chairperson revokes Core Member status
router.delete("/:id/core-members/:userId", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Forbidden: Only the Chairperson of this club can revoke Core Member status." });
    }

    const targetUserId = req.params.userId;

    // Check if user is currently an active event coordinator in this committee
    const activeCoord = await EventCoordinatorAssignment.findOne({
      committee: committee._id,
      user: targetUserId,
      status: "active",
    }).populate("event", "title");

    if (activeCoord) {
      return res.status(400).json({
        message: `Cannot revoke this member while they are actively appointed as Event Coordinator for "${activeCoord.event?.title || "an event"}". Please remove them from the event's coordinators in that specific event first.`,
      });
    }

    // Revoke membership
    await ClubMembership.findOneAndUpdate(
      { user: targetUserId, committee: committee._id },
      { isCoreMember: false, role: "member", status: "removed" }
    );

    await Committee.findByIdAndUpdate(committee._id, {
      $pull: { coordinators: targetUserId, members: targetUserId },
    });

    await User.findByIdAndUpdate(targetUserId, {
      $pull: { committees: committee._id },
    });

    res.json({ message: "Core Member status revoked. Member reverted to regular student." });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove core member", error: err.message });
  }
});

// Backward-compatible aliases for coordinators routes
router.post("/:id/coordinators", protect, async (req, res) => {
  const committee = await Committee.findById(req.params.id);
  if (!committee) return res.status(404).json({ message: "Committee not found" });

  if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
    return res.status(403).json({ message: "Only chairperson or admin can appoint coordinators" });
  }

  const { userId } = req.body;
  const user = await User.findById(userId);
  if (!user) return res.status(404).json({ message: "User not found" });

  await ClubMembership.findOneAndUpdate(
    { user: user._id, committee: committee._id },
    { user: user._id, committee: committee._id, isCoreMember: true, role: "core_member", status: "active" },
    { upsert: true, new: true }
  );

  await Committee.findByIdAndUpdate(committee._id, {
    $addToSet: { coordinators: user._id, members: user._id },
  });

  res.json({ message: `Assigned ${user.name} as Coordinator` });
});

router.delete("/:id/coordinators/:userId", protect, async (req, res) => {
  const committee = await Committee.findById(req.params.id);
  if (!committee) return res.status(404).json({ message: "Committee not found" });

  if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
    return res.status(403).json({ message: "Only chairperson or admin can remove coordinators" });
  }

  const targetUserId = req.params.userId;
  await ClubMembership.findOneAndUpdate(
    { user: targetUserId, committee: committee._id },
    { isCoreMember: false, role: "member" }
  );

  await EventCoordinatorAssignment.updateMany(
    { user: targetUserId, committee: committee._id, status: "active" },
    { status: "revoked", revokedAt: new Date(), revokedBy: req.user._id }
  );

  await Committee.findByIdAndUpdate(committee._id, {
    $pull: { coordinators: targetUserId },
  });

  res.json({ message: "Coordinator removed and reverted to member" });
});

// @route  POST /api/committees/:id/members
// @desc   Directly add member (Chairperson or Admin)
router.post("/:id/members", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    if (!isStrictChairperson(req.user, committee) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Only chairperson or admin can add members" });
    }

    const { userId } = req.body;
    if (!userId) return res.status(400).json({ message: "userId is required" });

    await ClubMembership.findOneAndUpdate(
      { user: userId, committee: committee._id },
      { user: userId, committee: committee._id, role: "member", isCoreMember: false, status: "active" },
      { upsert: true, new: true }
    );

    await Committee.findByIdAndUpdate(committee._id, {
      $addToSet: { members: userId },
    });

    await User.findByIdAndUpdate(userId, {
      $addToSet: { committees: committee._id },
    });

    res.json({ message: "Member added successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to add member", error: err.message });
  }
});

// @route  DELETE /api/committees/:id/members/:userId
// @desc   Remove member (Chairperson or Admin)
router.delete("/:id/members/:userId", protect, async (req, res) => {
  try {
    const committee = await Committee.findById(req.params.id);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    const isChair = isStrictChairperson(req.user, committee);
    const isAdmin = req.user.role === "admin";
    if (!isChair && !isAdmin) {
      return res.status(403).json({ message: "Only Chairperson or Admin can remove members" });
    }

    const targetUserId = req.params.userId;

    // Check if user is currently an active event coordinator in this committee
    const activeCoord = await EventCoordinatorAssignment.findOne({
      committee: committee._id,
      user: targetUserId,
      status: "active",
    }).populate("event", "title");

    if (activeCoord) {
      return res.status(400).json({
        message: `Cannot revoke this member while they are actively appointed as Event Coordinator for "${activeCoord.event?.title || "an event"}". Please remove them from the event's coordinators in that specific event first.`,
      });
    }

    // Mark ClubMembership as removed
    await ClubMembership.findOneAndUpdate(
      { user: targetUserId, committee: committee._id },
      { status: "removed", isCoreMember: false }
    );

    // Revoke any active EventCoordinatorAssignments in this club
    await EventCoordinatorAssignment.updateMany(
      { user: targetUserId, committee: committee._id, status: "active" },
      { status: "revoked", revokedAt: new Date(), revokedBy: req.user._id }
    );

    // Remove from members and coordinators
    await Committee.findByIdAndUpdate(committee._id, {
      $pull: { members: targetUserId, coordinators: targetUserId },
    });

    await User.findByIdAndUpdate(targetUserId, {
      $pull: { committees: committee._id },
    });

    res.json({ message: "Member removed from committee" });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove member", error: err.message });
  }
});

// @route  DELETE /api/committees/:id
router.delete("/:id", protect, authorize("admin"), async (req, res) => {
  await Committee.findByIdAndUpdate(req.params.id, { status: "archived" });
  res.json({ message: "Committee archived" });
});

module.exports = router;
