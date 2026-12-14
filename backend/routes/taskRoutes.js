const express = require("express");
const Task = require("../models/Task");
const Committee = require("../models/Committee");
const Event = require("../models/Event");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const { protect } = require("../middleware/auth");

const router = express.Router();

// Helper to check if user is Chairperson of a committee
async function isUserChairpersonOfClub(user, committeeId) {
  const comm = await Committee.findById(committeeId);
  if (!comm) return false;
  const commIdStr = String(committeeId);

  const isAssigned =
    String(comm.chairperson) === String(user._id) ||
    String(comm.head) === String(user._id) ||
    String(user.headOf) === commIdStr ||
    ((user.role === "chairperson" || user.role === "committee_head") &&
      String(user.assignedCommittee) === commIdStr);

  if (isAssigned) return true;

  const membership = await ClubMembership.findOne({
    user: user._id,
    committee: committeeId,
    isChairperson: true,
    status: "active",
  });
  return Boolean(membership);
}

// Helper to check if user is active Event Coordinator for an event
async function isUserCoordinatorOfEvent(user, eventId) {
  if (!eventId) return false;
  const assignment = await EventCoordinatorAssignment.findOne({
    user: user._id,
    event: eventId,
    status: "active",
  });
  if (assignment) return true;

  const event = await Event.findById(eventId);
  if (event && String(event.assignedCoordinator) === String(user._id)) {
    return true;
  }
  return false;
}

// @route  GET /api/tasks
// @desc   List tasks with strict Role-Based Access:
//         - Admin: sees facility maintenance resolution tasks only (NOT private club tasks)
//         - Chairperson: sees all tasks in their club + tasks assigned to them
//         - Event Coordinator: sees tasks for their assigned events + tasks assigned to them
//         - Core Members / Assignees: see ONLY their assigned tasks
//         - Students: see only tasks explicitly assigned to them (empty if none)
router.get("/", protect, async (req, res) => {
  try {
    const userId = req.user._id;

    if (req.user.role === "admin" || req.user.role === "faculty_advisor") {
      // Admin sees facility resolution tasks only
      const filter = { taskType: "facility_resolution" };
      if (req.query.status) filter.status = req.query.status;

      const adminTasks = await Task.find(filter)
        .populate("assignedTo", "name email branch year avatarUrl role")
        .populate("assignees", "name email branch year avatarUrl role")
        .populate("assignedBy", "name email role")
        .populate("facilityIssue", "title facility location urgency status")
        .sort({ createdAt: -1 });

      return res.json(adminTasks);
    }

    // 1. Identify committees where user is Chairperson
    const chairMemberships = await ClubMembership.find({
      user: userId,
      isChairperson: true,
      status: "active",
    });
    const chairCommittees = await Committee.find({
      $or: [{ chairperson: userId }, { head: userId }],
    });
    const chairClubIds = new Set([
      ...chairMemberships.map((m) => String(m.committee)),
      ...chairCommittees.map((c) => String(c._id)),
    ]);
    if ((req.user.role === "chairperson" || req.user.role === "committee_head") && req.user.headOf) {
      chairClubIds.add(String(req.user.headOf));
    }
    if ((req.user.role === "chairperson" || req.user.role === "committee_head") && req.user.assignedCommittee) {
      chairClubIds.add(String(req.user.assignedCommittee));
    }

    // 2. Identify events where user is active Event Coordinator
    const coordinatorAssignments = await EventCoordinatorAssignment.find({
      user: userId,
      status: "active",
    });
    const coordinatorEventIds = coordinatorAssignments.map((a) => a.event);

    // Build role-based query conditions
    const orConditions = [
      { assignees: userId },
      { assignedTo: userId },
    ];

    // Chairperson sees all tasks for their clubs
    if (chairClubIds.size > 0) {
      orConditions.push({ committee: { $in: Array.from(chairClubIds) } });
    }

    // Event Coordinator sees tasks for their assigned events
    if (coordinatorEventIds.length > 0) {
      orConditions.push({ event: { $in: coordinatorEventIds } });
    }

    let query = { $or: orConditions };

    // Apply optional status or committee filter if provided
    if (req.query.status && req.query.status !== "all") {
      query = { $and: [query, { status: req.query.status }] };
    }
    if (req.query.committee) {
      query = { $and: [query, { committee: req.query.committee }] };
    }

    const tasks = await Task.find(query)
      .populate("assignedTo", "name email branch year avatarUrl role")
      .populate("assignees", "name email branch year avatarUrl role")
      .populate("assignedBy", "name email role")
      .populate("committee", "name category logoUrl")
      .populate("event", "title date venue")
      .populate("progressNotes.author", "name email role")
      .populate("blocker.reportedBy", "name email")
      .populate("facilityIssue", "title facility location urgency status")
      .sort({ createdAt: -1 });

    res.json(tasks);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch tasks", error: err.message });
  }
});

