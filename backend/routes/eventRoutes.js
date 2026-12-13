const express = require("express");
const mongoose = require("mongoose");
const Event = require("../models/Event");
const Committee = require("../models/Committee");
const Notice = require("../models/Notice");
const User = require("../models/User");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect } = require("../middleware/auth");

const router = express.Router();

// Helper to check if user can manage events for this committee
function canManageEvent(user, committee) {
  const commId = String(committee._id || committee);
  if (user.role === "chairperson" || user.role === "coordinator" || user.role === "committee_head") {
    return (
      String(user.assignedCommittee) === commId ||
      String(user.headOf) === commId ||
      String(committee.chairperson) === String(user._id) ||
      (committee.coordinators || []).some((c) => String(c) === String(user._id))
    );
  }
  return false;
}

// Helper to check if user is strictly the Chairperson for this committee
function isStrictChairperson(user, committee) {
  if (!user || !committee) return false;
  // Admin is NOT a committee Chairperson
  if (user.role === "admin") return false;
  const commId = String(committee._id || committee);
  return (
    String(committee.chairperson) === String(user._id) ||
    String(committee.head) === String(user._id) ||
    String(user.headOf) === commId ||
    ((user.role === "chairperson" || user.role === "committee_head") &&
      String(user.assignedCommittee) === commId)
  );
}

// @route  GET /api/events
// @desc   Upcoming/past events feed with posters, optional ?committee=id&upcoming=true&mine=true&coordinated=true
router.get("/", protect, async (req, res) => {
  try {
    const { committee, upcoming, mine, coordinated } = req.query;
    let filter = {};
    if (committee) filter.committee = committee;
    if (upcoming === "true") filter.date = { $gte: new Date() };

    if (coordinated === "true") {
      const activeAssignments = await EventCoordinatorAssignment.find({
        user: req.user._id,
        status: "active",
      }).select("event");
      const assignedEventIds = activeAssignments.map((a) => a.event);

      filter.$or = [
        { assignedCoordinators: req.user._id },
        { assignedCoordinator: req.user._id },
        { _id: { $in: assignedEventIds } },
      ];
    } else if (mine === "true") {
      const activeAssignments = await EventCoordinatorAssignment.find({
        user: req.user._id,
        status: "active",
      }).select("event");
      const assignedEventIds = activeAssignments.map((a) => a.event);

      const activeMemberships = await ClubMembership.find({
        user: req.user._id,
        status: "active",
      }).select("committee");

      const userClubIds = [
        ...(req.user.committees || []).map(String),
        ...activeMemberships.map((m) => String(m.committee)),
        req.user.assignedCommittee ? String(req.user.assignedCommittee._id || req.user.assignedCommittee) : null,
        req.user.headOf ? String(req.user.headOf._id || req.user.headOf) : null,
      ].filter(Boolean);

      filter.$or = [
        { assignedCoordinators: req.user._id },
        { assignedCoordinator: req.user._id },
        { _id: { $in: assignedEventIds } },
        { committee: { $in: userClubIds } },
        { "attendance.student": req.user._id },
        { createdBy: req.user._id },
      ];
    }

    const events = await Event.find(filter)
      .populate("committee", "name logoUrl category chairperson")
      .populate("assignedCoordinator", "name email branch year avatarUrl")
      .populate("assignedCoordinators", "name email branch year avatarUrl")
      .populate("notice", "title content attachmentUrl")
      .populate("createdBy", "name role")
      .sort({ date: upcoming === "true" ? 1 : -1 })
      .limit(100);
    res.json(events);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch events", error: err.message });
  }
});

// @route  GET /api/events/:id
// @desc   Get single event details with full coordinator, committee, and notice information
router.get("/:id", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id)
      .populate({
        path: "committee",
        select: "name logoUrl category chairperson coordinators",
        populate: [
          { path: "chairperson", select: "name email branch year avatarUrl" },
          { path: "coordinators", select: "name email branch year avatarUrl" },
        ],
      })
      .populate("assignedCoordinator", "name email branch year avatarUrl")
      .populate("assignedCoordinators", "name email branch year avatarUrl")
      .populate("notice", "title content attachmentUrl createdAt")
      .populate("createdBy", "name role");

    if (!event) return res.status(404).json({ message: "Event not found" });

    // Only return strictly what was created for this event
    const eventObj = event.toObject();

    res.json(eventObj);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch event details", error: err.message });
  }
});

