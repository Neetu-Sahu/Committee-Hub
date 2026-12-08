const express = require("express");
const Meeting = require("../models/Meeting");
const Committee = require("../models/Committee");
const Event = require("../models/Event");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect } = require("../middleware/auth");

const router = express.Router();

// Helper to check if a user is Chairperson for a committee
async function checkIsChairperson(user, committeeId) {
  if (!user || !committeeId) return false;
  const commId = String(committeeId._id || committeeId);
  const userId = String(user._id || user);

  // Check Committee model directly
  const committee = await Committee.findById(commId);
  if (!committee) return false;

  if (
    String(committee.chairperson) === userId ||
    String(committee.head) === userId
  ) {
    return true;
  }

  // Check User headOf or assignedCommittee
  if (
    String(user.headOf) === commId ||
    ((user.role === "chairperson" || user.activeRole === "chairperson") &&
      String(user.assignedCommittee) === commId)
  ) {
    return true;
  }

  // Check ClubMembership
  const membership = await ClubMembership.findOne({
    user: userId,
    committee: commId,
    isChairperson: true,
    status: "active",
  });
  if (membership) return true;

  return false;
}

// @route  GET /api/meetings
// @desc   List meetings with strict Role-Based Visibility:
//         - Chairperson of club: sees ALL club meetings & ALL event-specific meetings of their club
//         - Event Coordinator: sees club-wide meetings + event-specific meetings for their assigned event(s)
//         - Club Member: sees club-wide meetings only
//         - Non-member students: ZERO meetings
//         - Admin: Read-only institutional oversight
router.get("/", protect, async (req, res) => {
  try {
    const { committee: requestedCommitteeId, event: requestedEventId } = req.query;

    // 1. Admin / Faculty Advisor read-only oversight
    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      const filter = {};
      if (requestedCommitteeId) {
        filter.$or = [
          { committee: requestedCommitteeId },
          { targetCommittee: requestedCommitteeId },
        ];
      }
      if (requestedEventId) {
        filter.event = requestedEventId;
      }
      const meetings = await Meeting.find(filter)
        .populate("committee", "name category logoUrl chairperson")
        .populate("event", "title date venue assignedCoordinators")
        .populate("createdBy", "name email role")
        .sort({ date: 1 });
      return res.json(meetings);
    }

    // 2. Discover clubs where user is Chairperson
    const chairMemberships = await ClubMembership.find({
      user: req.user._id,
      isChairperson: true,
      status: "active",
    });
    const chairCommittees = await Committee.find({
      $or: [{ chairperson: req.user._id }, { head: req.user._id }],
    });
    const chairClubIds = new Set([
      ...chairMemberships.map((m) => String(m.committee)),
      ...chairCommittees.map((c) => String(c._id)),
    ]);
    if (req.user.headOf) chairClubIds.add(String(req.user.headOf));
    if (req.user.assignedCommittee && (req.user.role === "chairperson" || req.user.activeRole === "chairperson")) {
      chairClubIds.add(String(req.user.assignedCommittee));
    }

    // 3. Discover events where user is an active Event Coordinator
    const activeAssignments = await EventCoordinatorAssignment.find({
      user: req.user._id,
      status: "active",
    });
    const coordinatorEventIds = new Set(activeAssignments.map((a) => String(a.event)));

    // Also check events where assignedCoordinators array contains user._id
    const assignedEvents = await Event.find({ assignedCoordinators: req.user._id });
    for (const ev of assignedEvents) {
      coordinatorEventIds.add(String(ev._id));
    }

    // 4. Discover clubs where user is an active Member (general member or core member)
    const activeMemberships = await ClubMembership.find({
      user: req.user._id,
      status: "active",
    });
    const memberClubIds = new Set(activeMemberships.map((m) => String(m.committee)));
    for (const c of req.user.committees || []) {
      memberClubIds.add(String(c));
    }
    // Also include committees where user is chairperson
    for (const cId of chairClubIds) {
      memberClubIds.add(cId);
    }

    // Build visibility query conditions
    const visibilityConditions = [];

    // Condition A: Any meeting belonging to a committee where user is Chairperson
    if (chairClubIds.size > 0) {
      visibilityConditions.push({
        $or: [
          { committee: { $in: Array.from(chairClubIds) } },
          { targetCommittee: { $in: Array.from(chairClubIds) } },
        ],
      });
    }

    // Condition B: Club-wide meetings for any committee where user is an active Member
    if (memberClubIds.size > 0) {
      visibilityConditions.push({
        $or: [
          { committee: { $in: Array.from(memberClubIds) } },
          { targetCommittee: { $in: Array.from(memberClubIds) } },
        ],
        meetingType: { $in: ["club", "all_members"] },
      });
    }

    // Condition C: Event-specific meetings for any event where user is an active Coordinator
    if (coordinatorEventIds.size > 0) {
      visibilityConditions.push({
        event: { $in: Array.from(coordinatorEventIds) },
        meetingType: { $in: ["event", "coordinators_only"] },
      });
    }

    if (visibilityConditions.length === 0) {
      return res.json([]);
    }

    let query = { $or: visibilityConditions };

    if (requestedCommitteeId) {
      query = {
        $and: [
          query,
          {
            $or: [
              { committee: requestedCommitteeId },
              { targetCommittee: requestedCommitteeId },
            ],
          },
        ],
      };
    }

    if (requestedEventId) {
      query = {
        $and: [query, { event: requestedEventId }],
      };
    }

    const meetings = await Meeting.find(query)
      .populate("committee", "name category logoUrl chairperson")
      .populate("event", "title date venue assignedCoordinators")
      .populate("createdBy", "name email role")
      .sort({ date: 1 });

    res.json(meetings);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch meetings", error: err.message });
  }
});

