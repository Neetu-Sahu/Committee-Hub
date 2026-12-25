const express = require("express");
const Notice = require("../models/Notice");
const Committee = require("../models/Committee");
const Event = require("../models/Event");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect } = require("../middleware/auth");

const router = express.Router();

// @route  GET /api/notices
// @desc   Student-facing feed. Optional ?committee=id or ?mine=true
router.get("/", protect, async (req, res) => {
  try {
    const { committee, mine } = req.query;
    let filter = {};

    if (committee) {
      filter.committee = committee;
    } else if (mine === "true") {
      // User's committees + institute-wide notices
      filter = {
        $or: [
          { committee: { $in: req.user.committees || [] } },
          { isInstituteWide: true },
        ],
      };
    }

    const notices = await Notice.find(filter)
      .populate("committee", "name logoUrl category")
      .populate("createdBy", "name role")
      .sort({ pinned: -1, createdAt: -1 })
      .limit(100);
    res.json(notices);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch notices", error: err.message });
  }
});

// @route  POST /api/notices
// @desc   Post a notice (Chairperson or Event Coordinator publishes official circular)
router.post("/", protect, async (req, res) => {
  try {
    const {
      committeeId,
      eventId,
      title,
      content,
      attachmentUrl,
      attachmentName,
      attachmentType,
      pinned,
      isInstituteWide,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Notice Topic / Title is required" });
    }

    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      return res.status(403).json({
        message: "Administrators do not post notices. Committee notices are published by committee chairpersons and coordinators.",
      });
    }

    let targetCommitteeId = committeeId || req.user.assignedCommittee || req.user.headOf;

    // Check if user is a Chairperson
    let isChair = false;
    if (targetCommitteeId) {
      const committee = await Committee.findById(targetCommitteeId);
      if (committee) {
        const membership = await ClubMembership.findOne({
          user: req.user._id,
          committee: committee._id,
          status: "active",
        });

        isChair =
          String(committee.chairperson) === String(req.user._id) ||
          String(committee.head) === String(req.user._id) ||
          String(req.user.headOf) === String(committee._id) ||
          ((req.user.role === "chairperson" || req.user.role === "committee_head") &&
            String(req.user.assignedCommittee) === String(committee._id)) ||
          Boolean(membership && membership.isChairperson);
      }
    }

    let targetEvent = null;

    // Strict Coordinator Rule: If user is only a Coordinator (not Chairperson), they can ONLY post notices for their assigned event!
    if (!isChair) {
      if (!eventId) {
        return res.status(400).json({
          message: "As an Event Coordinator, you must select your specific assigned event to publish a notice.",
        });
      }

      targetEvent = await Event.findById(eventId);
      if (!targetEvent) {
        return res.status(404).json({ message: "Assigned event not found" });
      }

      const activeAssignment = await EventCoordinatorAssignment.findOne({
        user: req.user._id,
        event: targetEvent._id,
        status: "active",
      });

      const isAssigned =
        Boolean(activeAssignment) ||
        String(targetEvent.assignedCoordinator) === String(req.user._id) ||
        (targetEvent.assignedCoordinators || []).some((c) => String(c) === String(req.user._id));

      if (!isAssigned) {
        return res.status(403).json({
          message: "Forbidden: You can only publish notices for events where you are an appointed Coordinator.",
        });
      }

      targetCommitteeId = targetEvent.committee;
    } else if (eventId) {
      // Chairperson optionally attaching to an event
      targetEvent = await Event.findById(eventId);
    }

    if (!targetCommitteeId) {
      return res.status(400).json({ message: "Committee ID is required for notices" });
    }

    const committee = await Committee.findById(targetCommitteeId);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    const notice = await Notice.create({
      committee: targetCommitteeId,
      event: targetEvent ? targetEvent._id : null,
      isInstituteWide: false,
      title: title.trim(),
      content: content ? content.trim() : "Official college circular softcopy document attached. Click to view full notice.",
      attachmentUrl: attachmentUrl || "",
      attachmentName: attachmentName || "",
      attachmentType: attachmentType || "",
      pinned: Boolean(pinned),
      createdBy: req.user._id,
    });

    if (targetEvent) {
      targetEvent.notice = notice._id;
      await targetEvent.save();
    }

    const populated = await Notice.findById(notice._id)
      .populate("committee", "name logoUrl category")
      .populate("event", "title date venue")
      .populate("createdBy", "name role");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to create notice", error: err.message });
  }
});

// @route  DELETE /api/notices/:id
router.delete("/:id", protect, async (req, res) => {
  try {
    const notice = await Notice.findById(req.params.id);
    if (!notice) return res.status(404).json({ message: "Notice not found" });

    const isAllowed =
      req.user.role === "admin" ||
      String(notice.createdBy) === String(req.user._id) ||
      (req.user.role === "chairperson" &&
        (String(req.user.assignedCommittee) === String(notice.committee) ||
          String(req.user.headOf) === String(notice.committee)));

    if (!isAllowed) return res.status(403).json({ message: "Forbidden" });

    await notice.deleteOne();
    res.json({ message: "Notice deleted" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete notice", error: err.message });
  }
});

module.exports = router;
