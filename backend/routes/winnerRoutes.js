const express = require("express");
const Winner = require("../models/Winner");
const Committee = require("../models/Committee");
const Event = require("../models/Event");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect } = require("../middleware/auth");

const router = express.Router();

// @route  GET /api/winners
// @desc   Hall of Fame feed (Publicly viewable by all authenticated users)
router.get("/", protect, async (req, res) => {
  try {
    const { committee, year, event } = req.query;
    const filter = {};
    if (committee) filter.committee = committee;
    if (year) filter.year = Number(year);
    if (event) filter.event = event;

    const winners = await Winner.find(filter)
      .populate("committee", "name logoUrl category")
      .populate("student", "name avatarUrl")
      .populate("event", "title date venue")
      .sort({ year: -1, createdAt: -1 })
      .limit(200);
    res.json(winners);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch winners", error: err.message });
  }
});

// @route  POST /api/winners
// @desc   Record winner in Hall of Fame:
//         - Chairperson of club
//         - Active Event Coordinator of the completed event
//         - Admin is strictly view-only (forbidden from creating)
router.post("/", protect, async (req, res) => {
  try {
    // Admin is strictly view-only on Hall of Fame
    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      return res.status(403).json({
        message:
          "Forbidden: Administrators have view-only access to Hall of Fame. Only Club Chairpersons and Event Coordinators can record winners.",
      });
    }

    const { committeeId, eventId, studentId, studentName, achievement, year, photoUrl } = req.body;
    if (!committeeId || !studentName || !achievement || !year) {
      return res
        .status(400)
        .json({ message: "committeeId, studentName, achievement and year are required" });
    }

    const committee = await Committee.findById(committeeId);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    // Check if user is Chairperson
    const isChairpersonOfCommittee =
      (req.user.role === "chairperson" || req.user.role === "committee_head") &&
      (String(req.user.assignedCommittee) === String(committee._id) ||
        String(req.user.headOf) === String(committee._id) ||
        String(committee.chairperson) === String(req.user._id) ||
        String(committee.head) === String(req.user._id));

    const chairMembership = await ClubMembership.findOne({
      user: req.user._id,
      committee: committee._id,
      isChairperson: true,
      status: "active",
    });

    // Check if user is active Event Coordinator for this event
    let isEventCoordinator = false;
    if (eventId) {
      const assignment = await EventCoordinatorAssignment.findOne({
        user: req.user._id,
        event: eventId,
        status: "active",
      });
      if (assignment) {
        isEventCoordinator = true;
      } else {
        const ev = await Event.findById(eventId);
        if (
          ev &&
          (String(ev.assignedCoordinator) === String(req.user._id) ||
            (ev.assignedCoordinators || []).some((c) => String(c) === String(req.user._id)))
        ) {
          isEventCoordinator = true;
        }
      }
    }

    if (!isChairpersonOfCommittee && !chairMembership && !isEventCoordinator) {
      return res.status(403).json({
        message:
          "Forbidden: Only the Club Chairperson or assigned Event Coordinator can record winners for this event/club.",
      });
    }

    const winner = await Winner.create({
      committee: committeeId,
      event: eventId || null,
      student: studentId || null,
      studentName,
      achievement,
      year: Number(year),
      photoUrl: photoUrl || "",
      createdBy: req.user._id,
    });

    const populated = await Winner.findById(winner._id)
      .populate("committee", "name logoUrl category")
      .populate("student", "name avatarUrl")
      .populate("event", "title date venue");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to add winner", error: err.message });
  }
});

// @route  DELETE /api/winners/:id
// @desc   Delete a winner record:
//         - Chairperson of club or creator
//         - Admin is strictly view-only (forbidden from deleting)
router.delete("/:id", protect, async (req, res) => {
  try {
    // Admin is strictly view-only on Hall of Fame
    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      return res.status(403).json({
        message:
          "Forbidden: Administrators have view-only access to Hall of Fame and cannot delete winner achievements.",
      });
    }

    const winner = await Winner.findById(req.params.id);
    if (!winner) return res.status(404).json({ message: "Winner record not found" });

    const committee = await Committee.findById(winner.committee);
    const isChairpersonOfCommittee =
      committee &&
      (req.user.role === "chairperson" || req.user.role === "committee_head") &&
      (String(req.user.assignedCommittee) === String(committee._id) ||
        String(req.user.headOf) === String(committee._id) ||
        String(committee.chairperson) === String(req.user._id) ||
        String(committee.head) === String(req.user._id));

    const chairMembership = committee
      ? await ClubMembership.findOne({
          user: req.user._id,
          committee: committee._id,
          isChairperson: true,
          status: "active",
        })
      : null;

    if (!isChairpersonOfCommittee && !chairMembership) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club can delete winner achievements for this committee.",
      });
    }

    await winner.deleteOne();
    res.json({ message: "Winner record removed successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete winner", error: err.message });
  }
});

module.exports = router;
