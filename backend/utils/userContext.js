const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");
const Committee = require("../models/Committee");

/**
 * Resolves full multi-club memberships, event assignments, and authorized contexts for a user.
 */
async function getUserContext(user, requestedContext = null) {
  const userId = user._id;
  const User = require("../models/User");

  // Self-heal stale chairperson references if committee no longer has this user as head
  if (user.headOf) {
    const headComm = await Committee.findById(user.headOf);
    if (!headComm || (String(headComm.chairperson) !== String(userId) && String(headComm.head) !== String(userId))) {
      await User.findByIdAndUpdate(userId, { headOf: null, role: user.role === "chairperson" ? "student" : user.role });
      user.headOf = null;
      if (user.role === "chairperson") user.role = "student";
    }
  }

  // 1. Fetch active club memberships
  const memberships = await ClubMembership.find({ user: userId, status: "active" })
    .populate("committee", "name category logoUrl chairperson head")
    .lean();

  // Self-heal memberships if committee chairperson was revoked
  for (const m of memberships) {
    if (!m.committee) continue;
    if (
      (m.isChairperson || m.role === "chairperson") &&
      String(m.committee.chairperson) !== String(userId) &&
      String(m.committee.head) !== String(userId)
    ) {
      m.isChairperson = false;
      m.isCoreMember = true;
      m.role = "core_member";
      await ClubMembership.findByIdAndUpdate(m._id, {
        isChairperson: false,
        isCoreMember: true,
        role: "core_member",
      });
    }
  }

  // 2. Fetch active event coordinator assignments
  const coordinatorAssignments = await EventCoordinatorAssignment.find({
    user: userId,
    status: "active",
  })
    .populate("event", "title date status venue")
    .populate("committee", "name category logoUrl")
    .lean();

  // 3. Build list of all available authorized contexts
  const availableContexts = [];

  const isAdmin = user.role === "admin" || user.role === "faculty_advisor";
  if (isAdmin) {
    availableContexts.push({
      type: "admin",
      label: "🛡️ System Administrator",
      committeeId: null,
      committeeName: null,
      eventId: null,
    });
  }

  // Add Chairperson & Member contexts
  for (const m of memberships) {
    if (!m.committee) continue;
    const commId = String(m.committee._id);
    const commName = m.committee.name;

    // Check if chairperson
    if (
      m.isChairperson ||
      m.role === "chairperson" ||
      String(m.committee.chairperson) === String(userId) ||
      String(m.committee.head) === String(userId)
    ) {
      availableContexts.push({
        type: "chairperson",
        label: `👑 Chairperson — ${commName}`,
        committeeId: commId,
        committeeName: commName,
        eventId: null,
      });
    }

    // Check if core member
    if (m.isCoreMember || m.role === "core_member") {
      availableContexts.push({
        type: "core_member",
        label: `⭐ Core Member — ${commName}`,
        committeeId: commId,
        committeeName: commName,
        eventId: null,
      });
    }

    // Always eligible as club member
    availableContexts.push({
      type: "member",
      label: `👥 Member — ${commName}`,
      committeeId: commId,
      committeeName: commName,
      eventId: null,
    });
  }

  // Add Event Coordinator contexts
  for (const a of coordinatorAssignments) {
    if (!a.event || !a.committee) continue;
    availableContexts.push({
      type: "coordinator",
      label: `⚡ Event Coordinator — ${a.event.title} (${a.committee.name})`,
      committeeId: String(a.committee._id),
      committeeName: a.committee.name,
      eventId: String(a.event._id),
      eventTitle: a.event.title,
    });
  }

  // Every user also has general student context
  if (!isAdmin) {
    availableContexts.push({
      type: "student",
      label: "🎓 Student / General Campus View",
      committeeId: null,
      committeeName: null,
      eventId: null,
    });
  }

  // 4. Determine Active Context: validate requestedContext if provided, or pick highest privilege default
  let activeContext = null;

  if (requestedContext && requestedContext.type) {
    const match = availableContexts.find(
      (c) =>
        c.type === requestedContext.type &&
        (!requestedContext.committeeId || c.committeeId === requestedContext.committeeId) &&
        (!requestedContext.eventId || c.eventId === requestedContext.eventId)
    );
    if (match) activeContext = match;
  }

  if (!activeContext) {
    // Default priority: admin > chairperson > coordinator > core_member > member > student
    const priorityOrder = ["admin", "chairperson", "coordinator", "core_member", "member", "student"];
    for (const p of priorityOrder) {
      const found = availableContexts.find((c) => c.type === p);
      if (found) {
        activeContext = found;
        break;
      }
    }
  }

  if (!activeContext) {
    activeContext = {
      type: isAdmin ? "admin" : "student",
      label: isAdmin ? "🛡️ System Administrator" : "🎓 Student",
      committeeId: null,
      committeeName: null,
      eventId: null,
    };
  }

  // 5. Construct safe user payload with backward compatibility
  const userObj = user.toSafeObject ? user.toSafeObject() : user;

  // Active role is set to activeContext.type for seamless role-aware UX
  const effectiveRole = activeContext.type;

  return {
    ...userObj,
    globalRole: isAdmin ? "admin" : "student",
    role: effectiveRole,
    activeRole: activeContext.type,
    isCoreMember: Boolean(
      activeContext.type === "core_member" ||
        memberships.some((m) => m.isCoreMember || m.role === "core_member")
    ),
    isChairperson: Boolean(activeContext.type === "chairperson"),
    activeContext,
    availableContexts,
    memberships,
    coordinatorAssignments,
    // Pre-populate assignedCommittee with current active context's committee for UI components
    assignedCommittee: activeContext.committeeId
      ? { _id: activeContext.committeeId, name: activeContext.committeeName }
      : userObj.assignedCommittee,
  };
}

module.exports = { getUserContext };