// @route  POST /api/events
// @desc   Create event (Chairperson, Coordinator, Admin) with optional multi-coordinator assignment
router.post("/", protect, async (req, res) => {
  try {
    const {
      committeeId,
      title,
      description,
      posterUrl,
      date,
      venue,
      registrationLink,
      assignedCoordinator,
      coordinatorIds,
      coordinatorEmails,
      noticeId,
    } = req.body;

    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      return res.status(403).json({
        message: "Administrators do not organize or schedule committee events. Event creation is handled by committee chairpersons.",
      });
    }

    let targetCommitteeId = committeeId || req.user.assignedCommittee || req.user.headOf;

    if (!targetCommitteeId || !title || !description || !date) {
      return res.status(400).json({ message: "Committee, title, description and date are required" });
    }

    const committee = await Committee.findById(targetCommitteeId);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    // Strict rule: Only Committee Chairperson can create events
    const isChair =
      String(committee.chairperson) === String(req.user._id) ||
      String(committee.head) === String(req.user._id) ||
      String(req.user.headOf) === String(committee._id) ||
      ((req.user.role === "chairperson" || req.user.role === "committee_head") &&
        String(req.user.assignedCommittee) === String(committee._id));

    if (!isChair) {
      return res.status(403).json({
        message: "Only Committee Chairpersons can create and schedule new events. Event Coordinators cannot create events.",
      });
    }

    // Extract all candidate coordinator identifiers
    let candidateIdentifiers = [];
    if (Array.isArray(coordinatorIds)) {
      candidateIdentifiers.push(...coordinatorIds);
    } else if (coordinatorIds) {
      candidateIdentifiers.push(coordinatorIds);
    }

    if (Array.isArray(coordinatorEmails)) {
      candidateIdentifiers.push(...coordinatorEmails);
    } else if (typeof coordinatorEmails === "string") {
      candidateIdentifiers.push(...coordinatorEmails.split(",").map((s) => s.trim()).filter(Boolean));
    }

    if (assignedCoordinator && !candidateIdentifiers.includes(assignedCoordinator)) {
      candidateIdentifiers.push(assignedCoordinator);
    }

    // Deduplicate candidate identifiers
    candidateIdentifiers = [...new Set(candidateIdentifiers.filter(Boolean))];

    const validCoordinatorUsers = [];

    for (const ident of candidateIdentifiers) {
      let candidateUser = null;
      if (mongoose.Types.ObjectId.isValid(ident)) {
        candidateUser = await User.findById(ident);
      }
      if (!candidateUser && typeof ident === "string" && ident.includes("@")) {
        candidateUser = await User.findOne({ email: ident.toLowerCase().trim() });
      }

      if (!candidateUser) {
        return res.status(400).json({
          message: `Coordinator assignment error: Candidate "${ident}" is not a registered user account.`,
        });
      }

      // Check active ClubMembership in target committee
      // CRITICAL SPECIFICATION: ONLY Core Members are eligible to be appointed as Event Coordinators!
      const membership = await ClubMembership.findOne({
        user: candidateUser._id,
        committee: committee._id,
        status: "active",
        $or: [{ isCoreMember: true }, { role: "core_member" }],
      });

      if (!membership) {
        return res.status(400).json({
          message: `Eligibility Error: Candidate "${candidateUser.name}" (${candidateUser.email}) is not an active Core Member of ${committee.name}. Only approved Core Members can be appointed as Event Coordinators.`,
        });
      }

      if (!validCoordinatorUsers.some((u) => String(u._id) === String(candidateUser._id))) {
        validCoordinatorUsers.push(candidateUser);
      }
    }

    const coordinatorUserIds = validCoordinatorUsers.map((u) => u._id);

    const event = await Event.create({
      committee: targetCommitteeId,
      title: title.trim(),
      description: description.trim(),
      posterUrl: posterUrl || "",
      date,
      venue: venue || "",
      registrationLink: registrationLink || "",
      assignedCoordinator: coordinatorUserIds[0] || (req.user.role === "coordinator" ? req.user._id : null),
      assignedCoordinators: coordinatorUserIds,
      notice: noticeId || null,
      createdBy: req.user._id,
    });

    // Create EventCoordinatorAssignment records for all valid coordinators
    for (const u of validCoordinatorUsers) {
      await EventCoordinatorAssignment.findOneAndUpdate(
        { event: event._id, user: u._id },
        {
          event: event._id,
          user: u._id,
          committee: targetCommitteeId,
          assignedBy: req.user._id,
          status: "active",
          assignedAt: new Date(),
          revokedAt: null,
          revokedBy: null,
        },
        { upsert: true, new: true }
      );
    }

    const populated = await Event.findById(event._id)
      .populate("committee", "name logoUrl category")
      .populate("assignedCoordinator", "name email branch year avatarUrl")
      .populate("assignedCoordinators", "name email branch year avatarUrl")
      .populate("createdBy", "name");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to create event", error: err.message });
  }
});