// @route  POST /api/meetings
// @desc   Chairperson schedules a meeting:
//         - Club-specific meeting: Visible to all members of this club
//         - Event-specific meeting: Visible to active Event Coordinators of this event
//         - System Admin cannot schedule meetings
router.post("/", protect, async (req, res) => {
  try {
    const {
      title,
      agenda,
      date,
      time,
      startTime,
      endTime,
      venue,
      meetingLink,
      locationType,
      committeeId,
      targetCommitteeId,
      meetingType,
      eventId,
    } = req.body;

    const targetCommId = committeeId || targetCommitteeId;

    // Check if user is strictly the Chairperson of this club
    const isChair = await checkIsChairperson(req.user, targetCommId);

    if (!isChair) {
      if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
        return res.status(403).json({
          message: "Forbidden: Administrators do not schedule meetings. Meetings are scheduled directly by Committee Chairpersons.",
        });
      }
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can schedule committee meetings.",
      });
    }

    if (!title || !agenda || !date) {
      return res.status(400).json({ message: "Title, agenda, and date are required" });
    }

    const committee = await Committee.findById(targetCommId);
    if (!committee) {
      return res.status(404).json({ message: "Selected committee not found." });
    }

    const finalMeetingType =
      meetingType === "event" || meetingType === "coordinators_only" ? "event" : "club";
    let linkedEvent = null;

    if (finalMeetingType === "event") {
      const targetEventId = eventId || req.body.event;
      if (!targetEventId) {
        return res.status(400).json({
          message: "An event must be selected for an event-specific meeting.",
        });
      }
      linkedEvent = await Event.findById(targetEventId);
      if (!linkedEvent) {
        return res.status(404).json({ message: "Specified event not found." });
      }
      if (String(linkedEvent.committee) !== String(committee._id)) {
        return res.status(400).json({
          message: "The specified event does not belong to this committee.",
        });
      }
    }

    const meeting = await Meeting.create({
      title: title.trim(),
      agenda: agenda.trim(),
      date,
      time: time || startTime || "",
      startTime: startTime || time || "",
      endTime: endTime || "",
      venue: venue || (finalMeetingType === "event" ? "Event Control Room" : "Society Meeting Room"),
      meetingLink: meetingLink || "",
      locationType: locationType || (meetingLink ? "online" : "in_person"),
      committee: committee._id,
      targetCommittee: committee._id,
      meetingType: finalMeetingType,
      event: linkedEvent ? linkedEvent._id : null,
      createdBy: req.user._id,
      status: "scheduled",
    });

    const populated = await Meeting.findById(meeting._id)
      .populate("committee", "name category logoUrl chairperson")
      .populate("event", "title date venue assignedCoordinators")
      .populate("createdBy", "name email role");

    return res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to schedule meeting", error: err.message });
  }
});

// @route  PUT /api/meetings/:id
// @desc   Chairperson updates meeting details or status
router.put("/:id", protect, async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    const targetCommId = meeting.committee || meeting.targetCommittee;
    const isChair = await checkIsChairperson(req.user, targetCommId);
    if (!isChair) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can modify meetings.",
      });
    }

    const allowed = [
      "title",
      "agenda",
      "date",
      "time",
      "startTime",
      "endTime",
      "venue",
      "meetingLink",
      "locationType",
      "status",
      "meetingType",
      "event",
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        meeting[key] = req.body[key];
      }
    }

    await meeting.save();
    const updated = await Meeting.findById(meeting._id)
      .populate("committee", "name category logoUrl chairperson")
      .populate("event", "title date venue assignedCoordinators")
      .populate("createdBy", "name email role");

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: "Failed to update meeting", error: err.message });
  }
});

// @route  DELETE /api/meetings/:id
// @desc   Chairperson cancels/removes a meeting
router.delete("/:id", protect, async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    const targetCommId = meeting.committee || meeting.targetCommittee;
    const isChair = await checkIsChairperson(req.user, targetCommId);
    if (!isChair) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can cancel meetings.",
      });
    }

    await meeting.deleteOne();
    res.json({ message: "Meeting removed successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete meeting", error: err.message });
  }
});

module.exports = router;
