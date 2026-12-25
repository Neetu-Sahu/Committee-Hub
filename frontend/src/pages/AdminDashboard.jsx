import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("overview"); // overview | insights | appointments | committees | suggestions | facilities
  const [committees, setCommittees] = useState([]);
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");

  const [newCommittee, setNewCommittee] = useState({
    name: "",
    category: "technical",
    description: "",
    tags: "",
    chairpersonId: "",
  });
  const [status, setStatus] = useState("");
  const [overview, setOverview] = useState(null);

  // Role editing modal/inline state
  const [editingUserId, setEditingUserId] = useState(null);
  const [editingRole, setEditingRole] = useState("student");
  const [editingCommitteeId, setEditingCommitteeId] = useState("");

  // Chairperson appointments state
  const [appointments, setAppointments] = useState([]);
  const [loadingAppointments, setLoadingAppointments] = useState(false);
  const [appointmentForm, setAppointmentForm] = useState({
    committeeId: "",
    name: "",
    email: "",
    phone: "",
    year: 3,
  });
  const [appointmentStatus, setAppointmentStatus] = useState({ type: "", message: "" });
  const [submittingAppointment, setSubmittingAppointment] = useState(false);
  const [appointmentFilter, setAppointmentFilter] = useState("all"); // all | assigned | pending_activation | vacant
  const [appointmentSearch, setAppointmentSearch] = useState("");

  // Facility Issues state
  const [facilityIssues, setFacilityIssues] = useState([]);
  const [facilityFilter, setFacilityFilter] = useState("all");
  const [assigningIssue, setAssigningIssue] = useState(null);
  const [assignTaskForm, setAssignTaskForm] = useState({
    assignedToUserId: "",
    dueDate: "",
    taskTitle: "",
    taskDescription: "",
  });
  const [taskAssignStatus, setTaskAssignStatus] = useState("");

  // Student Interest Insights state
  const [interestInsights, setInterestInsights] = useState(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightStatusFilter, setInsightStatusFilter] = useState("all"); // all | gaps | review | covered
  const [insightTypeFilter, setInsightTypeFilter] = useState("all");     // all | interest | skill
  const [insightSearch, setInsightSearch] = useState("");

  const loadInterestInsights = async () => {
    setLoadingInsights(true);
    try {
      const res = await api.get("/analytics/student-interest-insights");
      setInterestInsights(res.data);
    } catch (err) {
      console.error("Failed to load interest insights:", err);
    } finally {
      setLoadingInsights(false);
    }
  };

  const handlePrefillCommittee = (suggested) => {
    setNewCommittee({
      name: suggested.suggestedName || "",
      category: suggested.category || "technical",
      description: suggested.reason || `Official student chapter focusing on ${suggested.targetInterest || ""}.`,
      tags: suggested.targetInterest || "",
      chairpersonId: "",
    });
    setActiveTab("committees");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const capitalize = (str) => {
    if (!str) return "";
    return str
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  };

  const loadCommittees = () =>
    api.get("/committees").then((res) => {
      setCommittees(res.data);
      if (res.data.length > 0) {
        setAppointmentForm((prev) => ({
          ...prev,
          committeeId: prev.committeeId || res.data[0]._id,
        }));
      }
    });

  const loadUsers = () => {
    api
      .get("/users", {
        params: { search: userSearch || undefined, role: userRoleFilter || undefined },
      })
      .then((res) => setUsers(res.data));
  };

  const loadAppointments = async () => {
    setLoadingAppointments(true);
    try {
      const res = await api.get("/appointments/chairpersons");
      setAppointments(res.data);
      if (res.data.length > 0) {
        setAppointmentForm((prev) => ({
          ...prev,
          committeeId: prev.committeeId || res.data[0].committeeId,
        }));
      }
    } catch (err) {
      console.error("Failed to load chairperson appointments:", err);
    } finally {
      setLoadingAppointments(false);
    }
  };

  const loadFacilityIssues = () => {
    api.get("/facility-issues").then((res) => setFacilityIssues(res.data)).catch(() => {});
  };

  useEffect(() => {
    loadCommittees();
    loadAppointments();
    loadFacilityIssues();
    loadInterestInsights();
    api.get("/analytics/overview").then((res) => setOverview(res.data));
  }, []);

  useEffect(() => {
    if (activeTab === "committees") {
      loadUsers();
    } else if (activeTab === "appointments") {
      loadAppointments();
    } else if (activeTab === "facilities") {
      loadFacilityIssues();
      loadUsers();
    } else if (activeTab === "insights") {
      loadInterestInsights();
    }
  }, [activeTab, userRoleFilter]);

  const handleAppointChairperson = async (e) => {
    e.preventDefault();
    if (!appointmentForm.committeeId || !appointmentForm.name || !appointmentForm.email) {
      setAppointmentStatus({
        type: "error",
        message: "Please fill out all required fields (Committee, Name, Email).",
      });
      return;
    }
    setSubmittingAppointment(true);
    setAppointmentStatus({ type: "", message: "" });
    try {
      const res = await api.post("/appointments/chairpersons", appointmentForm);
      setAppointmentStatus({
        type: "success",
        message: res.data.message || "Chairperson appointed successfully!",
      });
      setAppointmentForm((prev) => ({
        committeeId: appointments[0]?.committeeId || prev.committeeId,
        name: "",
        email: "",
        phone: "",
        year: 3,
      }));
      loadAppointments();
      loadCommittees();
    } catch (err) {
      setAppointmentStatus({
        type: "error",
        message: err.response?.data?.message || "Failed to appoint Chairperson",
      });
    } finally {
      setSubmittingAppointment(false);
    }
  };

  const handleRevokeChairperson = async (committeeId, committeeName) => {
    if (
      !window.confirm(
        `Revoke Chairperson appointment for "${committeeName}"? The committee will become vacant.`
      )
    ) {
      return;
    }
    try {
      const res = await api.delete(`/appointments/chairpersons/${committeeId}`);
      alert(res.data.message || "Appointment revoked successfully.");
      loadAppointments();
      loadCommittees();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to revoke appointment");
    }
  };

  const handleUserSearch = (e) => {
    e.preventDefault();
    loadUsers();
  };

  const handleUpdateRole = async (userId) => {
    try {
      await api.put(`/users/${userId}/role`, {
        role: editingRole,
        committeeId: editingCommitteeId || undefined,
      });
      setEditingUserId(null);
      loadUsers();
      loadCommittees();
      alert("User role and assignment updated successfully!");
    } catch (err) {
      alert(err.response?.data?.message || "Failed to update user role");
    }
  };

  const handleCreateCommittee = async (e) => {
    e.preventDefault();
    setStatus("");
    try {
      await api.post("/committees", {
        ...newCommittee,
        tags: newCommittee.tags.split(",").map((t) => t.trim()).filter(Boolean),
        chairpersonId: newCommittee.chairpersonId || undefined,
      });
      setStatus("Committee created successfully!");
      setNewCommittee({ name: "", category: "technical", description: "", tags: "", chairpersonId: "" });
      loadCommittees();
    } catch (err) {
      setStatus(err.response?.data?.message || "Failed to create committee");
    }
  };

  const handleArchiveCommittee = async (id) => {
    if (!window.confirm("Are you sure you want to archive this committee?")) return;
    try {
      await api.delete(`/committees/${id}`);
      loadCommittees();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to archive committee");
    }
  };

  // Facility task assignment handler
  const handleAssignFacilityTask = async (e) => {
    e.preventDefault();
    if (!assigningIssue || !assignTaskForm.assignedToUserId) return;
    setTaskAssignStatus("");
    try {
      await api.post(`/facility-issues/${assigningIssue._id}/assign-task`, assignTaskForm);
      setTaskAssignStatus("Task created and assigned to resolve facility issue!");
      setAssigningIssue(null);
      setAssignTaskForm({ assignedToUserId: "", dueDate: "", taskTitle: "", taskDescription: "" });
      loadFacilityIssues();
    } catch (err) {
      setTaskAssignStatus(err.response?.data?.message || "Failed to assign facility task");
    }
  };

  const handleUpdateFacilityStatus = async (id, newStatus, resolutionNotes) => {
    try {
      await api.put(`/facility-issues/${id}/status`, { status: newStatus, resolutionNotes });
      loadFacilityIssues();
    } catch (err) {
      alert("Failed to update facility issue status");
    }
  };

  const filteredAppointments = appointments.filter((item) => {
    if (appointmentFilter !== "all" && item.assignedStatus !== appointmentFilter) {
      return false;
    }
    if (appointmentSearch.trim()) {
      const q = appointmentSearch.toLowerCase().trim();
      const cName = (item.committeeName || "").toLowerCase();
      const cCat = (item.category || "").toLowerCase();
      const chairName = (item.chairperson?.name || "").toLowerCase();
      const chairEmail = (item.chairperson?.email || "").toLowerCase();
      const apptName = (item.currentAppointment?.name || "").toLowerCase();
      const apptEmail = (item.currentAppointment?.email || "").toLowerCase();

      return (
        cName.includes(q) ||
        cCat.includes(q) ||
        chairName.includes(q) ||
        chairEmail.includes(q) ||
        apptName.includes(q) ||
        apptEmail.includes(q)
      );
    }
    return true;
  });

  const filteredFacilities = facilityIssues.filter((f) => {
    if (facilityFilter === "all") return true;
    return f.status === facilityFilter;
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Institutional Administration & Governance</h1>
          <p className="subtitle">
            Oversee college committees, appoint committee chairpersons, review fresher suggestions, and track campus facilities.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <Link to="/winners" className="btn-small" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
            🏆 Hall of Fame
          </Link>
        </div>
      </div>

      {/* Global Quick Stats - Visible on Overview */}
      {activeTab === "overview" && (
        <div className="stats-row" style={{ marginBottom: "1.5rem" }}>
          <div className="stat-card">
            <span className="stat-number">{committees.length}</span>
            <span>Active Committees</span>
          </div>
          <div className="stat-card">
            <span className="stat-number">
              {appointments.filter((a) => a.assignedStatus === "assigned").length}
            </span>
            <span>Active Chairpersons</span>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: OVERVIEW */}
      {/* ========================================================================= */}
      {activeTab === "overview" && (
        <div>
          <section className="section">
            <h2>Welcome, System Administrator</h2>
            <div className="card" style={{ padding: "1.5rem" }}>
              <h3 style={{ margin: "0 0 0.5rem 0", color: "#1e3a8a" }}>Administrative Scope & Operating Model</h3>
              <p style={{ color: "#475569", lineHeight: 1.6 }}>
                The Administrative Panel is dedicated to institutional oversight, leadership appointments, and campus support.
                Club meetings, event planning, and notices are operated directly by committee chairpersons and coordinators.
              </p>

              <div className="grid" style={{ marginTop: "1rem" }}>
                <div className="card" style={{ borderLeft: "4px solid #8b5cf6" }}>
                  <h4 style={{ margin: "0 0 6px 0" }}>📊 Student Interest Insights</h4>
                  <p style={{ fontSize: "0.88rem", color: "#64748b", margin: 0 }}>
                    Analyze aggregated student interests and skills, identify unrepresented passion areas, and review potential new committee suggestions.
                  </p>
                  <button onClick={() => setActiveTab("insights")} className="btn-small" style={{ marginTop: "10px", background: "#8b5cf6", color: "#fff" }}>
                    View Interest Insights →
                  </button>
                </div>

                <div className="card" style={{ borderLeft: "4px solid #f59e0b" }}>
                  <h4 style={{ margin: "0 0 6px 0" }}>👑 Chairperson Appointments</h4>
                  <p style={{ fontSize: "0.88rem", color: "#64748b", margin: 0 }}>
                    Appoint verified students or pre-authorize incoming chairpersons. Manage leadership assignments across all college committees.
                  </p>
                  <button onClick={() => setActiveTab("appointments")} className="btn-small" style={{ marginTop: "10px", background: "#f59e0b", color: "#fff" }}>
                    Manage Appointments →
                  </button>
                </div>

                <div className="card" style={{ borderLeft: "4px solid #10b981" }}>
                  <h4 style={{ margin: "0 0 6px 0" }}>🏛️ View & Review Committees</h4>
                  <p style={{ fontSize: "0.88rem", color: "#64748b", margin: 0 }}>
                    Monitor active clubs, manage chairperson authorizations, assign user roles, and launch new committees.
                  </p>
                  <button onClick={() => setActiveTab("committees")} className="btn-small" style={{ marginTop: "10px" }}>
                    Review Committees →
                  </button>
                </div>

                <div className="card" style={{ borderLeft: "4px solid #0284c7" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <h4 style={{ margin: "0 0 6px 0" }}>🛠️ Campus & Lab Facility Issues</h4>
                    {facilityIssues.filter((f) => f.status === "open").length > 0 && (
                      <span
                        style={{
                          background: "#fee2e2",
                          color: "#991b1b",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: "10px",
                        }}
                      >
                        {facilityIssues.filter((f) => f.status === "open").length} Pending
                      </span>
                    )}
                  </div>
                  <p style={{ fontSize: "0.88rem", color: "#64748b", margin: 0 }}>
                    Review lab equipment repairs and campus facility requests reported by Committee Chairpersons, and mark them as resolved.
                  </p>
                  <button
                    onClick={() => {
                      setActiveTab("facilities");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="btn-small"
                    style={{ marginTop: "10px", background: "#0284c7", color: "#fff" }}
                  >
                    Manage Facility Issues →
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}




      {/* ========================================================================= */}
      {/* TAB 3: COMMITTEES REVIEW & GOVERNANCE */}
      {/* ========================================================================= */}
      {activeTab === "committees" && (
        <div>
          <button
            type="button"
            onClick={() => {
              setActiveTab("overview");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "#1e293b",
              cursor: "pointer",
              marginBottom: "1.25rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            }}
          >
            ← Back to Admin Panel
          </button>
          {/* Active Committees Review */}
          <section className="section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2>Existing Committees & Activity Review</h2>
            </div>
            <div className="grid">
              {committees.map((c) => (
                <div key={c._id} className="card">
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <h3>{c.name}</h3>
                    <span className="tag category-tag">{c.category}</span>
                  </div>
                  <p>{c.description}</p>
                  <p className="meta-line">
                    👤 <strong>Chairperson:</strong> {c.chairperson?.name || c.head?.name || "Unassigned"}
                    <br />
                    👥 <strong>Members:</strong> {c.memberCount ?? c.members?.length ?? 0}
                  </p>
                  <div style={{ marginTop: "12px", display: "flex", gap: "8px" }}>
                    <a href={`/committees/${c._id}`} className="btn-small">
                      View Profile & Roster →
                    </a>
                    <button
                      className="btn-small danger"
                      onClick={() => handleArchiveCommittee(c._id)}
                    >
                      Archive
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Create New Committee Form */}
          <section className="section">
            <h2>Create a New Committee</h2>
            {status && <div className="hint">{status}</div>}
            <form className="form-card" onSubmit={handleCreateCommittee}>
              <label>Committee Name</label>
              <input
                value={newCommittee.name}
                onChange={(e) => setNewCommittee({ ...newCommittee, name: e.target.value })}
                required
                placeholder="e.g. Robotics & Automation Club"
              />

              <label>Category</label>
              <select
                value={newCommittee.category}
                onChange={(e) => setNewCommittee({ ...newCommittee, category: e.target.value })}
              >
                {["technical", "cultural", "sports", "literary", "social", "research", "placement", "anti-ragging", "other"].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>

              <label>Description</label>
              <textarea
                rows={3}
                value={newCommittee.description}
                onChange={(e) => setNewCommittee({ ...newCommittee, description: e.target.value })}
                required
              />

              <label>Tags (comma-separated - powers student recommendation & gap scoring)</label>
              <input
                value={newCommittee.tags}
                onChange={(e) => setNewCommittee({ ...newCommittee, tags: e.target.value })}
                placeholder="e.g. robotics, automation, arduino, iot"
              />

              <div style={{ display: "flex", gap: "12px", alignItems: "center", marginTop: "1rem" }}>
                <button type="submit" className="primary-btn">Create Committee</button>
                {(newCommittee.name || newCommittee.description) && (
                  <button
                    type="button"
                    className="btn-link"
                    style={{ color: "#64748b", textDecoration: "underline", cursor: "pointer", background: "none", border: "none" }}
                    onClick={() =>
                      setNewCommittee({
                        name: "",
                        category: "technical",
                        description: "",
                        tags: "",
                        chairpersonId: "",
                      })
                    }
                  >
                    Clear Form (Start Blank)
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Chairperson Appointments Link Banner */}
          <section className="section">
            <div
              className="card"
              style={{
                marginBottom: "2rem",
                border: "1px solid #bfdbfe",
                padding: "1.25rem 1.5rem",
                borderRadius: "12px",
                background: "#eff6ff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "1rem",
              }}
            >
              <div>
                <h3 style={{ margin: "0 0 0.25rem 0", color: "#1e3a8a", display: "flex", alignItems: "center", gap: "8px" }}>
                  👑 Committee Chairperson Appointments
                </h3>
                <p style={{ color: "#3b82f6", fontSize: "0.88rem", margin: 0 }}>
                  Appoint existing verified students or register pending candidates for committee leadership with full governance tracking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("appointments");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="primary-btn"
                style={{ padding: "8px 16px", whiteSpace: "nowrap" }}
              >
                Open Appointments Manager →
              </button>
            </div>

            <h3>Active User Directory & Role Assignment</h3>
            <form onSubmit={handleUserSearch} className="search-row" style={{ marginBottom: "1.5rem" }}>
              <input
                placeholder="Search by name or email..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <select value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)}>
                <option value="">All Roles</option>
                <option value="admin">Admin</option>
                <option value="chairperson">Chairperson</option>
                <option value="member">Member</option>
                <option value="student">Student</option>
              </select>
              <button type="submit">Search</button>
            </form>

            <table className="report-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Branch / Year</th>
                  <th>Current Role</th>
                  <th>Assigned Committee</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isEditing = editingUserId === u._id;
                  return (
                    <tr key={u._id}>
                      <td><strong>{u.name}</strong></td>
                      <td>{u.email}</td>
                      <td>{u.branch || "N/A"} - Yr {u.year || "N/A"}</td>
                      <td><span className="tag">{u.role}</span></td>
                      <td>{u.assignedCommittee?.name || u.headOf?.name || "—"}</td>
                      <td>
                        {!isEditing ? (
                          <button
                            className="btn-small"
                            onClick={() => {
                              setEditingUserId(u._id);
                              setEditingRole(u.role);
                              setEditingCommitteeId(u.assignedCommittee?._id || committees[0]?._id || "");
                            }}
                          >
                            Assign Role
                          </button>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            <select
                              value={editingRole}
                              onChange={(e) => setEditingRole(e.target.value)}
                              style={{ padding: "4px" }}
                            >
                              <option value="admin">System Admin</option>
                              <option value="chairperson">Committee Chairperson</option>
                              <option value="member">Committee Member</option>
                              <option value="student">Student</option>
                            </select>

                            {["chairperson", "member"].includes(editingRole) && (
                              <select
                                value={editingCommitteeId}
                                onChange={(e) => setEditingCommitteeId(e.target.value)}
                                style={{ padding: "4px" }}
                              >
                                <option value="">Select committee...</option>
                                {committees.map((c) => (
                                  <option key={c._id} value={c._id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            )}

                            <div style={{ display: "flex", gap: "4px" }}>
                              <button
                                className="btn-small"
                                onClick={() => handleUpdateRole(u._id)}
                              >
                                Save
                              </button>
                              <button
                                className="btn-small danger"
                                onClick={() => setEditingUserId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}





      {/* ========================================================================= */}
      {/* TAB: CHAIRPERSON APPOINTMENTS */}
      {/* ========================================================================= */}
      {activeTab === "appointments" && (
        <div>
          <button
            type="button"
            onClick={() => {
              setActiveTab("overview");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "#1e293b",
              cursor: "pointer",
              marginBottom: "1.25rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            }}
          >
            ← Back to Admin Panel
          </button>
          <section className="section">
          <div style={{ marginBottom: "1.5rem" }}>
            <h2 style={{ margin: "0 0 6px 0" }}>🏛️ Committee Chairperson Appointments</h2>
            <p className="subtitle" style={{ margin: 0 }}>
              Official administrative appointment and oversight of student leadership across all college committees.
              Appointments for registered, verified students activate immediately. Pending appointments for unregistered candidates
              activate automatically as soon as they register and complete 6-digit email OTP verification.
            </p>
          </div>

          {/* Quick Metrics Bar */}
          <div className="stats-row" style={{ marginBottom: "1.75rem" }}>
            <div className="stat-card" style={{ borderLeft: "4px solid #3b82f6" }}>
              <span className="stat-number">{appointments.length}</span>
              <span>Total Committees</span>
            </div>
            <div className="stat-card" style={{ borderLeft: "4px solid #10b981" }}>
              <span className="stat-number">
                {appointments.filter((a) => a.assignedStatus === "assigned").length}
              </span>
              <span>Active Chairpersons</span>
            </div>
            <div className="stat-card" style={{ borderLeft: "4px solid #94a3b8" }}>
              <span className="stat-number">
                {appointments.filter((a) => a.assignedStatus === "vacant").length}
              </span>
              <span>Vacant Committees</span>
            </div>
          </div>

          {/* Appoint / Replace Chairperson Form */}
          <div
            className="card"
            style={{
              padding: "1.5rem",
              marginBottom: "2rem",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              background: "#ffffff",
            }}
          >
            <h3 style={{ margin: "0 0 0.5rem 0", color: "#1e3a8a", display: "flex", alignItems: "center", gap: "8px" }}>
              ➕ Appoint or Replace Committee Chairperson
            </h3>
            <p style={{ color: "#64748b", fontSize: "0.88rem", margin: "0 0 1.25rem 0" }}>
              Select an active committee and designate a candidate. If the student is already registered and verified, their
              Chairperson designation and ClubMembership will update immediately. If they are not registered yet, their email will be
              pre-authorized and will auto-activate upon email OTP verification.
            </p>

            {appointmentStatus.message && (
              <div
                style={{
                  padding: "10px 14px",
                  background: appointmentStatus.type === "success" ? "#dcfce7" : "#fee2e2",
                  color: appointmentStatus.type === "success" ? "#166534" : "#991b1b",
                  border: `1px solid ${appointmentStatus.type === "success" ? "#86efac" : "#fca5a5"}`,
                  borderRadius: "8px",
                  fontSize: "0.9rem",
                  marginBottom: "1.25rem",
                }}
              >
                {appointmentStatus.type === "success" ? "✓ " : "⚠️ "}
                {appointmentStatus.message}
              </div>
            )}

            <form onSubmit={handleAppointChairperson}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Target Committee *
                  </label>
                  <select
                    value={appointmentForm.committeeId}
                    onChange={(e) => setAppointmentForm({ ...appointmentForm, committeeId: e.target.value })}
                    required
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  >
                    <option value="">Select committee...</option>
                    {appointments.map((a) => (
                      <option key={a.committeeId} value={a.committeeId}>
                        {a.committeeName} ({a.category}) — {a.assignedStatus === "assigned" ? `Occupied: ${a.chairperson?.name || "Active"}` : a.assignedStatus === "pending_activation" ? "Pending Activation" : "Vacant"}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Candidate Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rahul Sharma"
                    value={appointmentForm.name}
                    onChange={(e) => setAppointmentForm({ ...appointmentForm, name: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Candidate College Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="student@srmscet.ac.in or gmail.com"
                    value={appointmentForm.email}
                    onChange={(e) => setAppointmentForm({ ...appointmentForm, email: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Phone Number (Optional)
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={appointmentForm.phone}
                    onChange={(e) => setAppointmentForm({ ...appointmentForm, phone: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Academic Year *
                  </label>
                  <select
                    value={appointmentForm.year}
                    onChange={(e) => setAppointmentForm({ ...appointmentForm, year: Number(e.target.value) })}
                    required
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  >
                    <option value={1}>1st Year (Fresher)</option>
                    <option value={2}>2nd Year (Sophomore)</option>
                    <option value={3}>3rd Year (Junior)</option>
                    <option value={4}>4th Year (Senior)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "1.25rem" }}>
                <button
                  type="submit"
                  disabled={submittingAppointment}
                  className="primary-btn"
                  style={{ padding: "9px 20px" }}
                >
                  {submittingAppointment ? "Processing Appointment..." : "+ Appoint Chairperson"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppointmentForm({
                      committeeId: appointments[0]?.committeeId || "",
                      name: "",
                      email: "",
                      phone: "",
                      year: 3,
                    });
                    setAppointmentStatus({ type: "", message: "" });
                  }}
                  className="btn-small"
                  style={{ background: "#f1f5f9", color: "#475569", border: "1px solid #cbd5e1" }}
                >
                  Reset Form
                </button>
              </div>
            </form>
          </div>

          {/* Filter and Search Bar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "1rem",
              marginBottom: "1.25rem",
            }}
          >
            <div className="filter-toggle" style={{ margin: 0 }}>
              <button
                className={appointmentFilter === "all" ? "active" : ""}
                onClick={() => setAppointmentFilter("all")}
              >
                All ({appointments.length})
              </button>
              <button
                className={appointmentFilter === "assigned" ? "active" : ""}
                onClick={() => setAppointmentFilter("assigned")}
              >
                Active ({appointments.filter((a) => a.assignedStatus === "assigned").length})
              </button>
              <button
                className={appointmentFilter === "vacant" ? "active" : ""}
                onClick={() => setAppointmentFilter("vacant")}
              >
                Vacant ({appointments.filter((a) => a.assignedStatus === "vacant").length})
              </button>
            </div>

            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <input
                type="text"
                placeholder="Search committee or appointee..."
                value={appointmentSearch}
                onChange={(e) => setAppointmentSearch(e.target.value)}
                style={{ padding: "6px 12px", minWidth: "260px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
              />
              {appointmentSearch && (
                <button
                  type="button"
                  onClick={() => setAppointmentSearch("")}
                  className="btn-small"
                  style={{ padding: "6px 10px" }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Appointments Table */}
          {loadingAppointments ? (
            <p className="empty-state">Loading committee appointments...</p>
          ) : filteredAppointments.length === 0 ? (
            <p className="empty-state">No committee appointments match your filter criteria.</p>
          ) : (
            <div className="card" style={{ padding: 0, overflow: "hidden", border: "1px solid #e2e8f0" }}>
              <table className="report-table" style={{ width: "100%", margin: 0 }}>
                <thead>
                  <tr style={{ background: "#f8fafc" }}>
                    <th style={{ padding: "12px 16px", textAlign: "left" }}>Committee</th>
                    <th style={{ padding: "12px 16px", textAlign: "left" }}>Category</th>
                    <th style={{ padding: "12px 16px", textAlign: "left" }}>Appointment Status</th>
                    <th style={{ padding: "12px 16px", textAlign: "left" }}>Appointed Chairperson</th>
                    <th style={{ padding: "12px 16px", textAlign: "center" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAppointments.map((item) => {
                    const isAssigned = item.assignedStatus === "assigned";
                    const isPending = item.assignedStatus === "pending_activation";
                    const isVacant = item.assignedStatus === "vacant";

                    return (
                      <tr key={item.committeeId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        {/* Committee Info */}
                        <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
                          <strong style={{ color: "#0f172a", fontSize: "0.95rem" }}>{item.committeeName}</strong>
                          {item.description && (
                            <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b", maxWidth: "280px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {item.description}
                            </p>
                          )}
                        </td>

                        {/* Category */}
                        <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
                          <span className="tag" style={{ textTransform: "capitalize" }}>
                            {item.category}
                          </span>
                        </td>

                        {/* Status Badge */}
                        <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
                          {isAssigned && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                background: "#dcfce7",
                                color: "#166534",
                                border: "1px solid #86efac",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                fontWeight: 600,
                                fontSize: "0.82rem",
                              }}
                            >
                              ✓ Active Chairperson
                            </span>
                          )}
                          {isPending && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                background: "#fef3c7",
                                color: "#92400e",
                                border: "1px solid #fcd34d",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                fontWeight: 600,
                                fontSize: "0.82rem",
                              }}
                            >
                              ⏳ Pending OTP Signup
                            </span>
                          )}
                          {isVacant && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                background: "#f1f5f9",
                                color: "#64748b",
                                border: "1px solid #cbd5e1",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                fontWeight: 600,
                                fontSize: "0.82rem",
                              }}
                            >
                              ⚪ Vacant
                            </span>
                          )}
                        </td>

                        {/* Appointee Details */}
                        <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
                          {isAssigned && item.chairperson ? (
                            <div>
                              <strong style={{ color: "#1e293b", display: "block" }}>
                                👤 {item.chairperson.name}
                              </strong>
                              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                                {item.chairperson.email}
                              </span>
                              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "2px" }}>
                                {item.chairperson.branch ? `${item.chairperson.branch} · ` : ""}
                                Year {item.chairperson.year || 1}
                                {item.chairperson.phone ? ` · 📞 ${item.chairperson.phone}` : ""}
                              </div>
                            </div>
                          ) : isPending && item.currentAppointment ? (
                            <div>
                              <strong style={{ color: "#92400e", display: "block" }}>
                                ⏳ {item.currentAppointment.name}
                              </strong>
                              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                                {item.currentAppointment.email}
                              </span>
                              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "2px" }}>
                                Year {item.currentAppointment.year || 3}
                                {item.currentAppointment.phone ? ` · 📞 ${item.currentAppointment.phone}` : ""}
                                {item.currentAppointment.appointedAt ? ` · Appointed ${new Date(item.currentAppointment.appointedAt).toLocaleDateString()}` : ""}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8", fontStyle: "italic", fontSize: "0.85rem" }}>
                              No chairperson appointed yet
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td style={{ padding: "12px 16px", verticalAlign: "middle", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: "6px", justifyContent: "center", flexWrap: "wrap" }}>
                            {(isAssigned || isPending) && (
                              <button
                                type="button"
                                className="btn-small danger"
                                onClick={() => handleRevokeChairperson(item.committeeId, item.committeeName)}
                                style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                              >
                                Revoke
                              </button>
                            )}
                            {isVacant && (
                              <button
                                type="button"
                                className="btn-small"
                                onClick={() => {
                                  setAppointmentForm((prev) => ({ ...prev, committeeId: item.committeeId }));
                                  window.scrollTo({ top: 180, behavior: "smooth" });
                                }}
                                style={{ padding: "4px 10px", fontSize: "0.8rem", background: "#3b82f6", color: "#fff" }}
                              >
                                Appoint
                              </button>
                            )}
                            <Link
                              to={`/committees/${item.committeeId}`}
                              className="btn-small"
                              style={{ textDecoration: "none", padding: "4px 10px", fontSize: "0.8rem" }}
                            >
                              View Club →
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        </div>
      )}





      {/* ========================================================================= */}
      {/* TAB: STUDENT INTEREST INSIGHTS */}
      {/* ========================================================================= */}
      {activeTab === "insights" && (
        <div>
          <button
            type="button"
            onClick={() => {
              setActiveTab("overview");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "#1e293b",
              cursor: "pointer",
              marginBottom: "1.25rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            }}
          >
            ← Back to Admin Panel
          </button>
          <section className="section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "1.2rem" }}>
              <div>
                <h2 style={{ margin: "0 0 6px 0" }}>📊 Student Interest & Skills Insights</h2>
                <p className="subtitle" style={{ margin: 0 }}>
                  Live aggregated data from student profiles to identify student passions, discover committee coverage gaps, and evaluate potential new clubs.
                </p>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setActiveTab("committees");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                style={{ background: "#4f46e5" }}
              >
                + Create Committee
              </button>
            </div>

            {loadingInsights && <p>Loading student insights and computing committee coverage...</p>}

            {!loadingInsights && interestInsights && (
              <>
                {/* Suggested Committees Advisory Banner */}
                {interestInsights.suggestedCommittees && interestInsights.suggestedCommittees.length > 0 && (
                  <div style={{ padding: "18px 20px", background: "#fef3c7", border: "1px solid #fde047", borderRadius: "10px", marginBottom: "1.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                      <span style={{ fontSize: "1.3rem" }}>💡</span>
                      <h3 style={{ margin: 0, color: "#92400e", fontSize: "1.05rem" }}>
                        Potential Committee Formations (Admin Consideration)
                      </h3>
                    </div>
                    <p style={{ margin: "0 0 14px 0", fontSize: "0.88rem", color: "#78350f" }}>
                      The following club ideas have been surfaced automatically from unmet student interest demand.
                      Administration can review these signals and independently launch a committee if appropriate.
                    </p>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "12px" }}>
                      {interestInsights.suggestedCommittees.map((sug) => (
                        <div
                          key={sug.targetInterest}
                          style={{
                            background: "#ffffff",
                            padding: "14px 16px",
                            borderRadius: "8px",
                            border: "1px solid #fed7aa",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                              <strong style={{ fontSize: "0.95rem", color: "#1e293b" }}>{sug.suggestedName}</strong>
                              <span style={{ fontSize: "0.72rem", padding: "1px 6px", borderRadius: "10px", background: "#fee2e2", color: "#991b1b", fontWeight: 700 }}>
                                {sug.studentCount} interested
                              </span>
                            </div>
                            <span style={{ fontSize: "0.78rem", color: "#64748b", textTransform: "capitalize" }}>
                              Category: {sug.category}
                            </span>
                            <p style={{ margin: "6px 0 12px 0", fontSize: "0.82rem", color: "#475569" }}>
                              {sug.reason}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn-small"
                            onClick={() => handlePrefillCommittee(sug)}
                            style={{ background: "#ea580c", color: "#fff", fontWeight: 600, border: "none", alignSelf: "flex-start", cursor: "pointer" }}
                          >
                            Create This Committee →
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Popular Topics Mini Visual Cards */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "1.5rem" }}>
                  {/* Top Interests */}
                  <div className="card" style={{ padding: "16px" }}>
                    <h4 style={{ margin: "0 0 12px 0", color: "#1e293b", fontSize: "0.95rem" }}>
                      🔥 Most Popular Student Interests
                    </h4>
                    {interestInsights.topInterests && interestInsights.topInterests.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {interestInsights.topInterests.slice(0, 5).map((item) => {
                          const maxCount = interestInsights.topInterests[0]?.studentCount || 1;
                          const percent = Math.min(100, Math.round((item.studentCount / maxCount) * 100));
                          return (
                            <div key={item.name}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: "2px" }}>
                                <span style={{ fontWeight: 600, color: "#334155" }}>{item.name}</span>
                                <span style={{ color: "#64748b" }}>{item.studentCount} students</span>
                              </div>
                              <div style={{ height: "6px", width: "100%", background: "#f1f5f9", borderRadius: "3px", overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${percent}%`, background: "#4f46e5", borderRadius: "3px" }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p style={{ color: "#64748b", fontSize: "0.85rem", margin: 0 }}>No interests recorded yet.</p>
                    )}
                  </div>

                  {/* Top Skills */}
                  <div className="card" style={{ padding: "16px" }}>
                    <h4 style={{ margin: "0 0 12px 0", color: "#1e293b", fontSize: "0.95rem" }}>
                      ⚡ Most Common Student Skills
                    </h4>
                    {interestInsights.topSkills && interestInsights.topSkills.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {interestInsights.topSkills.slice(0, 5).map((item) => {
                          const maxCount = interestInsights.topSkills[0]?.studentCount || 1;
                          const percent = Math.min(100, Math.round((item.studentCount / maxCount) * 100));
                          return (
                            <div key={item.name}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: "2px" }}>
                                <span style={{ fontWeight: 600, color: "#334155" }}>{item.name}</span>
                                <span style={{ color: "#64748b" }}>{item.studentCount} students</span>
                              </div>
                              <div style={{ height: "6px", width: "100%", background: "#f1f5f9", borderRadius: "3px", overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${percent}%`, background: "#059669", borderRadius: "3px" }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p style={{ color: "#64748b", fontSize: "0.85rem", margin: 0 }}>No skills recorded yet.</p>
                    )}
                  </div>
                </div>

                {/* Filter and Search Controls */}
                <div className="card" style={{ padding: "14px 18px", marginBottom: "1rem" }}>
                  <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      placeholder="Search interests or skills (e.g. robotics, dance, python)..."
                      value={insightSearch}
                      onChange={(e) => setInsightSearch(e.target.value)}
                      style={{ flex: 1, minWidth: "220px", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                    />

                    {/* Coverage Status Filter */}
                    <div className="filter-toggle" style={{ margin: 0 }}>
                      <button
                        type="button"
                        className={insightStatusFilter === "all" ? "active" : ""}
                        onClick={() => setInsightStatusFilter("all")}
                      >
                        All Statuses
                      </button>
                      <button
                        type="button"
                        className={insightStatusFilter === "gaps" ? "active" : ""}
                        onClick={() => setInsightStatusFilter("gaps")}
                      >
                        Potential Gaps 🔴
                      </button>
                      <button
                        type="button"
                        className={insightStatusFilter === "review" ? "active" : ""}
                        onClick={() => setInsightStatusFilter("review")}
                      >
                        Under Review 🟠
                      </button>
                      <button
                        type="button"
                        className={insightStatusFilter === "covered" ? "active" : ""}
                        onClick={() => setInsightStatusFilter("covered")}
                      >
                        Well Covered 🟢
                      </button>
                    </div>

                    {/* Type Filter */}
                    <select
                      value={insightTypeFilter}
                      onChange={(e) => setInsightTypeFilter(e.target.value)}
                      style={{ padding: "8px 12px", borderRadius: "6px", border: "1px solid #d1d5db" }}
                    >
                      <option value="all">All Types</option>
                      <option value="interest">Interests Only</option>
                      <option value="skill">Skills Only</option>
                    </select>
                  </div>
                </div>

                {/* Aggregated Insights Table */}
                <div style={{ overflowX: "auto" }}>
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th>Topic / Passion</th>
                        <th>Type</th>
                        <th>Student Count</th>
                        <th>Coverage Status</th>
                        <th>Matching Committee</th>
                        <th>Coverage Analysis & Strategic Suggestion</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        let combined = [
                          ...(interestInsights.interestInsights || []),
                          ...(interestInsights.skillInsights || []),
                        ];

                        if (insightTypeFilter !== "all") {
                          combined = combined.filter((i) => i.type === insightTypeFilter);
                        }

                        if (insightStatusFilter === "gaps") {
                          combined = combined.filter((i) => i.gapStatus === "potential_gap");
                        } else if (insightStatusFilter === "review") {
                          combined = combined.filter((i) => i.gapStatus === "under_review");
                        } else if (insightStatusFilter === "covered") {
                          combined = combined.filter((i) => i.gapStatus === "adequate");
                        }

                        if (insightSearch) {
                          const q = insightSearch.toLowerCase().trim();
                          combined = combined.filter((i) => i.name.toLowerCase().includes(q));
                        }

                        if (combined.length === 0) {
                          return (
                            <tr>
                              <td colSpan="7" style={{ textAlign: "center", padding: "20px", color: "#64748b" }}>
                                No interest or skill records match your selected filters.
                              </td>
                            </tr>
                          );
                        }

                        return combined.map((item) => {
                          const isGap = item.gapStatus === "potential_gap";
                          const isReview = item.gapStatus === "under_review";

                          return (
                            <tr key={`${item.type}-${item.name}`} style={{ background: isGap ? "#fff7f7" : isReview ? "#fffbeb" : undefined }}>
                              <td>
                                <strong>{item.name}</strong>
                              </td>
                              <td>
                                <span style={{ fontSize: "0.75rem", padding: "2px 8px", borderRadius: "10px", background: item.type === "interest" ? "#e0e7ff" : "#dcfce7", color: item.type === "interest" ? "#3730a3" : "#166534", fontWeight: 600 }}>
                                  {item.type === "interest" ? "Interest" : "Skill"}
                                </span>
                              </td>
                              <td>
                                <span style={{ fontWeight: 600, color: "#1e293b" }}>{item.studentCount} students</span>
                              </td>
                              <td>
                                {item.matchStrength === "strong" && (
                                  <span style={{ color: "#16a34a", fontWeight: 600, fontSize: "0.85rem" }}>● Strong Match</span>
                                )}
                                {item.matchStrength === "partial" && (
                                  <span style={{ color: "#d97706", fontWeight: 600, fontSize: "0.85rem" }}>◐ Partial Match</span>
                                )}
                                {item.matchStrength === "uncertain" && (
                                  <span style={{ color: "#ea580c", fontWeight: 600, fontSize: "0.85rem" }}>? Uncertain</span>
                                )}
                                {item.matchStrength === "absent" && (
                                  <span style={{ color: "#dc2626", fontWeight: 600, fontSize: "0.85rem" }}>○ Absent (Gap)</span>
                                )}
                              </td>
                              <td>
                                {item.matchingCommittee ? (
                                  <span style={{ fontSize: "0.88rem", fontWeight: 500 }}>
                                    {item.matchingCommittee.name} <span style={{ color: "#64748b", fontSize: "0.78rem" }}>({item.matchingCommittee.category})</span>
                                  </span>
                                ) : (
                                  <span style={{ color: "#94a3b8", fontStyle: "italic", fontSize: "0.85rem" }}>None found</span>
                                )}
                              </td>
                              <td style={{ fontSize: "0.85rem", color: "#475569" }}>
                                {item.suggestion}
                              </td>
                              <td>
                                {isGap && (
                                  <button
                                    type="button"
                                    className="btn-small"
                                    onClick={() => handlePrefillCommittee({
                                      suggestedName: `${capitalize(item.name)} Club`,
                                      category: "technical",
                                      targetInterest: item.name,
                                      reason: `${item.studentCount} students expressed this ${item.type} with zero existing committee coverage.`,
                                    })}
                                    style={{ fontSize: "0.75rem", padding: "3px 8px", background: "#ea580c", color: "#fff", border: "none", borderRadius: "4px", cursor: "pointer", fontWeight: 600 }}
                                  >
                                    + Form Club
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB: CAMPUS & LAB FACILITY ISSUES */}
      {/* ========================================================================= */}
      {activeTab === "facilities" && (
        <div>
          <button
            type="button"
            onClick={() => {
              setActiveTab("overview");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "#1e293b",
              cursor: "pointer",
              marginBottom: "1.25rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            }}
          >
            ← Back to Admin Panel
          </button>

          <section className="section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "1.2rem" }}>
              <div>
                <h2 style={{ margin: "0 0 6px 0" }}>🛠️ Campus & Laboratory Facility Issues</h2>
                <p className="subtitle" style={{ margin: 0 }}>
                  Review equipment repair requests, lab maintenance tickets, and facility problems submitted by Committee Chairpersons.
                </p>
              </div>
            </div>

            {/* Filter Toggle */}
            <div className="filter-toggle" style={{ marginBottom: "1.5rem" }}>
              {[
                { key: "all", label: `ALL (${facilityIssues.length})` },
                { key: "open", label: `⏳ PENDING (${facilityIssues.filter((f) => f.status === "open").length})` },
                { key: "in_progress", label: `⚙️ IN PROGRESS (${facilityIssues.filter((f) => f.status === "in_progress").length})` },
                { key: "resolved", label: `✅ RESOLVED (${facilityIssues.filter((f) => f.status === "resolved").length})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={facilityFilter === tab.key ? "active" : ""}
                  onClick={() => setFacilityFilter(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredFacilities.length === 0 ? (
              <div className="card empty-state" style={{ padding: "3rem 1.5rem", textAlign: "center" }}>
                <div style={{ fontSize: "2.5rem", marginBottom: "0.5rem" }}>🛠️</div>
                <p style={{ fontSize: "1.05rem", fontWeight: "600", margin: 0 }}>
                  No facility issues matching this filter.
                </p>
                <p style={{ color: "#64748b", fontSize: "0.88rem", marginTop: "6px" }}>
                  When Committee Chairpersons report lab equipment needing repair, they will appear here.
                </p>
              </div>
            ) : (
              <div className="grid">
                {filteredFacilities.map((f) => {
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
                              {isResolved ? "✅ RESOLVED" : isInProgress ? "⚙️ IN PROGRESS" : "⏳ PENDING REVIEW"}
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
                        </div>

                        {/* Lab & Location */}
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                          <span style={{ fontSize: "1rem" }}>📍</span>
                          <strong style={{ fontSize: "1.05rem", color: "#0f172a" }}>
                            {f.labName || f.location}
                          </strong>
                        </div>

                        {/* Items Needing Fixing */}
                        {f.equipmentOrItems && (
                          <div
                            style={{
                              background: "#fef3c7",
                              border: "1px solid #fde68a",
                              borderRadius: "6px",
                              padding: "6px 10px",
                              fontSize: "0.84rem",
                              color: "#92400e",
                              marginBottom: "10px",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            <span>🔧</span>
                            <span>
                              <strong>Items Needing Fixing: </strong>
                              {f.equipmentOrItems}
                            </span>
                          </div>
                        )}

                        <h3 style={{ margin: "6px 0 6px", fontSize: "1rem", color: "#1e293b" }}>{f.title}</h3>
                        <p style={{ margin: "0 0 12px", color: "#475569", fontSize: "0.88rem", lineHeight: 1.5 }}>
                          {f.description}
                        </p>

                        {/* Reporter & Metadata */}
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
                            {f.reportedBy?.email ? (
                              <span style={{ color: "#64748b" }}> • {f.reportedBy.email}</span>
                            ) : null}
                          </div>
                          <div style={{ marginTop: "4px" }}>
                            📅 <strong>Reported On: </strong>
                            {new Date(f.createdAt).toLocaleDateString()} at{" "}
                            {new Date(f.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>

                        {/* Resolved Details Banner */}
                        {isResolved && (
                          <div
                            style={{
                              background: "#ecfdf5",
                              border: "1px solid #a7f3d0",
                              borderRadius: "8px",
                              padding: "10px 12px",
                              marginBottom: "12px",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <strong style={{ color: "#065f46", fontSize: "0.85rem" }}>
                                ✅ Resolved by {f.resolvedBy?.name || "College Administration"}
                              </strong>
                              {f.resolvedAt && (
                                <span style={{ fontSize: "0.75rem", color: "#047857" }}>
                                  {new Date(f.resolvedAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                            <p style={{ margin: "4px 0 0", color: "#047857", fontSize: "0.82rem" }}>
                              <strong>Admin Notes: </strong>
                              {f.resolutionNotes || "Issue inspected and repaired by campus maintenance."}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Admin Actions */}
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
                              onClick={() => {
                                const notes = window.prompt(
                                  "Enter resolution notes for Chairperson (optional):",
                                  "Equipment inspected, repaired, and verified operational by Campus Maintenance."
                                );
                                if (notes !== null) {
                                  handleUpdateFacilityStatus(f._id, "resolved", notes);
                                }
                              }}
                            >
                              ✅ Mark as Resolved
                            </button>

                            {!isInProgress && (
                              <button
                                type="button"
                                className="btn-small"
                                style={{ background: "#3b82f6", color: "#fff" }}
                                onClick={() => handleUpdateFacilityStatus(f._id, "in_progress")}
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
                            onClick={() => handleUpdateFacilityStatus(f._id, "open", "")}
                          >
                            ↺ Re-open Issue
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