// @route  POST /api/tasks
// @desc   Create a task:
//         - Chairperson: creates tasks for their club (with single or multiple assignees)
//         - Event Coordinator: creates volunteer tasks for their assigned event
//         - Admin: creates facility maintenance resolution tasks
router.post("/", protect, async (req, res) => {
  try {
    const {
      title,
      description,
      priority,
      urgency,
      dueDate,
      committeeId,
      eventId,
      facilityIssueId,
      assigneeIds,
      assignedTo,
    } = req.body;

    if (!title) {
      return res.status(400).json({ message: "Task title is required" });
    }

    const isAdmin = req.user.role === "admin" || req.user.role === "faculty_advisor";

    // 1. Facility resolution tasks by Admin
    if (facilityIssueId) {
      if (!isAdmin) {
        return res.status(403).json({
          message: "Forbidden: Only administrators can create campus facility resolution tasks.",
        });
      }

      const task = await Task.create({
        title,
        description: description || "",
        taskType: "facility_resolution",
        facilityIssue: facilityIssueId,
        priority: priority || urgency || "medium",
        urgency: urgency || priority || "medium",
        assignedTo: assignedTo || null,
        assignees: assigneeIds && assigneeIds.length > 0 ? assigneeIds : assignedTo ? [assignedTo] : [],
        assignedBy: req.user._id,
        dueDate: dueDate || null,
        status: "assigned",
      });

      return res.status(201).json(task);
    }

    // 2. Committee / Event Task
    let targetCommitteeId = committeeId;
    let targetEventId = eventId || null;

    if (targetEventId) {
      const event = await Event.findById(targetEventId);
      if (!event) return res.status(404).json({ message: "Specified event not found" });
      targetCommitteeId = event.committee;
    }

    if (!targetCommitteeId) {
      return res.status(400).json({ message: "committeeId or eventId is required for committee tasks" });
    }

    const isChair = await isUserChairpersonOfClub(req.user, targetCommitteeId);
    const isCoord = targetEventId ? await isUserCoordinatorOfEvent(req.user, targetEventId) : false;

    if (!isChair && !isCoord) {
      return res.status(403).json({
        message: "Forbidden: Only the Chairperson of this club or the Event Coordinator of this event can assign tasks.",
      });
    }

    // Resolve assignees: support single or multiple
    let resolvedAssignees = [];
    if (Array.isArray(assigneeIds) && assigneeIds.length > 0) {
      resolvedAssignees = assigneeIds;
    } else if (assignedTo) {
      resolvedAssignees = [assignedTo];
    }

    const primaryAssignee = resolvedAssignees.length > 0 ? resolvedAssignees[0] : null;

    const task = await Task.create({
      title,
      description: description || "",
      taskType: "committee_task",
      committee: targetCommitteeId,
      event: targetEventId,
      priority: priority || urgency || "medium",
      urgency: urgency || priority || "medium",
      assignees: resolvedAssignees,
      assignedTo: primaryAssignee,
      assignedBy: req.user._id,
      dueDate: dueDate || null,
      status: resolvedAssignees.length > 0 ? "assigned" : "pending",
    });

    const populated = await Task.findById(task._id)
      .populate("assignees", "name email branch year avatarUrl role")
      .populate("assignedTo", "name email branch year avatarUrl role")
      .populate("assignedBy", "name email role")
      .populate("committee", "name category")
      .populate("event", "title date venue");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to create task", error: err.message });
  }
});