// @route  PUT /api/events/:id
// @desc   Update event details (EDITABLE TO CHAIRPERSON ONLY)
router.put("/:id", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const committee = await Committee.findById(event.committee);
    if (!committee) return res.status(404).json({ message: "Associated committee not found" });

    // Strictly editable to the Chairperson (or Admin) only
    if (!isStrictChairperson(req.user, committee)) {
      return res.status(403).json({
        message: "Forbidden: This event is editable by the committee chairperson only.",
      });
    }

    const editable = [
      "title",
      "description",
      "posterUrl",
      "date",
      "venue",
      "registrationLink",
      "assignedCoordinator",
      "notice",
    ];

    for (const key of editable) {
      if (req.body[key] !== undefined) {
        event[key] = req.body[key] === "" ? null : req.body[key];
      }
    }

    await event.save();

    const updated = await Event.findById(event._id)
      .populate("committee", "name logoUrl category")
      .populate("assignedCoordinator", "name email branch year avatarUrl")
      .populate("notice", "title content attachmentUrl")
      .populate("createdBy", "name role");

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: "Failed to update event", error: err.message });
  }
});

// @route  POST /api/events/:id/participate
// @desc   Student or Member registers/marks participation in an event
router.post("/:id/participate", protect, async (req, res) => {
  try {
    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      return res.status(400).json({
        message: "Administrators do not participate in committee events.",
      });
    }

    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const alreadyMarked = event.attendance.some(
      (a) => String(a.student) === String(req.user._id)
    );

    if (alreadyMarked) {
      return res.status(409).json({ message: "You are already registered for this event" });
    }

    event.attendance.push({
      student: req.user._id,
      studentName: req.user.name,
      attended: true,
      markedAt: new Date(),
    });

    await event.save();
    res.json({ message: "Successfully registered for event!", attendanceCount: event.attendance.length });
  } catch (err) {
    res.status(500).json({ message: "Failed to participate", error: err.message });
  }
});

// @route  POST /api/events/:id/attendance
// @desc   Coordinator or Chairperson marks attendance for an event
router.post("/:id/attendance", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).populate("committee");
    if (!event) return res.status(404).json({ message: "Event not found" });

    const isChair = isStrictChairperson(req.user, event.committee);
    const isCoord = await EventCoordinatorAssignment.exists({
      event: event._id,
      user: req.user._id,
      status: "active",
    });

    if (!isChair && !isCoord && req.user.role !== "admin") {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson or active Event Coordinator for this event can record attendance.",
      });
    }

    const { studentId, studentName, attended } = req.body;
    if (!studentId && !studentName) {
      return res.status(400).json({ message: "studentId or studentName is required" });
    }

    const existingIndex = event.attendance.findIndex(
      (a) => String(a.student) === String(studentId)
    );

    if (existingIndex > -1) {
      event.attendance[existingIndex].attended = attended !== false;
    } else {
      event.attendance.push({
        student: studentId || null,
        studentName: studentName || "Student",
        attended: attended !== false,
        markedAt: new Date(),
      });
    }

    await event.save();
    res.json(event);
  } catch (err) {
    res.status(500).json({ message: "Failed to record attendance", error: err.message });
  }
});

