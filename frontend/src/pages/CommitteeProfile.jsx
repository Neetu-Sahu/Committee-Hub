import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import NoticeCard from "../components/NoticeCard";
import EventCard from "../components/EventCard";
import EventDetailModal from "../components/EventDetailModal";

export default function CommitteeProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [committee, setCommittee] = useState(null);
  const [notices, setNotices] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [joinMessage, setJoinMessage] = useState("");
  const [joinStatus, setJoinStatus] = useState("");
  const [myApplication, setMyApplication] = useState(null);
  const [actionFeedback, setActionFeedback] = useState("");
  const [meetings, setMeetings] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingForm, setMeetingForm] = useState({
    title: "",
    agenda: "",
    date: "",
    time: "",
    venue: "Society Meeting Room",
    meetingLink: "",
    meetingType: "club",
    eventId: "",
  });
  const [meetingSubmitting, setMeetingSubmitting] = useState(false);
  const [meetingFeedback, setMeetingFeedback] = useState("");

  const isAdmin = user && (user.role === "admin" || user.role === "faculty_advisor");
  const isStudent = user && (user.role === "student" || user.role === "fresher");

  const isChairperson =
    user &&
    (String(committee?.chairperson?._id || committee?.chairperson || committee?.head?._id || committee?.head) ===
      String(user._id) ||
      String(user.headOf?._id || user.headOf) === String(id) ||
      ((user.role === "chairperson" || user.activeRole === "chairperson" || user.role === "committee_head") &&
        String(user.assignedCommittee?._id || user.assignedCommittee) === String(id)));

  const isCoordinator =
    user &&
    (user.role === "coordinator" || user.activeRole === "coordinator") &&
    ((committee?.coordinators || []).some((c) => String(c._id || c) === String(user._id)) ||
      String(user.assignedCommittee?._id || user.assignedCommittee) === String(id));

  const isMember =
    committee?.members?.some(
      (m) => String(m._id || m) === String(user?._id)
    ) ||
    String(committee?.chairperson?._id || committee?.chairperson) === String(user?._id) ||
    (committee?.coordinators || []).some((c) => String(c._id || c) === String(user?._id));

  // Email visibility rule: Member and leadership emails are private and only visible to the Chairperson or Admin
  const canViewEmails = Boolean(isChairperson || isAdmin);

  const load = () => {
    api.get(`/committees/${id}`).then((res) => {
      setCommittee(res.data);
      // If chairperson, load pending membership applications
      const isChair =
        String(res.data.chairperson?._id || res.data.chairperson || res.data.head?._id || res.data.head) ===
          String(user?._id) ||
        String(user?.assignedCommittee?._id || user?.assignedCommittee || user?.headOf) === String(id);
      if (isChair) {
        api.get(`/join-requests/committee/${id}`).then((rRes) => {
          setPendingRequests((rRes.data || []).filter((r) => r.status === "pending"));
        }).catch(() => {});
      }
    });
    api.get("/notices", { params: { committee: id } }).then((res) => setNotices(res.data));
    api.get("/events", { params: { committee: id } }).then((res) => setEvents(res.data));
    api.get("/meetings", { params: { committee: id } }).then((res) => setMeetings(res.data)).catch(() => {});
    if (isStudent) {
      api.get("/join-requests/my").then((res) => {
        const app = res.data.find((r) => String(r.committee?._id || r.committee) === String(id));
        setMyApplication(app || null);
      });
    }
  };

  useEffect(() => {
    load();
  }, [id, user]);

  const handleJoin = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post("/join-requests", { committeeId: id, message: joinMessage });
      setJoinStatus("Request sent! The committee chairperson will review it.");
      setMyApplication(res.data);
      setJoinMessage("");
    } catch (err) {
      setJoinStatus(err.response?.data?.message || "Failed to send request");
    }
  };

  // Chairperson accepts student membership request
  const handleApproveRequest = async (requestId) => {
    try {
      const res = await api.put(`/join-requests/${requestId}/approve`);
      setActionFeedback(res.data?.message || "Applicant approved and inducted as Core Member! ⭐");
      load();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to approve request");
    }
  };

  // Chairperson rejects membership request
  const handleRejectRequest = async (requestId) => {
    try {
      await api.put(`/join-requests/${requestId}/reject`);
      setActionFeedback("Application marked as rejected.");
      load();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to reject request");
    }
  };

  // Chairperson revokes Core Member status
  const handleRevokeCoreMember = async (userId, userName) => {
    if (!window.confirm(`Are you sure you want to revoke Core Membership for ${userName || "this member"}? They will be removed from this committee and reverted to a regular student.`)) return;
    try {
      await api.delete(`/committees/${id}/members/${userId}`);
      setActionFeedback(`Revoked core membership for ${userName || "member"}.`);
      load();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to revoke member");
    }
  };

  const handleCreateMeeting = async (e) => {
    e.preventDefault();
    setMeetingSubmitting(true);
    setMeetingFeedback("");
    try {
      if (meetingForm.meetingType === "event" && !meetingForm.eventId) {
        alert("Please select the specific event for this event-specific meeting.");
        setMeetingSubmitting(false);
        return;
      }
      await api.post("/meetings", {
        ...meetingForm,
        committeeId: id,
      });
      setMeetingFeedback("Meeting scheduled successfully!");
      setMeetingForm({
        title: "",
        agenda: "",
        date: "",
        time: "",
        venue: "Society Meeting Room",
        meetingLink: "",
        meetingType: "club",
        eventId: events[0]?._id || "",
      });
      setShowMeetingModal(false);
      api.get("/meetings", { params: { committee: id } }).then((res) => setMeetings(res.data)).catch(() => {});
    } catch (err) {
      alert(err.response?.data?.message || "Failed to schedule meeting");
    } finally {
      setMeetingSubmitting(false);
    }
  };

  const handleCancelMeeting = async (meetingId) => {
    if (!window.confirm("Cancel and remove this meeting?")) return;
    try {
      await api.delete(`/meetings/${meetingId}`);
      api.get("/meetings", { params: { committee: id } }).then((res) => setMeetings(res.data)).catch(() => {});
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete meeting");
    }
  };

  if (!committee) return <div className="page">Loading committee details...</div>;

  const chairMembership = (committee.memberships || []).find((m) => m.isChairperson || m.role === "chairperson");
  const chairperson = committee.chairperson || committee.head || chairMembership?.user;
  const isCurrentUserChair = Boolean(
    user &&
    chairperson &&
    (String(chairperson._id || chairperson) === String(user._id) ||
      user.email === chairperson.email)
  );
  const coordinators = committee.coordinators || [];
  // Regular members excluding chairperson and coordinators
  const regularMembers = (committee.members || []).filter(
    (m) =>
      String(m._id) !== String(chairperson?._id) &&
      !coordinators.some((c) => String(c._id) === String(m._id))
  );

  return (
    <div className="page">
      {actionFeedback && <div className="hint" style={{ marginBottom: "1rem" }}>{actionFeedback}</div>}

      <div className="committee-profile-header card">
        {committee.logoUrl ? (
          <img src={committee.logoUrl} alt={committee.name} className="committee-logo large" />
        ) : (
          <div className="committee-logo large placeholder">{committee.name.charAt(0)}</div>
        )}
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <h1>{committee.name}</h1>
            {isChairperson && (
              <span className="badge" style={{ background: "#4f46e5", color: "#fff" }}>
                You are Managing this Committee
              </span>
            )}
          </div>

          <span className="tag category-tag">{committee.category}</span>
          <p style={{ margin: "10px 0" }}>{committee.description}</p>
          <div className="tag-row">
            {(committee.tags || []).map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>

          <div style={{ marginTop: "1rem", display: "flex", gap: "1rem", flexWrap: "wrap", fontSize: "0.9rem", color: "#4b5563" }}>
            <span>👤 <strong>Chairperson:</strong> {chairperson?.name ? `${chairperson.name}${isCurrentUserChair ? " (You)" : ""}` : "Unassigned"}</span>
            <span>⚡ <strong>Coordinators:</strong> {coordinators.length}</span>
            <span>👥 <strong>Total Members:</strong> {committee.members?.length || 0}</span>
          </div>
        </div>
      </div>

      {/* Chairperson & Coordinator Operations Bar */}
      {(isChairperson || isCoordinator) && (
        <div
          className="card"
          style={{
            background: "rgba(240, 249, 255, 0.75)",
            backdropFilter: "blur(14px)",
            border: "1px solid rgba(191, 219, 254, 0.85)",
            marginTop: "1.25rem",
            padding: "1rem 1.25rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <span style={{ fontWeight: 700, color: "#1e3a8a", fontSize: "0.95rem", display: "flex", alignItems: "center", gap: "6px" }}>
                👑 {isChairperson ? "Chairperson Control Panel" : "Coordinator Panel"}
              </span>
              <p style={{ margin: "2px 0 0", fontSize: "0.83rem", color: "#475569" }}>
                Broadcast notices, schedule events, delegate tasks to members, or record Hall of Fame achievements.
              </p>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <Link
                to={`/manage/notice?committee=${committee._id}`}
                className="primary-btn"
                style={{ padding: "8px 14px", fontSize: "0.85rem", textDecoration: "none" }}
              >
                📢 Post Notice
              </Link>
              {isChairperson && (
                <Link
                  to={`/manage/event?committee=${committee._id}`}
                  className="primary-btn"
                  style={{ padding: "8px 14px", fontSize: "0.85rem", background: "#059669", textDecoration: "none" }}
                >
                  🎉 Post Event
                </Link>
              )}
              <Link
                to="/tasks"
                className="btn-small"
                style={{ padding: "8px 14px", fontSize: "0.85rem", textDecoration: "none" }}
              >
                📋 Tasks & Delegation
              </Link>
              <Link
                to="/winners"
                className="btn-small"
                style={{ padding: "8px 14px", fontSize: "0.85rem", textDecoration: "none" }}
              >
                🏆 Hall of Fame
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Member Join Requests (Reviewed by Chairperson Only) */}
      {isChairperson && (
        <section
          className="section"
          style={{
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            borderRadius: "12px",
            padding: "16px 20px",
            marginTop: "1.25rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <div>
              <h3 style={{ margin: 0, color: "#1e3a8a", display: "flex", alignItems: "center", gap: "8px", fontSize: "1.05rem" }}>
                📩 Committee Membership Requests ({pendingRequests.length})
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
                Accepting a student inducts them as a Core Member, making them eligible to be appointed as Event Coordinators.
              </p>
            </div>
            <span style={{ fontSize: "0.8rem", color: "#1d4ed8", fontWeight: 600 }}>Chairperson Authority</span>
          </div>

          {pendingRequests.length === 0 ? (
            <div style={{ background: "#ffffff", padding: "14px 18px", borderRadius: "8px", border: "1px dashed #93c5fd", color: "#64748b", fontSize: "0.88rem" }}>
              No pending student join requests. When students submit a join request, they will appear here to be accepted as Core Members or rejected.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "12px" }}>
              {pendingRequests.map((req) => (
                <div
                  key={req._id}
                  style={{
                    background: "#ffffff",
                    padding: "12px 14px",
                    borderRadius: "8px",
                    border: "1px solid #93c5fd",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <strong style={{ fontSize: "0.95rem", color: "#0f172a" }}>{req.student?.name}</strong>
                      <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
                        {req.student?.email} · {req.student?.branch || "Branch N/A"} Yr {req.student?.year || 1}
                      </p>
                    </div>
                  </div>

                  {req.message && (
                    <p style={{ fontSize: "0.85rem", background: "#f8fafc", padding: "8px 10px", borderRadius: "6px", color: "#334155", margin: "8px 0 10px", borderLeft: "3px solid #3b82f6" }}>
                      "{req.message}"
                    </p>
                  )}

                  <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ padding: "6px 14px", fontSize: "0.82rem", background: "#16a34a", border: "none" }}
                      onClick={() => handleApproveRequest(req._id)}
                    >
                      ✅ Accept (Make Core Member)
                    </button>
                    <button
                      type="button"
                      className="btn-small danger"
                      style={{ padding: "6px 12px", fontSize: "0.82rem" }}
                      onClick={() => handleRejectRequest(req._id)}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Student Join Application Status & Form (Visible ONLY to students/freshers) */}
      {isStudent && !isMember && (
        <div className="card join-box" style={{ background: "#ffffff", border: "1.5px solid #93c5fd", borderRadius: "12px", padding: "20px 24px" }}>
          {myApplication?.status === "pending" ? (
            <div>
              <h3 style={{ margin: "0 0 6px", color: "#1e3a8a", display: "flex", alignItems: "center", gap: "8px" }}>
                <span>⏳</span> Application Submitted (Under Review)
              </h3>
              <p style={{ color: "#d97706", margin: "6px 0", fontSize: "0.9rem" }}>
                Your request to join <strong>{committee.name}</strong> as a <strong>Core Member</strong> has been delivered to the Committee Chairperson for review.
              </p>
              <Link to="/my-applications" className="btn-small" style={{ marginTop: "10px", display: "inline-block" }}>
                Track Status in My Applications →
              </Link>
            </div>
          ) : myApplication?.status === "rejected" ? (
            <div>
              <h3 style={{ margin: "0 0 6px", color: "#dc2626" }}>Application Update</h3>
              <p style={{ color: "#dc2626", margin: "6px 0", fontSize: "0.9rem" }}>
                Your application for Core Membership in this committee was not accepted for this cycle.
              </p>
              <form onSubmit={handleJoin} className="join-form" style={{ marginTop: "10px", display: "flex", gap: "8px" }}>
                <input
                  placeholder="Re-apply with updated note..."
                  value={joinMessage}
                  onChange={(e) => setJoinMessage(e.target.value)}
                  style={{ flex: 1, padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                />
                <button type="submit" className="primary-btn">Re-apply</button>
              </form>
            </div>
          ) : (
            <div>
              <h3 style={{ margin: "0 0 4px", color: "#0f172a", display: "flex", alignItems: "center", gap: "8px", fontSize: "1.15rem" }}>
                <span>⭐</span> Apply to Become a Core Member of {committee.name}
              </h3>
              <p className="subtitle" style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "#64748b" }}>
                Submit an application to the Chairperson. Once accepted, you become an active <strong>Core Member</strong> and become eligible to lead and manage events as an <strong>Event Coordinator</strong>.
              </p>
              {joinStatus && <p className="hint" style={{ marginBottom: "10px", fontWeight: 600, color: "#1d4ed8" }}>{joinStatus}</p>}
              <form onSubmit={handleJoin} className="join-form" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <input
                  placeholder="Explain why you'd like to be a Core Member and how you can contribute..."
                  value={joinMessage}
                  onChange={(e) => setJoinMessage(e.target.value)}
                  style={{ flex: 1, minWidth: "260px", padding: "10px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.9rem" }}
                />
                <button
                  type="submit"
                  className="primary-btn"
                  style={{ background: "linear-gradient(135deg, #2563eb, #1d4ed8)", padding: "10px 20px", fontWeight: 700, borderRadius: "8px" }}
                >
                  ⭐ Request Core Membership
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {isMember && !isChairperson && !isCoordinator && (
        <div className="card join-box success" style={{ background: "rgba(16, 185, 129, 0.1)", borderColor: "#10b981", color: "#065f46" }}>
          ✅ You are an active member of <strong>{committee.name}</strong>.
        </div>
      )}

      {/* Committee Leadership */}
      <section className="section">
        <h2>Committee Leadership</h2>
        <div style={{ maxWidth: "420px" }}>
          {/* Chairperson Card */}
          <div className="card" style={{ borderLeft: "4px solid #4f46e5" }}>
            <span className="tag" style={{ background: "#4f46e5", color: "#fff" }}>CHAIRPERSON</span>
            <h3 style={{ margin: "8px 0 4px" }}>
              {chairperson?.name ? `${chairperson.name}${isCurrentUserChair ? " (You)" : ""}` : "Unassigned"}
            </h3>
            {canViewEmails && (
              <p style={{ fontSize: "0.85rem", color: "#6b7280" }}>{chairperson?.email || "No email registered"}</p>
            )}
            <p style={{ fontSize: "0.85rem" }}>Branch: {chairperson?.branch || "CSE"}, Year {chairperson?.year || "4"}</p>
          </div>
        </div>
      </section>

      {/* Members Section */}
      <section className="section">
        <h2>Committee Members ({committee.members?.length || 0})</h2>
        <table className="report-table">
          <thead>
            <tr>
              <th>Member Name</th>
              {canViewEmails && <th>Email</th>}
              <th>Branch / Year</th>
              <th>Designation</th>
              {isChairperson && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {(committee.members || []).map((m) => {
              const isChair = String(chairperson?._id || chairperson) === String(m._id);
              const coordAssignments = (committee.activeCoordAssignments || []).filter(
                (a) => String(a.user?._id || a.user) === String(m._id)
              );
              const isCoord = coordAssignments.length > 0;

              return (
                <tr key={m._id}>
                  <td>
                    <strong>
                      {m.name}
                      {String(m._id) === String(user?._id) ? " (You)" : ""}
                    </strong>
                  </td>
                  {canViewEmails && <td>{m.email}</td>}
                  <td>{m.branch || "N/A"} - Yr {m.year || "N/A"}</td>
                  <td>
                    {isChair ? (
                      <span className="tag" style={{ background: "#4f46e5", color: "#fff" }}>
                        👑 Chairperson
                      </span>
                    ) : isCoord ? (
                      <div>
                        <span className="tag" style={{ background: "#0284c7", color: "#fff", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          ⚡ Event Coordinator
                        </span>
                        <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "2px" }}>
                          for: {coordAssignments.map((a) => a.event?.title || "Assigned Event").join(", ")}
                        </div>
                      </div>
                    ) : (
                      <span className="tag" style={{ background: "#f59e0b", color: "#fff" }}>
                        ⭐ Core Member
                      </span>
                    )}
                  </td>
                  {isChairperson && (
                    <td>
                      {isChair ? (
                        <span style={{ color: "#9ca3af", fontSize: "0.85rem" }}>
                          Manage by Admin
                        </span>
                      ) : isCoord ? (
                        <span
                          style={{
                            color: "#64748b",
                            fontSize: "0.8rem",
                            background: "#f1f5f9",
                            padding: "4px 10px",
                            borderRadius: "6px",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            border: "1px solid #e2e8f0",
                          }}
                          title="Event Coordinators are assigned and removed inside that particular event"
                        >
                          🔒 Manage via Event
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-small danger"
                          style={{ padding: "4px 12px", fontSize: "0.82rem" }}
                          onClick={() => handleRevokeCoreMember(m._id, m.name)}
                          title="Revoke Core Membership and remove from committee"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Notices */}
      <section className="section">
        <h2>Announcements & Notices</h2>
        <div className="grid">
          {notices.length === 0 && <p className="empty-state">No notices for this committee yet.</p>}
          {notices.map((n) => (
            <NoticeCard key={n._id} notice={n} />
          ))}
        </div>
      </section>

      {/* Events */}
      <section className="section">
        <h2>Scheduled Events</h2>
        <div className="grid">
          {events.length === 0 && <p className="empty-state">No scheduled events yet.</p>}
          {events.map((e) => (
            <EventCard
              key={e._id}
              event={e}
              onSelect={(eventId) => setSelectedEventId(eventId)}
            />
          ))}
        </div>
      </section>

      {/* Committee & Event Meetings */}
      <section className="section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h2 style={{ margin: "0 0 4px 0" }}>📅 Committee & Event Meetings</h2>
            <p className="subtitle" style={{ margin: 0 }}>
              Internal meetings convened by the Committee Chairperson. Club-wide meetings are open to all club members; event-specific meetings are exclusively for Event Coordinators.
            </p>
          </div>
          {isChairperson && (
            <button
              type="button"
              onClick={() => {
                setShowMeetingModal(!showMeetingModal);
                if (events.length > 0 && !meetingForm.eventId) {
                  setMeetingForm((prev) => ({ ...prev, eventId: events[0]._id }));
                }
              }}
              className="primary-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              {showMeetingModal ? "✕ Close Form" : "+ Schedule Meeting"}
            </button>
          )}
        </div>

        {meetingFeedback && (
          <div style={{ padding: "8px 12px", background: "#dcfce7", color: "#166534", borderRadius: "6px", marginBottom: "1rem" }}>
            ✓ {meetingFeedback}
          </div>
        )}

        {/* Chairperson Meeting Scheduling Form */}
        {showMeetingModal && isChairperson && (
          <div
            className="card form-card"
            style={{
              marginBottom: "2rem",
              border: "1.5px solid #3b82f6",
              background: "#ffffff",
              padding: "2rem",
              borderRadius: "14px",
              boxShadow: "0 10px 25px -5px rgba(59, 130, 246, 0.12)",
            }}
          >
            <div style={{ marginBottom: "1.25rem", borderBottom: "1px solid #e2e8f0", paddingBottom: "12px" }}>
              <h3 style={{ margin: "0 0 4px 0", color: "#1e3a8a", fontSize: "1.25rem", display: "flex", alignItems: "center", gap: "8px" }}>
                <span>📅</span> Schedule a Committee Meeting
              </h3>
              <p style={{ color: "#64748b", fontSize: "0.88rem", margin: 0 }}>
                Convene a formal club-wide assembly or an event coordinator briefing with full schedule and agenda.
              </p>
            </div>

            <form onSubmit={handleCreateMeeting} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Meeting Scope Selector (Segmented Cards) */}
              <div>
                <label style={{ display: "block", fontWeight: 700, color: "#0f172a", marginBottom: "8px", fontSize: "0.9rem" }}>
                  Meeting Target & Scope *
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
                  {/* Scope Option 1: Club-Wide */}
                  <div
                    onClick={() => setMeetingForm({ ...meetingForm, meetingType: "club" })}
                    style={{
                      padding: "14px 16px",
                      borderRadius: "10px",
                      border: meetingForm.meetingType === "club" ? "2px solid #2563eb" : "1.5px solid #cbd5e1",
                      background: meetingForm.meetingType === "club" ? "#eff6ff" : "#f8fafc",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
                      <input
                        type="radio"
                        name="meetingType"
                        value="club"
                        checked={meetingForm.meetingType === "club"}
                        onChange={() => {}}
                        style={{ width: "auto", margin: 0, cursor: "pointer" }}
                      />
                      <strong style={{ fontSize: "0.95rem", color: "#1e3a8a" }}>🏢 Club-Wide Meeting</strong>
                    </div>
                    <p style={{ margin: "2px 0 0 26px", fontSize: "0.8rem", color: "#64748b", lineHeight: 1.4 }}>
                      Open to all active club members. Ideal for general body assemblies, milestone reviews, and club-wide planning.
                    </p>
                  </div>

                  {/* Scope Option 2: Event-Specific */}
                  <div
                    onClick={() =>
                      setMeetingForm({
                        ...meetingForm,
                        meetingType: "event",
                        eventId: meetingForm.eventId || events[0]?._id || "",
                      })
                    }
                    style={{
                      padding: "14px 16px",
                      borderRadius: "10px",
                      border: meetingForm.meetingType === "event" ? "2px solid #8b5cf6" : "1.5px solid #cbd5e1",
                      background: meetingForm.meetingType === "event" ? "#faf5ff" : "#f8fafc",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
                      <input
                        type="radio"
                        name="meetingType"
                        value="event"
                        checked={meetingForm.meetingType === "event"}
                        onChange={() => {}}
                        style={{ width: "auto", margin: 0, cursor: "pointer" }}
                      />
                      <strong style={{ fontSize: "0.95rem", color: "#6b21a8" }}>🎯 Event-Specific Meeting</strong>
                    </div>
                    <p style={{ margin: "2px 0 0 26px", fontSize: "0.8rem", color: "#64748b", lineHeight: 1.4 }}>
                      Restricted strictly to appointed Event Coordinators of the selected event. Ideal for logistics and team briefings.
                    </p>
                  </div>
                </div>
              </div>

              {/* Event Selector (if event-specific) */}
              {meetingForm.meetingType === "event" && (
                <div style={{ padding: "12px 14px", background: "#f5f3ff", borderRadius: "10px", border: "1px solid #ddd6fe" }}>
                  <label style={{ fontWeight: 700, display: "block", marginBottom: "6px", fontSize: "0.88rem", color: "#5b21b6" }}>
                    Select Associated Event *
                  </label>
                  {events.length === 0 ? (
                    <p style={{ color: "#ef4444", fontSize: "0.85rem", margin: 0, fontWeight: 600 }}>
                      ⚠️ No events have been created for this club yet. Please create an event first before scheduling an event-specific meeting.
                    </p>
                  ) : (
                    <select
                      value={meetingForm.eventId}
                      onChange={(e) => setMeetingForm({ ...meetingForm, eventId: e.target.value })}
                      required
                      style={{
                        width: "100%",
                        padding: "11px 14px",
                        borderRadius: "8px",
                        border: "1.5px solid #c4b5fd",
                        fontSize: "0.92rem",
                        background: "#ffffff",
                        fontWeight: 600,
                      }}
                    >
                      <option value="">-- Choose Event to Link Meeting --</option>
                      {events.map((ev) => (
                        <option key={ev._id} value={ev._id}>
                          {ev.title} ({ev.assignedCoordinators?.length || 0} coordinator(s))
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Row 1: Title & Venue */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
                <div>
                  <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                    Meeting Title *
                  </label>
                  <input
                    required
                    style={{ width: "100%", padding: "11px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", background: "#ffffff", boxSizing: "border-box" }}
                    placeholder={
                      meetingForm.meetingType === "event"
                        ? "e.g. Stage Setup & Volunteer Briefing"
                        : "e.g. Monthly Club Assembly & Project Sync"
                    }
                    value={meetingForm.title}
                    onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                    Venue / Location *
                  </label>
                  <input
                    required
                    style={{ width: "100%", padding: "11px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", background: "#ffffff", boxSizing: "border-box" }}
                    value={meetingForm.venue}
                    onChange={(e) => setMeetingForm({ ...meetingForm, venue: e.target.value })}
                    placeholder="e.g. CS Seminar Hall / Mechanical Lab 2"
                  />
                </div>
              </div>

              {/* Row 2: Date & Time */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
                <div>
                  <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                    Meeting Date *
                  </label>
                  <input
                    type="date"
                    required
                    style={{ width: "100%", padding: "11px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", background: "#ffffff", boxSizing: "border-box" }}
                    value={meetingForm.date}
                    onChange={(e) => setMeetingForm({ ...meetingForm, date: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                    Time (e.g. 03:30 PM) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 03:30 PM"
                    style={{ width: "100%", padding: "11px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", background: "#ffffff", boxSizing: "border-box" }}
                    value={meetingForm.time}
                    onChange={(e) => setMeetingForm({ ...meetingForm, time: e.target.value })}
                  />
                </div>
              </div>

              {/* Virtual Meeting Link */}
              <div>
                <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                  Virtual Meeting Link (optional)
                </label>
                <input
                  type="url"
                  placeholder="https://meet.google.com/... or Zoom link"
                  style={{ width: "100%", padding: "11px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", background: "#ffffff", boxSizing: "border-box" }}
                  value={meetingForm.meetingLink}
                  onChange={(e) => setMeetingForm({ ...meetingForm, meetingLink: e.target.value })}
                />
              </div>

              {/* Agenda Textarea */}
              <div>
                <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                  Agenda & Discussion Topics *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Key deliverables, agenda topics, and announcements to discuss..."
                  style={{ width: "100%", padding: "12px 14px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.92rem", lineHeight: 1.5, background: "#ffffff", boxSizing: "border-box", fontFamily: "inherit" }}
                  value={meetingForm.agenda}
                  onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })}
                />
              </div>

              {/* Action Buttons */}
              <div style={{ marginTop: "0.5rem", display: "flex", gap: "10px", alignItems: "center" }}>
                <button
                  type="submit"
                  disabled={meetingSubmitting}
                  className="primary-btn"
                  style={{ padding: "12px 24px", fontSize: "0.95rem", fontWeight: 700, borderRadius: "8px" }}
                >
                  {meetingSubmitting ? "Scheduling Meeting..." : "📅 Schedule & Announce Meeting"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowMeetingModal(false)}
                  className="btn-link"
                  style={{ padding: "10px 16px", fontSize: "0.92rem" }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Meetings Grid / List */}
        {meetings.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: "2.5rem 1.5rem", color: "#64748b", background: "#ffffff", borderRadius: "12px", border: "1px dashed #cbd5e1" }}>
            <div style={{ fontSize: "2rem", marginBottom: "8px" }}>📅</div>
            <h4 style={{ margin: "0 0 6px 0", color: "#334155", fontSize: "1rem" }}>No Meetings Scheduled Yet</h4>
            <p style={{ margin: 0, fontStyle: "italic", fontSize: "0.88rem" }}>
              {isChairperson
                ? "Click '+ Schedule Meeting' above to convene a club-wide or event coordinator meeting."
                : isMember
                ? "No upcoming meetings scheduled for this club or your assigned events."
                : "Committee meetings are accessible to active club members and event coordinators."}
            </p>
          </div>
        ) : (
          <div className="grid">
            {meetings.map((m) => {
              const isEventMeeting = m.meetingType === "event" || m.meetingType === "coordinators_only";
              return (
                <div
                  key={m._id}
                  className="card"
                  style={{
                    borderLeft: `4px solid ${isEventMeeting ? "#8b5cf6" : "#10b981"}`,
                    background: "#ffffff",
                    padding: "1.25rem",
                    borderRadius: "12px",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: "12px",
                        background: isEventMeeting ? "#f3e8ff" : "#dcfce7",
                        color: isEventMeeting ? "#6b21a8" : "#166534",
                        border: `1px solid ${isEventMeeting ? "#d8b4fe" : "#86efac"}`,
                      }}
                    >
                      {isEventMeeting ? `🎯 Event: ${m.event?.title || "Event Coordinators"}` : "🏢 Club-Wide Meeting"}
                    </span>
                    <span style={{ fontSize: "0.82rem", color: "#64748b", fontWeight: 500 }}>
                      📅 {new Date(m.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                    </span>
                  </div>

                  <h3 style={{ margin: "12px 0 6px", fontSize: "1.1rem", color: "#0f172a" }}>{m.title}</h3>

                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", margin: "8px 0 12px", fontSize: "0.85rem", color: "#475569" }}>
                    <span style={{ background: "#f1f5f9", padding: "3px 10px", borderRadius: "6px" }}>
                      📍 <strong>Venue:</strong> {m.venue}
                    </span>
                    {m.time && (
                      <span style={{ background: "#f1f5f9", padding: "3px 10px", borderRadius: "6px" }}>
                        ⏰ <strong>Time:</strong> {m.time}
                      </span>
                    )}
                  </div>

                  <p style={{ fontSize: "0.9rem", color: "#334155", margin: "0 0 12px 0", lineHeight: 1.6, whiteSpace: "pre-line" }}>
                    {m.agenda}
                  </p>

                  {m.meetingLink && (
                    <div style={{ marginTop: "4px" }}>
                      <a
                        href={m.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          color: "#2563eb",
                          fontWeight: 700,
                          fontSize: "0.85rem",
                          textDecoration: "none",
                        }}
                      >
                        🔗 Open Virtual Meeting Link →
                      </a>
                    </div>
                  )}

                  {isChairperson && (
                    <div style={{ marginTop: "14px", borderTop: "1px solid #f1f5f9", paddingTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="btn-small danger"
                        onClick={() => handleCancelMeeting(m._id)}
                        style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                      >
                        Cancel Meeting
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Event Details & Chairperson Edit Modal */}
      {selectedEventId && (
        <EventDetailModal
          eventId={selectedEventId}
          onClose={() => setSelectedEventId(null)}
          onUpdated={load}
        />
      )}
    </div>
  );
}
