const express = require("express");
const FacilityIssue = require("../models/FacilityIssue");
const Task = require("../models/Task");
const User = require("../models/User");
const Committee = require("../models/Committee");
const { protect } = require("../middleware/auth");

const router = express.Router();

// @route  POST /api/facility-issues
// @desc   Chairperson / Committee Leader reports a lab/facility issue
router.post("/", protect, async (req, res) => {
  try {
    const { title, facility, labName, location, equipmentOrItems, description, urgency, committeeId } = req.body;
    const finalLocation = location || labName;
    if (!title || !finalLocation || !description) {
      return res.status(400).json({ message: "Title, lab/location, and description are required" });
    }

    let assignedCommittee = committeeId || req.user.assignedCommittee || req.user.headOf || null;

    // If not directly present on user model, query committees where user is chairperson or head
    if (!assignedCommittee) {
      const comm = await Committee.findOne({
        $or: [{ chairperson: req.user._id }, { head: req.user._id }],
      });
      if (comm) {
        assignedCommittee = comm._id;
      }
    }

    // Fallback: check if user has memberships or committee array
    if (!assignedCommittee && req.user.committees && req.user.committees.length > 0) {
      assignedCommittee = req.user.committees[0];
    }

    const issue = await FacilityIssue.create({
      title,
      facility: facility || "Computer Labs",
      labName: labName || finalLocation,
      location: finalLocation,
      equipmentOrItems: equipmentOrItems || "",
      description,
      urgency: urgency || "medium",
      committee: assignedCommittee,
      reportedBy: req.user._id,
      status: "open",
    });

    const populated = await FacilityIssue.findById(issue._id)
      .populate("reportedBy", "name email branch year role headOf assignedCommittee")
      .populate("committee", "name category");

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to report facility issue", error: err.message });
  }
});

// @route  GET /api/facility-issues
// @desc   Admin views all issues; Chairperson views issues reported by them or for their committee
router.get("/", protect, async (req, res) => {
  try {
    const { role } = req.user;
    let query = {};
    if (role !== "admin" && role !== "faculty_advisor") {
      let commId = req.user.assignedCommittee || req.user.headOf;
      if (!commId) {
        const comm = await Committee.findOne({
          $or: [{ chairperson: req.user._id }, { head: req.user._id }],
        });
        if (comm) commId = comm._id;
      }
      if (commId) {
        query = {
          $or: [{ reportedBy: req.user._id }, { committee: commId }],
        };
      } else {
        query.reportedBy = req.user._id;
      }
    }

    const issues = await FacilityIssue.find(query)
      .populate("reportedBy", "name email branch year role headOf assignedCommittee committees")
      .populate("committee", "name category")
      .populate("resolvedBy", "name email role")
      .populate({
        path: "assignedTask",
        populate: { path: "assignedTo", select: "name email role branch year" },
      })
      .sort({ createdAt: -1 });

    // Ensure every issue whose reporter belongs to a committee has that committee attached
    for (const issue of issues) {
      if (!issue.committee && issue.reportedBy) {
        let commId =
          issue.reportedBy.headOf ||
          issue.reportedBy.assignedCommittee ||
          (issue.reportedBy.committees && issue.reportedBy.committees[0]);
        if (!commId) {
          const comm = await Committee.findOne({
            $or: [{ chairperson: issue.reportedBy._id }, { head: issue.reportedBy._id }],
          });
          if (comm) commId = comm._id;
        }
        if (commId) {
          const commObj = await Committee.findById(commId).select("name category");
          if (commObj) {
            issue.committee = commObj;
            await FacilityIssue.findByIdAndUpdate(issue._id, { committee: commObj._id });
          }
        }
      }
    }

    res.json(issues);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch facility issues", error: err.message });
  }
});