// @route  POST /api/events/:id/coordinators
// @desc   Chairperson appoints an active member (General or Core) as Event Coordinator
router.post("/:id/coordinators", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).populate("committee");
    if (!event) return res.status(404).json({ message: "Event not found" });

    // Stage 2 Authorization Correction:
    // Only the active Chairperson of this committee may appoint Event Coordinators.
    // Admin does NOT receive Chairperson coordinator-management privileges.
    if (!isStrictChairperson(req.user, event.committee)) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can appoint Event Coordinators.",
      });
    }

    const { userId, email, notes } = req.body;
    let candidateUser = null;

    if (userId) {
      candidateUser = await User.findById(userId);
    } else if (email) {
      candidateUser = await User.findOne({ email: email.toLowerCase().trim() });
    }

    if (!candidateUser) {
      return res.status(400).json({ message: "Candidate user not found or invalid identifier." });
    }

    // CRITICAL SPECIFICATION CHECK:
    // Only approved Core Members are eligible to be appointed as Event Coordinators.
    const membership = await ClubMembership.findOne({
      user: candidateUser._id,
      committee: event.committee._id,
      status: "active",
      $or: [{ isCoreMember: true }, { role: "core_member" }],
    });

    if (!membership) {
      return res.status(400).json({
        message: `Eligibility Error: Candidate "${candidateUser.name}" (${candidateUser.email}) is not an active Core Member of this committee. Only approved Core Members are eligible to be appointed as Event Coordinators.`,
      });
    }

    // Check for existing active assignment to prevent duplicate appointments
    const existingActive = await EventCoordinatorAssignment.findOne({
      event: event._id,
      user: candidateUser._id,
      status: "active",
    });

    if (existingActive) {
      return res.status(400).json({
        message: `Candidate "${candidateUser.name}" is already an active coordinator for this event.`,
      });
    }

    const assignment = await EventCoordinatorAssignment.findOneAndUpdate(
      { event: event._id, user: candidateUser._id },
      {
        event: event._id,
        user: candidateUser._id,
        committee: event.committee._id,
        assignedBy: req.user._id,
        status: "active",
        assignedAt: new Date(),
        revokedAt: null,
        revokedBy: null,
        notes: notes || "",
      },
      { upsert: true, new: true }
    ).populate("user", "name email branch year avatarUrl");

    // Maintain Event.assignedCoordinators and assignedCoordinator
    await Event.findByIdAndUpdate(event._id, {
      $addToSet: { assignedCoordinators: candidateUser._id },
      $set: event.assignedCoordinator ? {} : { assignedCoordinator: candidateUser._id },
    });

    res.status(201).json({
      message: `Successfully appointed ${assignment.user?.name || "Member"} as Event Coordinator for "${event.title}"!`,
      assignment,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to appoint event coordinator", error: err.message });
  }
});

// @route  DELETE /api/events/:id/coordinators/:userId
// @desc   Chairperson revokes Event Coordinator appointment for this event
router.delete("/:id/coordinators/:userId", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).populate("committee");
    if (!event) return res.status(404).json({ message: "Event not found" });

    // Stage 2 Authorization Correction:
    // Only the active Chairperson of this committee may revoke Event Coordinators.
    // Admin does NOT receive Chairperson coordinator-management privileges.
    if (!isStrictChairperson(req.user, event.committee)) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can revoke Event Coordinator appointments.",
      });
    }

    const targetUserId = req.params.userId;
    await EventCoordinatorAssignment.findOneAndUpdate(
      { event: event._id, user: targetUserId, status: "active" },
      {
        status: "revoked",
        revokedAt: new Date(),
        revokedBy: req.user._id,
      },
      { new: true }
    );

    // Remove from assignedCoordinators array
    await Event.findByIdAndUpdate(event._id, {
      $pull: { assignedCoordinators: targetUserId },
    });

    if (String(event.assignedCoordinator) === String(targetUserId)) {
      const nextActive = await EventCoordinatorAssignment.findOne({
        event: event._id,
        status: "active",
      });
      event.assignedCoordinator = nextActive ? nextActive.user : null;
      await event.save();
    }

    res.json({ message: "Event Coordinator appointment revoked successfully." });
  } catch (err) {
    res.status(500).json({ message: "Failed to revoke coordinator appointment", error: err.message });
  }
});

// @route  GET /api/events/:id/coordinators
// @desc   List all active Event Coordinators assigned to this event
router.get("/:id/coordinators", protect, async (req, res) => {
  try {
    const assignments = await EventCoordinatorAssignment.find({
      event: req.params.id,
      status: "active",
    }).populate("user", "name email branch year avatarUrl");

    res.json(assignments);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch event coordinators", error: err.message });
  }
});

// @route  DELETE /api/events/:id
// @desc   Delete event and remove all associated assignments, meetings, and records from everywhere
router.delete("/:id", protect, async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).populate("committee");
    if (!event) return res.status(404).json({ message: "Event not found" });

    if (!isStrictChairperson(req.user, event.committee) && req.user.role !== "admin") {
      return res.status(403).json({ message: "Forbidden: Events can only be deleted by the committee chairperson or admin" });
    }

    const eventId = event._id;

    // Clean up all associated coordinator assignments
    await EventCoordinatorAssignment.deleteMany({ event: eventId });

    // Clean up any associated winners in Hall of Fame
    try {
      const Winner = require("../models/Winner");
      await Winner.deleteMany({ event: eventId });
    } catch (e) {
      // Ignore if Winner model not yet initialized
    }

    // Clean up any event-specific scheduled meetings
    try {
      const Meeting = require("../models/Meeting");
      await Meeting.deleteMany({ event: eventId });
    } catch (e) {
      // Ignore
    }

    // Delete the event itself
    await event.deleteOne();

    res.json({ message: "Event and all its associated updates deleted successfully from everywhere." });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete event", error: err.message });
  }
});

module.exports = router;
