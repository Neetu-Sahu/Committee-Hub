import { useEffect, useState } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { Link } from "react-router-dom";

export default function TasksPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [facilityIssues, setFacilityIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [facilityLoading, setFacilityLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [facilityFilter, setFacilityFilter] = useState("all");
  const [actionMessage, setActionMessage] = useState("");

  const isAdmin = Boolean(
    user && (user.role === "admin" || user.role === "faculty_advisor")
  );
  const isChairperson = Boolean(
    user &&
      (user.role === "chairperson" ||
        user.role === "committee_head" ||
        user.activeRole === "chairperson" ||
        Boolean(user.headOf) ||
        Boolean(user.isChairperson) ||
        (user.memberships || []).some((m) => m.isChairperson || m.role === "chairperson") ||
        (user.availableContexts || []).some((c) => c.type === "chairperson"))
  );
  const isCoordinator = Boolean(
    user &&
      (user.role === "coordinator" ||
        user.activeRole === "coordinator" ||
        Boolean(user.isCoordinator) ||
        (user.coordinatorAssignments && user.coordinatorAssignments.length > 0) ||
        (user.activeCoordAssignments && user.activeCoordAssignments.length > 0))
  );

  // Default active tab: Chairperson is strictly "facilities", others default to "my"
  const [activeTab, setActiveTab] = useState(isChairperson ? "facilities" : "my");

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showFacilityModal, setShowFacilityModal] = useState(false);

  // Facility Issue reporting form state (for Chairperson)
  const [newFacilityIssue, setNewFacilityIssue] = useState({
    title: "",
    facility: "Computer Labs",
    labName: "",
    location: "",
    equipmentOrItems: "",
    description: "",
    urgency: "medium",
  });
  const [submittingIssue, setSubmittingIssue] = useState(false);

  // Standard Task creation state (for Coordinators)
  const [newTask, setNewTask] = useState({
    title: "",
    description: "",
    priority: "medium",
    dueDate: "",
    committeeId: "",
    eventId: "",
    assigneeIds: [],
  });
  const [creatingTask, setCreatingTask] = useState(false);

  // Available club members and events for assignment
  const [availableMembers, setAvailableMembers] = useState([]);
  const [availableEvents, setAvailableEvents] = useState([]);

  // Note & Blocker modal state
  const [noteModalTask, setNoteModalTask] = useState(null);
  const [progressNoteText, setProgressNoteText] = useState("");
  const [blockerModalTask, setBlockerModalTask] = useState(null);
  const [blockerReasonText, setBlockerReasonText] = useState("");

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = await api.get("/tasks");
      setTasks(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchFacilityIssues = async () => {
    setFacilityLoading(true);
    try {
      const res = await api.get("/facility-issues");
      setFacilityIssues(res.data || []);
    } catch (err) {
      console.error("Failed to fetch facility issues", err);
    } finally {
      setFacilityLoading(false);
    }
  };

  // Load committee members and events for task creation
  const loadCommitteeContext = async (commId) => {
    if (!commId) return;
    try {
      const [commRes, evRes] = await Promise.all([
        api.get(`/committees/${commId}`),
        api.get("/events", { params: { committee: commId } }),
      ]);

      const membersList = [];
      const seen = new Set();
      [...(commRes.data.coordinators || []), ...(commRes.data.members || [])].forEach((m) => {
        const id = String(m._id || m);
        if (!seen.has(id)) {
          seen.add(id);
          membersList.push(m);
        }
      });

      setAvailableMembers(membersList);
      setAvailableEvents(evRes.data || []);
    } catch (err) {
      console.error("Failed to load committee context", err);
    }
  };

  useEffect(() => {
    fetchTasks();
    fetchFacilityIssues();
    const defaultCommId =
      user?.assignedCommittee?._id || user?.assignedCommittee || user?.headOf;
    if (defaultCommId) {
      setNewTask((prev) => ({ ...prev, committeeId: String(defaultCommId) }));
      loadCommitteeContext(String(defaultCommId));
    }
  }, [user]);

  // Handle Chairperson reporting a Lab/Facility Issue
  const handleReportFacilityIssue = async (e) => {
    e.preventDefault();
    setActionMessage("");
    setSubmittingIssue(true);
    try {
      const commId =
        user?.assignedCommittee?._id ||
        user?.assignedCommittee ||
        user?.headOf?._id ||
        user?.headOf ||
        (user?.memberships || []).find((m) => m.isChairperson || m.role === "chairperson")?.committee?._id ||
        (user?.memberships || []).find((m) => m.isChairperson || m.role === "chairperson")?.committee ||
        (user?.availableContexts || []).find((c) => c.type === "chairperson")?.committeeId ||
        (user?.committees && user.committees.length > 0 ? (user.committees[0]._id || user.committees[0]) : undefined);
      await api.post("/facility-issues", {
        ...newFacilityIssue,
        location: newFacilityIssue.labName || newFacilityIssue.location,
        committeeId: commId ? String(commId) : undefined,
      });

      setActionMessage("Facility & Lab issue reported to Administration successfully! 🛠️");
      setShowFacilityModal(false);
      setNewFacilityIssue({
        title: "",
        facility: "Computer Labs",
        labName: "",
        location: "",
        equipmentOrItems: "",
        description: "",
        urgency: "medium",
      });
      fetchFacilityIssues();
    } catch (err) {
      setActionMessage(err.response?.data?.message || "Failed to submit facility issue");
    } finally {
      setSubmittingIssue(false);
    }
  };

  // Handle Admin marking an issue as resolved
  const handleResolveFacilityIssue = async (issueId) => {
    const notes = window.prompt(
      "Enter resolution notes for Chairperson (optional):",
      "Equipment inspected, repaired, and verified operational by Campus Maintenance."
    );
    if (notes === null) return;
    try {
      await api.put(`/facility-issues/${issueId}/status`, {
        status: "resolved",
        resolutionNotes: notes,
      });
      fetchFacilityIssues();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to resolve issue");
    }
  };

  // Handle Admin marking an issue as in progress
  const handleSetIssueInProgress = async (issueId) => {
    try {
      await api.put(`/facility-issues/${issueId}/status`, { status: "in_progress" });
      fetchFacilityIssues();
    } catch (err) {
      alert("Failed to update status");
    }
  };

  // Handle Admin reopening an issue
  const handleReopenIssue = async (issueId) => {
    try {
      await api.put(`/facility-issues/${issueId}/status`, { status: "open", resolutionNotes: "" });
      fetchFacilityIssues();
    } catch (err) {
      alert("Failed to reopen issue");
    }
  };

  // Handle Chairperson deleting their reported issue
  const handleDeleteFacilityIssue = async (issueId) => {
    if (!window.confirm("Are you sure you want to delete this reported issue?")) return;
    try {
      await api.delete(`/facility-issues/${issueId}`);
      fetchFacilityIssues();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete issue");
    }
  };

  // Handle Coordinator creating a regular task
  const handleCreateTask = async (e) => {
    e.preventDefault();
    setActionMessage("");
    setCreatingTask(true);
    try {
      await api.post("/tasks", newTask);
      setActionMessage("Task assigned successfully! 🎯");
      setShowCreateModal(false);
      setNewTask({
        title: "",
        description: "",
        priority: "medium",
        dueDate: "",
        committeeId: newTask.committeeId,
        eventId: "",
        assigneeIds: [],
      });
      fetchTasks();
    } catch (err) {
      setActionMessage(err.response?.data?.message || "Failed to create task");
    } finally {
      setCreatingTask(false);
    }
  };

  const handleStatusUpdate = async (taskId, newStatus) => {
    try {
      await api.put(`/tasks/${taskId}`, { status: newStatus });
      fetchTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to update status");
    }
  };

  const handleAddProgressNote = async (e) => {
    e.preventDefault();
    if (!noteModalTask || !progressNoteText.trim()) return;
    try {
      await api.put(`/tasks/${noteModalTask._id}`, {
        progressNote: progressNoteText.trim(),
      });
      setNoteModalTask(null);
      setProgressNoteText("");
      fetchTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to add progress note");
    }
  };

  const handleReportBlocker = async (e) => {
    e.preventDefault();
    if (!blockerModalTask || !blockerReasonText.trim()) return;
    try {
      await api.put(`/tasks/${blockerModalTask._id}`, {
        isBlocked: true,
        blockerReason: blockerReasonText.trim(),
      });
      setBlockerModalTask(null);
      setBlockerReasonText("");
      fetchTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to report blocker");
    }
  };

  const handleClearBlocker = async (taskId) => {
    try {
      await api.put(`/tasks/${taskId}`, {
        isBlocked: false,
        status: "in_progress",
      });
      fetchTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to clear blocker");
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm("Are you sure you want to delete this task?")) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      fetchTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete task");
    }
  };

  const toggleAssignee = (memberId) => {
    setNewTask((prev) => {
      const exists = prev.assigneeIds.includes(memberId);
      const updated = exists
        ? prev.assigneeIds.filter((id) => id !== memberId)
        : [...prev.assigneeIds, memberId];
      return { ...prev, assigneeIds: updated };
    });
  };

  const isStudent =
    (user?.role === "student" || user?.role === "fresher") &&
    !user?.assignedCommittee &&
    !user?.isCoreMember &&
    !isChairperson &&
    !isCoordinator &&
    !isAdmin;

  if (isStudent) {
    return (
      <div className="page" style={{ maxWidth: "700px", margin: "3rem auto", textAlign: "center" }}>
        <div className="card" style={{ padding: "3rem 2rem", borderTop: "4px solid #3b82f6" }}>
          <div style={{ fontSize: "3rem", marginBottom: "0.75rem" }}>🔒</div>
          <h2>Committee Tasks & Delegation</h2>
          <p style={{ color: "#64748b", margin: "1rem 0 2rem", fontSize: "0.95rem", lineHeight: 1.6 }}>
            The Tasks board is strictly reserved for appointed Committee Leaders, Event Coordinators, and Core Members.
            As a student, you can explore clubs, participate in events, or apply for Core Membership!
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <Link to="/committees" className="primary-btn" style={{ textDecoration: "none" }}>
              Explore Committees & Apply →
            </Link>
            <Link to="/dashboard" className="btn-small" style={{ textDecoration: "none", padding: "10px 18px" }}>
              Back to Campus Feed
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Filter tasks into "My Assigned" vs "All Club Tasks"
  const myTasks = tasks.filter((t) => {
    const isAssignee =
      (t.assignees || []).some((a) => String(a._id || a) === String(user?._id)) ||
      String(t.assignedTo?._id || t.assignedTo) === String(user?._id);
    return isAssignee;
  });

  const displayedTasks = (activeTab === "my" ? myTasks : tasks).filter((t) => {
    if (statusFilter === "all") return true;
    return t.status === statusFilter;
  });

  // Filter facility issues
  const displayedFacilities = facilityIssues.filter((f) => {
    if (facilityFilter === "all") return true;
    return f.status === facilityFilter;
  });

  const resolvedIssues = facilityIssues.filter((f) => f.status === "resolved");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ margin: 0 }}>
            {isChairperson || isAdmin
              ? "🛠️ Campus & Lab Facility Issues Board"
              : "📋 Committee Tasks & Delegation Board"}
          </h1>
          <p className="subtitle" style={{ margin: "4px 0 0" }}>
            {isChairperson
              ? "Report lab equipment needing repair, specify items to fix, and track resolution confirmations by College Administration."
              : isAdmin
              ? "Oversee laboratory repair requests, inspect equipment issues reported by Chairpersons, and mark them as resolved."
              : "Coordinate event operations, assign volunteer tasks, report progress, and resolve blockers."}
          </p>
        </div>

        {/* Action Button: Chairperson gets "+ Report Lab / Facility Issue", Coordinator gets "+ Create & Assign Task" */}
        {isChairperson ? (
          <button
            className="primary-btn"
            onClick={() => setShowFacilityModal(true)}
            style={{
              background: "#2563eb",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 700,
              boxShadow: "0 2px 6px rgba(37,99,235,0.25)",
            }}
          >
            <span>🛠️</span> + Report Lab / Facility Issue
          </button>
        ) : isCoordinator ? (
          <button className="primary-btn" onClick={() => setShowCreateModal(true)}>
            + Create & Assign Task
          </button>
        ) : null}
      </div>

      {actionMessage && <div className="hint" style={{ marginBottom: "1rem" }}>{actionMessage}</div>}

      {/* RESOLUTION NOTIFICATION BANNER FOR CHAIRPERSON */}
      {isChairperson && resolvedIssues.length > 0 && (
        <div
          style={{
            background: "#ecfdf5",
            border: "1.5px solid #10b981",
            borderRadius: "12px",
            padding: "16px 20px",
            marginBottom: "1.5rem",
            boxShadow: "0 2px 10px rgba(16, 185, 129, 0.12)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <span style={{ fontSize: "2rem" }}>🎉</span>
              <div>
                <h3 style={{ margin: "0 0 4px 0", color: "#065f46", fontSize: "1.05rem" }}>
                  Notification: Reported Facility Issue Resolved by Administration!
                </h3>
                <p style={{ margin: 0, color: "#047857", fontSize: "0.88rem", lineHeight: 1.5 }}>
                  College Administration has reviewed and marked <strong>{resolvedIssues.length}</strong> of your reported facility/lab issue(s) as <strong>RESOLVED</strong>. All reported items have been repaired and verified.
                </p>
                <div style={{ marginTop: "10px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {resolvedIssues.map((r) => (
                    <span
                      key={r._id}
                      style={{
                        background: "#d1fae5",
                        color: "#065f46",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        padding: "3px 10px",
                        borderRadius: "6px",
                        border: "1px solid #a7f3d0",
                      }}
                    >
                      ✓ {r.labName || r.location}: {r.equipmentOrItems || r.title}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <span
              style={{
                background: "#10b981",
                color: "#ffffff",
                fontSize: "0.78rem",
                fontWeight: 700,
                padding: "4px 12px",
                borderRadius: "20px",
              }}
            >
              {resolvedIssues.length} RESOLVED
            </span>
          </div>
        </div>
      )}

      {/* Scope Navigation Tabs: For Chairperson, only the single Issue option is shown! */}
      {isChairperson ? (
        <div style={{ display: "flex", gap: "12px", borderBottom: "2px solid #e2e8f0", marginBottom: "1.2rem" }}>
          <button
            style={{
              padding: "8px 16px",
              border: "none",
              background: "none",
              fontSize: "0.98rem",
              fontWeight: "700",
              color: "#2563eb",
              borderBottom: "2.5px solid #2563eb",
              marginBottom: "-2px",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              cursor: "default",
            }}
          >
            <span>🛠️</span> Reported Lab & Facility Issues ({facilityIssues.length})
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", gap: "12px", borderBottom: "2px solid #e2e8f0", marginBottom: "1.2rem", flexWrap: "wrap" }}>
          {isAdmin && (
            <button
              style={{
                padding: "8px 16px",
                border: "none",
                background: "none",
                fontSize: "0.95rem",
                fontWeight: "600",
                cursor: "pointer",
                color: activeTab === "facilities" ? "#2563eb" : "#64748b",
                borderBottom: activeTab === "facilities" ? "2px solid #2563eb" : "none",
                marginBottom: "-2px",
              }}
              onClick={() => setActiveTab("facilities")}
            >
              🛠️ Reported Lab & Facility Issues ({facilityIssues.length})
            </button>
          )}

          <button
            style={{
              padding: "8px 16px",
              border: "none",
              background: "none",
              fontSize: "0.95rem",
              fontWeight: "600",
              cursor: "pointer",
              color: activeTab === "my" ? "#2563eb" : "#64748b",
              borderBottom: activeTab === "my" ? "2px solid #2563eb" : "none",
              marginBottom: "-2px",
            }}
            onClick={() => setActiveTab("my")}
          >
            👤 My Assigned Tasks ({myTasks.length})
          </button>

          {(isCoordinator || isAdmin) && (
            <button
              style={{
                padding: "8px 16px",
                border: "none",
                background: "none",
                fontSize: "0.95rem",
                fontWeight: "600",
                cursor: "pointer",
                color: activeTab === "club" ? "#2563eb" : "#64748b",
                borderBottom: activeTab === "club" ? "2px solid #2563eb" : "none",
                marginBottom: "-2px",
              }}
              onClick={() => setActiveTab("club")}
            >
              🏢 Club Delegated Tasks ({tasks.length})
            </button>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW: LAB & FACILITY ISSUES (FOR CHAIRPERSON / ADMIN) */}
      {/* ========================================================================= */}
      {(isChairperson || activeTab === "facilities") && (
        <div>
          {/* Status filter bar for Facility Issues */}
          <div className="filter-toggle" style={{ marginBottom: "1.5rem" }}>
            {[
              { key: "all", label: `ALL (${facilityIssues.length})` },
              { key: "open", label: `⏳ PENDING ADMIN (${facilityIssues.filter((f) => f.status === "open").length})` },
              { key: "in_progress", label: `⚙️ IN PROGRESS (${facilityIssues.filter((f) => f.status === "in_progress").length})` },
              { key: "resolved", label: `✅ RESOLVED (${facilityIssues.filter((f) => f.status === "resolved").length})` },
            ].map((st) => (
              <button
                key={st.key}
                className={facilityFilter === st.key ? "active" : ""}
                onClick={() => setFacilityFilter(st.key)}
              >
                {st.label}
              </button>
            ))}
          </div>

          {facilityLoading && <p>Loading facility issues...</p>}

          {!facilityLoading && displayedFacilities.length === 0 && (
            <div className="card empty-state" style={{ padding: "3rem 1.5rem", textAlign: "center" }}>
              <div style={{ fontSize: "2.5rem", marginBottom: "0.5rem" }}>🛠️</div>
              <p style={{ fontSize: "1.05rem", fontWeight: "600", margin: 0 }}>
                No facility issues found matching this filter.
              </p>
              <p style={{ color: "#64748b", fontSize: "0.88rem", marginTop: "6px" }}>
                {isChairperson
                  ? "Click '+ Report Lab / Facility Issue' above to submit equipment requiring repair to Administration."
                  : "No facility tickets reported."}
              </p>
            </div>
          )}

          <div className="grid">
            {displayedFacilities.map((f) => {
              const isResolved = f.status === "resolved";
              const isInProgress = f.status === "in_progress";
              const borderColor = isResolved ? "#10b981" : isInProgress ? "#3b82f6" : "#f59e0b";

              return (
                <div
                  key={f._id}
                  className="card"
                  style={{
                    borderLeft: `5px solid ${borderColor}`,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "1.25rem",
                  }}
                >
                  <div>
                    {/* Header Tags */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "10px", flexWrap: "wrap" }}>
                      <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                        <span
                          className="tag"
                          style={{
                            background: isResolved ? "#d1fae5" : isInProgress ? "#dbeafe" : "#fef3c7",
                            color: isResolved ? "#065f46" : isInProgress ? "#1e40af" : "#92400e",
                            fontWeight: 700,
                            fontSize: "0.75rem",
                            textTransform: "uppercase",
                          }}
                        >
                          {isResolved ? "✅ RESOLVED BY ADMINISTRATION" : isInProgress ? "⚙️ IN PROGRESS" : "⏳ PENDING ADMIN REVIEW"}
                        </span>

                        <span
                          className="tag"
                          style={{
                            background:
                              f.urgency === "urgent" || f.urgency === "critical"
                                ? "#fee2e2"
                                : f.urgency === "high"
                                ? "#ffedd5"
                                : "#f1f5f9",
                            color:
                              f.urgency === "urgent" || f.urgency === "critical"
                                ? "#991b1b"
                                : f.urgency === "high"
                                ? "#9a3412"
                                : "#475569",
                            fontWeight: 700,
                            fontSize: "0.72rem",
                            textTransform: "uppercase",
                          }}
                        >
                          {f.urgency} Urgency
                        </span>

                        <span className="tag" style={{ background: "#eff6ff", color: "#1d4ed8", fontSize: "0.72rem" }}>
                          🏢 {f.facility || "Campus Facility"}
                        </span>
                      </div>

                      {/* Delete button (Chairperson reporter or Admin) */}
                      {(isAdmin || String(f.reportedBy?._id || f.reportedBy) === String(user?._id)) && (
                        <button
                          onClick={() => handleDeleteFacilityIssue(f._id)}
                          className="btn-small danger"
                          style={{ padding: "2px 8px", fontSize: "0.75rem" }}
                          title="Delete reported issue"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Laboratory / Room Name */}
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
                      <span style={{ fontSize: "1.1rem" }}>📍</span>
                      <strong style={{ fontSize: "1.1rem", color: "#0f172a" }}>
                        {f.labName || f.location}
                      </strong>
                    </div>

                    {/* Items Needing Fixing Callout */}
                    {f.equipmentOrItems && (
                      <div
                        style={{
                          background: "#fef3c7",
                          border: "1px solid #fde68a",
                          borderRadius: "8px",
                          padding: "8px 12px",
                          fontSize: "0.88rem",
                          color: "#92400e",
                          marginBottom: "10px",
                          display: "flex",
                          alignItems: "flex-start",
                          gap: "8px",
                        }}
                      >
                        <span style={{ fontSize: "1rem" }}>🔧</span>
                        <div>
                          <strong>Items Needing Fixing: </strong>
                          <span>{f.equipmentOrItems}</span>
                        </div>
                      </div>
                    )}

                    <h3 style={{ margin: "4px 0 6px", fontSize: "1.05rem", color: "#1e293b" }}>{f.title}</h3>
                    <p style={{ margin: "0 0 12px", color: "#475569", fontSize: "0.88rem", lineHeight: 1.5 }}>
                      {f.description}
                    </p>

                    {/* Metadata */}
                    <div
                      style={{
                        background: "#f8fafc",
                        padding: "8px 12px",
                        borderRadius: "6px",
                        fontSize: "0.8rem",
                        color: "#64748b",
                        marginBottom: "12px",
                      }}
                    >
                      <div>
                        👤 <strong>Issued By: </strong>
                        <span style={{ fontWeight: 600 }}>{f.reportedBy?.name || "Chairperson"}</span>
                        {f.committee?.name ? (
                          <span style={{ fontWeight: 600, color: "#1d4ed8" }}> ({f.committee.name})</span>
                        ) : null}
                      </div>
                      <div style={{ marginTop: "4px" }}>
                        📅 <strong>Reported On: </strong>
                        {new Date(f.createdAt).toLocaleDateString()} at{" "}
                        {new Date(f.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>

                    {/* RESOLUTION STATUS BANNER */}
                    {isResolved && (
                      <div
                        style={{
                          background: "#ecfdf5",
                          border: "1px solid #a7f3d0",
                          borderRadius: "8px",
                          padding: "10px 14px",
                          marginBottom: "12px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ color: "#065f46", fontSize: "0.88rem" }}>
                            ✅ Marked as RESOLVED by Administration
                          </strong>
                          {f.resolvedAt && (
                            <span style={{ fontSize: "0.78rem", color: "#047857" }}>
                              {new Date(f.resolvedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p style={{ margin: "4px 0 0", color: "#047857", fontSize: "0.84rem" }}>
                          <strong>Resolution Notes: </strong>
                          {f.resolutionNotes || "Issue inspected and repaired by campus maintenance staff."}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Actions for Admin */}
                  {isAdmin && (
                    <div
                      style={{
                        borderTop: "1px solid #e2e8f0",
                        paddingTop: "10px",
                        display: "flex",
                        gap: "8px",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "flex-end",
                      }}
                    >
                      {!isResolved ? (
                        <>
                          <button
                            type="button"
                            className="btn-small"
                            style={{
                              background: "#10b981",
                              color: "#ffffff",
                              fontWeight: 700,
                              padding: "6px 14px",
                              border: "none",
                              borderRadius: "6px",
                              cursor: "pointer",
                            }}
                            onClick={() => handleResolveFacilityIssue(f._id)}
                          >
                            ✅ Mark as Resolved
                          </button>

                          {!isInProgress && (
                            <button
                              type="button"
                              className="btn-small"
                              style={{ background: "#3b82f6", color: "#fff" }}
                              onClick={() => handleSetIssueInProgress(f._id)}
                            >
                              ⚙️ Mark In Progress
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-small"
                          style={{ background: "#f59e0b", color: "#fff" }}
                          onClick={() => handleReopenIssue(f._id)}
                        >
                          ↺ Re-open Issue
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW: CLUB OPERATIONAL TASKS (FOR COORDINATORS / CORE MEMBERS) */}
      {/* ========================================================================= */}
      {!isChairperson && activeTab !== "facilities" && (
        <div>
          {/* Status filter bar */}
          <div className="filter-toggle" style={{ marginBottom: "1.5rem" }}>
            {[
              { key: "all", label: "ALL" },
              { key: "assigned", label: "ASSIGNED / PENDING" },
              { key: "in_progress", label: "IN PROGRESS" },
              { key: "blocked", label: "BLOCKED" },
              { key: "completed", label: "COMPLETED" },
            ].map((st) => (
              <button
                key={st.key}
                className={statusFilter === st.key ? "active" : ""}
                onClick={() => setStatusFilter(st.key)}
              >
                {st.label}
              </button>
            ))}
          </div>

          {loading && <p>Loading tasks...</p>}

          {!loading && displayedTasks.length === 0 && (
            <div className="card empty-state" style={{ padding: "3rem 1.5rem" }}>
              <p style={{ fontSize: "1.05rem", fontWeight: "500", margin: 0 }}>
                {activeTab === "my"
                  ? "You do not have any assigned tasks currently."
                  : "No club tasks matching this filter."}
              </p>
              <p style={{ color: "#64748b", fontSize: "0.88rem", marginTop: "6px" }}>
                Tasks assigned by your Event Coordinator will appear here.
              </p>
            </div>
          )}

          <div className="grid">
            {displayedTasks.map((t) => {
              const isDone = t.status === "completed";
              const isInProgress = t.status === "in_progress" || t.status === "accepted";
              const isBlocked = t.status === "blocked" || t.blocker?.isBlocked;
              const isMyTask =
                (t.assignees || []).some((a) => String(a._id || a) === String(user?._id)) ||
                String(t.assignedTo?._id || t.assignedTo) === String(user?._id);

              const borderColor = isDone
                ? "#10b981"
                : isBlocked
                ? "#ef4444"
                : isInProgress
                ? "#3b82f6"
                : "#f59e0b";

              return (
                <div
                  key={t._id}
                  className="card task-card"
                  style={{
                    borderLeft: `5px solid ${borderColor}`,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    {/* Header tags */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "8px" }}>
                      <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                        <span
                          className="tag"
                          style={{
                            background: isDone
                              ? "#d1fae5"
                              : isBlocked
                              ? "#fee2e2"
                              : isInProgress
                              ? "#dbeafe"
                              : "#fef3c7",
                            color: isDone
                              ? "#065f46"
                              : isBlocked
                              ? "#991b1b"
                              : isInProgress
                              ? "#1e40af"
                              : "#92400e",
                            fontWeight: "600",
                            textTransform: "uppercase",
                            fontSize: "0.75rem",
                          }}
                        >
                          {isDone
                            ? "✓ COMPLETED"
                            : isBlocked
                            ? "⚠️ BLOCKED"
                            : t.status === "accepted"
                            ? "⚙️ ACCEPTED"
                            : t.status === "in_progress"
                            ? "⚙️ IN PROGRESS"
                            : "⏳ ASSIGNED"}
                        </span>

                        {t.priority && (
                          <span
                            className="tag"
                            style={{
                              background:
                                t.priority === "urgent" || t.priority === "critical"
                                  ? "#fee2e2"
                                  : t.priority === "high"
                                  ? "#ffedd5"
                                  : "#f1f5f9",
                              color:
                                t.priority === "urgent" || t.priority === "critical"
                                  ? "#991b1b"
                                  : t.priority === "high"
                                  ? "#9a3412"
                                  : "#475569",
                              fontWeight: "600",
                              fontSize: "0.72rem",
                              textTransform: "uppercase",
                            }}
                          >
                            {t.priority}
                          </span>
                        )}

                        {t.event && (
                          <span className="tag" style={{ background: "#ede9fe", color: "#5b21b6", fontSize: "0.72rem" }}>
                            🎉 Event: {t.event.title}
                          </span>
                        )}
                      </div>

                      {isCoordinator && (
                        <button onClick={() => handleDeleteTask(t._id)} className="btn-small danger" style={{ padding: "2px 8px", fontSize: "0.75rem" }}>
                          ✕
                        </button>
                      )}
                    </div>

                    <h3 style={{ margin: "4px 0 6px", fontSize: "1.05rem" }}>{t.title}</h3>
                    <p style={{ margin: "0 0 10px", color: "#334155", fontSize: "0.88rem", lineHeight: 1.4 }}>
                      {t.description || "No description provided."}
                    </p>

                    {/* Blocker Alert Banner */}
                    {isBlocked && (
                      <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", padding: "8px 12px", marginBottom: "10px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ color: "#991b1b", fontWeight: "600", fontSize: "0.82rem" }}>
                            ⚠️ Blocker Reported: {t.blocker?.reason || "Issue encountered preventing progress"}
                          </span>
                          {isMyTask && (
                            <button
                              className="btn-small"
                              style={{ background: "#10b981", color: "#fff", fontSize: "0.75rem", padding: "3px 8px" }}
                              onClick={() => handleClearBlocker(t._id)}
                            >
                              Clear Blocker
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Assignees & Meta */}
                    <div style={{ background: "#f8fafc", padding: "8px 10px", borderRadius: "6px", fontSize: "0.8rem", color: "#64748b", marginBottom: "10px" }}>
                      <div style={{ marginBottom: "4px" }}>
                        <strong>👥 Assignees: </strong>
                        {t.assignees && t.assignees.length > 0
                          ? t.assignees.map((a) => a.name).join(", ")
                          : t.assignedTo?.name || "Unassigned"}
                      </div>
                      <div>
                        <span>✍️ Delegated by: <strong>{t.assignedBy?.name || "Leadership"}</strong></span>
                        {t.dueDate && (
                          <span style={{ marginLeft: "12px" }}>
                            ⏰ Due: <strong>{new Date(t.dueDate).toLocaleDateString()}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Progress Notes */}
                    {t.progressNotes && t.progressNotes.length > 0 && (
                      <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: "8px", marginTop: "8px", fontSize: "0.78rem" }}>
                        <span style={{ fontWeight: "600", color: "#475569" }}>Updates & Notes:</span>
                        <ul style={{ margin: "4px 0 0", paddingLeft: "16px", color: "#64748b" }}>
                          {t.progressNotes.slice(-2).map((n, i) => (
                            <li key={i}>
                              <strong>{n.author?.name || "Member"}:</strong> {n.note}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "10px", marginTop: "12px", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                    {isMyTask && (
                      <>
                        {(t.status === "assigned" || t.status === "pending") && (
                          <button
                            className="btn-small"
                            style={{ background: "#4f46e5", color: "#fff" }}
                            onClick={() => handleStatusUpdate(t._id, "accepted")}
                          >
                            ✓ Accept Task
                          </button>
                        )}

                        {t.status === "accepted" && (
                          <button
                            className="btn-small"
                            style={{ background: "#3b82f6", color: "#fff" }}
                            onClick={() => handleStatusUpdate(t._id, "in_progress")}
                          >
                            ▶️ Start Work
                          </button>
                        )}

                        {t.status === "in_progress" && (
                          <>
                            <button
                              className="btn-small"
                              style={{ background: "#10b981", color: "#fff" }}
                              onClick={() => handleStatusUpdate(t._id, "completed")}
                            >
                              ✓ Mark Done
                            </button>
                            <button
                              className="btn-small danger"
                              onClick={() => {
                                setBlockerModalTask(t);
                                setBlockerReasonText("");
                              }}
                            >
                              ⚠️ Report Blocker
                            </button>
                          </>
                        )}

                        <button
                          className="btn-small"
                          style={{ background: "#f1f5f9", color: "#334155" }}
                          onClick={() => {
                            setNoteModalTask(t);
                            setProgressNoteText("");
                          }}
                        >
                          + Add Note
                        </button>
                      </>
                    )}

                    {isCoordinator && !isMyTask && (
                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        {t.status !== "completed" ? (
                          <button
                            className="btn-small"
                            style={{ background: "#10b981", color: "#fff" }}
                            onClick={() => handleStatusUpdate(t._id, "completed")}
                          >
                            ✓ Mark Completed
                          </button>
                        ) : (
                          <button
                            className="btn-small"
                            style={{ background: "#f59e0b", color: "#fff" }}
                            onClick={() => handleStatusUpdate(t._id, "in_progress")}
                          >
                            Re-open
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CHAIRPERSON REPORTS LAB & FACILITY ISSUE (POLISHED CLEAN UI) */}
      {/* ========================================================================= */}
      {showFacilityModal && (
        <div className="modal-backdrop" onClick={() => setShowFacilityModal(false)}>
          <div
            className="modal-content-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "600px",
              width: "100%",
              background: "#ffffff",
              borderRadius: "18px",
              padding: "2rem",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
              border: "1px solid #e2e8f0",
              maxHeight: "92vh",
              overflowY: "auto",
            }}
          >
            <div className="modal-header" style={{ marginBottom: "0.5rem" }}>
              <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px", fontSize: "1.25rem", color: "#0f172a" }}>
                <span>🛠️</span> Report Lab / Campus Facility Issue
              </h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowFacilityModal(false)}
                title="Close"
              >
                ✕
              </button>
            </div>
            <p style={{ color: "#64748b", fontSize: "0.88rem", marginTop: 0, marginBottom: "1.25rem", lineHeight: 1.5 }}>
              Specify which laboratory or room has malfunctioning equipment and what items need fixing. College Administration will review your request and resolve it.
            </p>

            <form onSubmit={handleReportFacilityIssue} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                    Which Lab / Room Needs Fixing? *
                  </label>
                  <input
                    required
                    list="lab-suggestions"
                    placeholder="e.g. Computer Lab 2, AI & Robotics Lab"
                    value={newFacilityIssue.labName}
                    onChange={(e) =>
                      setNewFacilityIssue({
                        ...newFacilityIssue,
                        labName: e.target.value,
                        location: e.target.value,
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.88rem",
                      color: "#0f172a",
                      background: "#ffffff",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                  <datalist id="lab-suggestions">
                    <option value="Computer Lab 1 (Block A)" />
                    <option value="Computer Lab 2 (Block B, 2nd Floor)" />
                    <option value="Computer Lab 3 (Block B, 3rd Floor)" />
                    <option value="AI & Robotics Lab" />
                    <option value="Electronics Workshop Lab" />
                    <option value="Physics Laboratory" />
                    <option value="Chemistry Laboratory" />
                    <option value="Seminar Hall 1" />
                    <option value="Main Auditorium" />
                    <option value="Smart Classroom 204" />
                  </datalist>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                    Facility Category
                  </label>
                  <select
                    value={newFacilityIssue.facility}
                    onChange={(e) => setNewFacilityIssue({ ...newFacilityIssue, facility: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.88rem",
                      color: "#0f172a",
                      background: "#ffffff",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  >
                    <option value="Computer Labs">Computer Labs</option>
                    <option value="Classrooms & Projectors">Classrooms & Projectors</option>
                    <option value="Sports Complex & Grounds">Sports Complex & Grounds</option>
                    <option value="Auditorium">Auditorium & Halls</option>
                    <option value="Library">Library</option>
                    <option value="Campus Wi-Fi / Network">Campus Wi-Fi / Network</option>
                    <option value="Other">Other Facility</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                  What Equipment / Items Need Fixing? *
                </label>
                <input
                  required
                  placeholder="e.g. 5 CPU power supplies, Projector HDMI connection, Soldering iron tips, 3 Lab chairs"
                  value={newFacilityIssue.equipmentOrItems}
                  onChange={(e) => setNewFacilityIssue({ ...newFacilityIssue, equipmentOrItems: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "0.88rem",
                    color: "#0f172a",
                    background: "#ffffff",
                    boxSizing: "border-box",
                    outline: "none",
                  }}
                />
                <span style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "3px", display: "block" }}>
                  List all specific items, hardware, or equipment that need repair or replacement.
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                    Issue Title / Brief Summary *
                  </label>
                  <input
                    required
                    placeholder="e.g. 5 PCs not booting and projector flickering"
                    value={newFacilityIssue.title}
                    onChange={(e) => setNewFacilityIssue({ ...newFacilityIssue, title: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.88rem",
                      color: "#0f172a",
                      background: "#ffffff",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                    Urgency Level
                  </label>
                  <select
                    value={newFacilityIssue.urgency}
                    onChange={(e) => setNewFacilityIssue({ ...newFacilityIssue, urgency: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.88rem",
                      color: "#0f172a",
                      background: "#ffffff",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  >
                    <option value="low">Low (Minor / Routine)</option>
                    <option value="medium">Medium (Standard Attention)</option>
                    <option value="high">High (Impacting Practical Labs)</option>
                    <option value="critical">Urgent / Critical (Emergency Fix)</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                  Detailed Description & Symptoms Observed *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Describe the exact issue, error codes, physical damage, or symptoms observed so the maintenance team can fix it quickly..."
                  value={newFacilityIssue.description}
                  onChange={(e) => setNewFacilityIssue({ ...newFacilityIssue, description: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "0.88rem",
                    color: "#0f172a",
                    background: "#ffffff",
                    boxSizing: "border-box",
                    outline: "none",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "10px",
                  paddingTop: "12px",
                  borderTop: "1px solid #f1f5f9",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowFacilityModal(false)}
                  style={{
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1.5px solid #cbd5e1",
                    padding: "9px 18px",
                    borderRadius: "8px",
                    fontSize: "0.88rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingIssue}
                  style={{
                    background: "#2563eb",
                    color: "#ffffff",
                    border: "none",
                    padding: "9px 22px",
                    borderRadius: "8px",
                    fontSize: "0.88rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(37,99,235,0.25)",
                  }}
                >
                  {submittingIssue ? "Submitting to Admin..." : "🚀 Submit Issue to Administration"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREATE CLUB TASK (FOR EVENT COORDINATORS) */}
      {/* ========================================================================= */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div
            className="modal-content-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "560px",
              width: "100%",
              background: "#ffffff",
              borderRadius: "18px",
              padding: "2rem",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
              border: "1px solid #e2e8f0",
              maxHeight: "92vh",
              overflowY: "auto",
            }}
          >
            <div className="modal-header" style={{ marginBottom: "0.5rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#0f172a" }}>📋 Create & Assign Task</h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCreateModal(false)}
                title="Close"
              >
                ✕
              </button>
            </div>
            <p style={{ color: "#64748b", fontSize: "0.88rem", marginTop: 0, marginBottom: "1.2rem" }}>
              Assign tasks to committee core members for club event operations.
            </p>

            <form onSubmit={handleCreateTask} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "4px" }}>
                  Task Title *
                </label>
                <input
                  required
                  placeholder="e.g. Design Event Banners & Social Posters"
                  value={newTask.title}
                  onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "4px" }}>
                  Description & Deliverables
                </label>
                <textarea
                  rows={3}
                  placeholder="Details, specifications, assets, and expectations..."
                  value={newTask.description}
                  onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "4px" }}>
                    Priority
                  </label>
                  <select
                    value={newTask.priority}
                    onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                    <option value="urgent">Urgent / Critical</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "4px" }}>
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={newTask.dueDate}
                    onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                  />
                </div>
              </div>

              {availableEvents.length > 0 && (
                <div>
                  <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "4px" }}>
                    Associated Event (optional)
                  </label>
                  <select
                    value={newTask.eventId}
                    onChange={(e) => setNewTask({ ...newTask, eventId: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                  >
                    <option value="">-- Standalone Club Task --</option>
                    {availableEvents.map((ev) => (
                      <option key={ev._id} value={ev._id}>
                        {ev.title} ({new Date(ev.date).toLocaleDateString()})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: "0.88rem", fontWeight: "600", marginBottom: "6px" }}>
                  Select Assignees (Multi-Select)
                </label>
                <div
                  style={{
                    maxHeight: "140px",
                    overflowY: "auto",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "8px",
                  }}
                >
                  {availableMembers.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.85rem", color: "#94a3b8" }}>
                      No club members found.
                    </p>
                  ) : (
                    availableMembers.map((m) => {
                      const mId = String(m._id || m);
                      const isChecked = newTask.assigneeIds.includes(mId);
                      return (
                        <label
                          key={mId}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "4px 0",
                            fontSize: "0.88rem",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleAssignee(mId)}
                          />
                          <span>
                            {m.name || "Member"} ({m.branch || "Student"})
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px", paddingTop: "12px", borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1.5px solid #cbd5e1",
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontSize: "0.88rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={creatingTask}
                >
                  {creatingTask ? "Assigning..." : "Assign Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Note Modal */}
      {noteModalTask && (
        <div className="modal-backdrop" onClick={() => setNoteModalTask(null)}>
          <div
            className="modal-content-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "450px", padding: "1.5rem" }}
          >
            <h3 style={{ margin: "0 0 10px" }}>💬 Add Progress Note</h3>
            <p style={{ color: "#64748b", fontSize: "0.85rem", marginTop: 0 }}>
              Task: <strong>{noteModalTask.title}</strong>
            </p>
            <form onSubmit={handleAddProgressNote}>
              <textarea
                required
                rows={3}
                placeholder="Share your latest status update or milestone reached..."
                value={progressNoteText}
                onChange={(e) => setProgressNoteText(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1", marginBottom: "12px" }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setNoteModalTask(null)}
                  style={{
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1.5px solid #cbd5e1",
                    padding: "6px 14px",
                    borderRadius: "6px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Save Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Blocker Modal */}
      {blockerModalTask && (
        <div className="modal-backdrop" onClick={() => setBlockerModalTask(null)}>
          <div
            className="modal-content-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "450px", padding: "1.5rem" }}
          >
            <h3 style={{ margin: "0 0 10px", color: "#dc2626" }}>⚠️ Report a Blocker</h3>
            <p style={{ color: "#64748b", fontSize: "0.85rem", marginTop: 0 }}>
              Flag this task as blocked so leadership can assist you immediately.
            </p>
            <form onSubmit={handleReportBlocker}>
              <textarea
                required
                rows={3}
                placeholder="What is blocking you? (e.g. waiting for auditorium keys, missing budget approval)..."
                value={blockerReasonText}
                onChange={(e) => setBlockerReasonText(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #fca5a5", marginBottom: "12px" }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setBlockerModalTask(null)}
                  style={{
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1.5px solid #cbd5e1",
                    padding: "6px 14px",
                    borderRadius: "6px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn" style={{ background: "#dc2626" }}>
                  Report Blocker
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