// @route  POST /api/facility-issues/:id/assign-task
// @desc   Admin assigns a task to resolve a facility issue
router.post("/:id/assign-task", protect, async (req, res) => {
  try {
    if (req.user.role !== "admin" && req.user.role !== "faculty_advisor") {
      return res.status(403).json({ message: "Only administrators can assign facility resolution tasks" });
    }

    const issue = await FacilityIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ message: "Facility issue not found" });

    const { taskTitle, assignedToUserId, dueDate, taskDescription } = req.body;
    if (!assignedToUserId) {
      return res.status(400).json({ message: "Assignee user ID is required" });
    }

    const assignee = await User.findById(assignedToUserId);
    if (!assignee) return res.status(404).json({ message: "Assigned user not found" });

    const task = await Task.create({
      title: taskTitle || `Resolve Facility Issue: ${issue.title} (${issue.location})`,
      description:
        taskDescription ||
        `Urgency: ${issue.urgency.toUpperCase()}. Facility: ${issue.facility}. Location: ${issue.location}. Items needing fix: ${issue.equipmentOrItems || "N/A"}. Details: ${issue.description}`,
      assignedTo: assignee._id,
      assignedBy: req.user._id,
      dueDate: dueDate || null,
      taskType: "facility_resolution",
      facilityIssue: issue._id,
      status: "in_progress",
    });

    issue.assignedTask = task._id;
    issue.status = "in_progress";
    await issue.save();

    const updatedIssue = await FacilityIssue.findById(issue._id)
      .populate("reportedBy", "name email branch year role")
      .populate("committee", "name category")
      .populate("resolvedBy", "name email role")
      .populate({
        path: "assignedTask",
        populate: { path: "assignedTo", select: "name email role branch year" },
      });

    res.status(201).json({ message: "Resolution task created & assigned", issue: updatedIssue, task });
  } catch (err) {
    res.status(500).json({ message: "Failed to assign facility task", error: err.message });
  }
});

// @route  PUT /api/facility-issues/:id/status
// @desc   Admin updates status (e.g. "resolved") and resolution notes
router.put("/:id/status", protect, async (req, res) => {
  try {
    if (req.user.role !== "admin" && req.user.role !== "faculty_advisor") {
      return res.status(403).json({ message: "Only administrators can update facility issue status" });
    }

    const { status, resolutionNotes } = req.body;
    const issue = await FacilityIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ message: "Facility issue not found" });

    if (status) issue.status = status;
    if (resolutionNotes !== undefined) issue.resolutionNotes = resolutionNotes;

    if (status === "resolved") {
      issue.resolvedAt = new Date();
      issue.resolvedBy = req.user._id;
      if (!issue.resolutionNotes) {
        issue.resolutionNotes = "Fixed and resolved by Campus Administration & Maintenance.";
      }
      if (issue.assignedTask) {
        await Task.findByIdAndUpdate(issue.assignedTask, { status: "completed" });
      }
    } else if (status === "open") {
      issue.resolvedAt = null;
      issue.resolvedBy = null;
    }

    await issue.save();

    const updated = await FacilityIssue.findById(issue._id)
      .populate("reportedBy", "name email branch year role")
      .populate("committee", "name category")
      .populate("resolvedBy", "name email role")
      .populate({
        path: "assignedTask",
        populate: { path: "assignedTo", select: "name email role branch year" },
      });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: "Failed to update facility issue", error: err.message });
  }
});

// @route  PUT /api/facility-issues/:id/acknowledge
// @desc   Chairperson acknowledges notification of resolved issue
router.put("/:id/acknowledge", protect, async (req, res) => {
  try {
    const issue = await FacilityIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ message: "Issue not found" });

    issue.acknowledgedByReporter = true;
    await issue.save();

    res.json({ message: "Notification acknowledged", issue });
  } catch (err) {
    res.status(500).json({ message: "Failed to acknowledge notification", error: err.message });
  }
});

// @route  DELETE /api/facility-issues/:id
// @desc   Chairperson who created it or Admin can delete an issue
router.delete("/:id", protect, async (req, res) => {
  try {
    const issue = await FacilityIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ message: "Issue not found" });

    if (req.user.role !== "admin" && String(issue.reportedBy) !== String(req.user._id)) {
      return res.status(403).json({ message: "Not authorized to delete this issue" });
    }

    await FacilityIssue.findByIdAndDelete(req.params.id);
    res.json({ message: "Issue deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete issue", error: err.message });
  }
});

module.exports = router;