// @route  PUT /api/tasks/:id
// @desc   Update task details, status, blocker, or progress notes:
//         - Chairperson: full edit (details, assignees, status)
//         - Event Coordinator: manages tasks for their assigned event
//         - Assignees: can update status (accepted, in_progress, completed, blocked), add progress notes, report blockers
router.put("/:id", protect, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    const userId = req.user._id;
    const isChair = task.committee ? await isUserChairpersonOfClub(req.user, task.committee) : false;
    const isCoord = task.event ? await isUserCoordinatorOfEvent(req.user, task.event) : false;
    const isAssignee =
      (task.assignees || []).some((a) => String(a) === String(userId)) ||
      String(task.assignedTo) === String(userId);
    const isAdmin = req.user.role === "admin" || req.user.role === "faculty_advisor";

    if (task.taskType === "facility_resolution") {
      if (!isAdmin) {
        return res.status(403).json({ message: "Forbidden: Only administrators can update campus facility tasks." });
      }
    } else {
      if (!isChair && !isCoord && !isAssignee && !isAdmin) {
        return res.status(403).json({
          message: "Forbidden: You are not authorized to update this committee task.",
        });
      }
    }

    const {
      status,
      progressNote,
      blockerReason,
      isBlocked,
      resolutionNotes,
      title,
      description,
      priority,
      dueDate,
      assigneeIds,
      submission,
    } = req.body;

    // Chairperson / Coordinator full edit permissions
    if (isChair || isCoord || isAdmin) {
      if (title !== undefined) task.title = title;
      if (description !== undefined) task.description = description;
      if (priority !== undefined) {
        task.priority = priority;
        task.urgency = priority;
      }
      if (dueDate !== undefined) task.dueDate = dueDate;
      if (assigneeIds !== undefined) {
        task.assignees = assigneeIds;
        if (assigneeIds.length > 0) task.assignedTo = assigneeIds[0];
      }
      if (resolutionNotes !== undefined) task.resolutionNotes = resolutionNotes;
    }

    // Assignee, Chairperson, Coordinator can all update status, notes, blockers
    if (status !== undefined) {
      task.status = status;
      if (status === "completed") {
        task.resolvedAt = new Date();
        task.resolvedBy = userId;
      }
    }

    // Adding progress note
    if (progressNote && progressNote.trim()) {
      task.progressNotes.push({
        note: progressNote.trim(),
        author: userId,
        createdAt: new Date(),
      });
    }

    // Blocker reporting
    if (isBlocked !== undefined) {
      task.blocker = {
        isBlocked: Boolean(isBlocked),
        reason: blockerReason || "",
        reportedAt: isBlocked ? new Date() : null,
        reportedBy: isBlocked ? userId : null,
      };
      if (isBlocked) {
        task.status = "blocked";
      }
    }

    if (submission !== undefined) {
      task.submission = submission;
      task.submissionDate = new Date();
    }

    await task.save();

    const updated = await Task.findById(task._id)
      .populate("assignees", "name email branch year avatarUrl role")
      .populate("assignedTo", "name email branch year avatarUrl role")
      .populate("assignedBy", "name email role")
      .populate("committee", "name category")
      .populate("event", "title date venue")
      .populate("progressNotes.author", "name email role")
      .populate("blocker.reportedBy", "name email");

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: "Failed to update task", error: err.message });
  }
});

// @route  DELETE /api/tasks/:id
// @desc   Delete task (Chairperson of club, Coordinator for their event, or Admin for facility)
router.delete("/:id", protect, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    const isChair = task.committee ? await isUserChairpersonOfClub(req.user, task.committee) : false;
    const isCoord = task.event ? await isUserCoordinatorOfEvent(req.user, task.event) : false;
    const isAdmin = req.user.role === "admin" || req.user.role === "faculty_advisor";

    if (task.taskType === "facility_resolution") {
      if (!isAdmin) return res.status(403).json({ message: "Forbidden" });
    } else {
      if (!isChair && !isCoord) {
        return res.status(403).json({
          message: "Forbidden: Only the Chairperson or Event Coordinator can delete this task.",
        });
      }
    }

    await task.deleteOne();
    res.json({ message: "Task deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete task", error: err.message });
  }
});

module.exports = router;
