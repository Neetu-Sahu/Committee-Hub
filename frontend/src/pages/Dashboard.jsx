import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import NoticeCard from "../components/NoticeCard";
import EventCard from "../components/EventCard";
import EventDetailModal from "../components/EventDetailModal";

const PREDEFINED_INTERESTS = [
  "coding", "ai", "ml", "web development", "robotics", "hackathon",
  "dance", "music", "drama", "singing", "cultural", "fest",
  "sports", "cricket", "football", "fitness", "athletics",
  "photography", "editing", "content writing", "public speaking",
  "debate", "quiz", "social work", "entrepreneurship", "design",
];

const PREDEFINED_SKILLS = [
  "python", "javascript", "java", "c++", "graphic design", "video editing",
  "public speaking", "writing", "photography", "leadership", "event management",
  "react", "ui/ux", "sound engineering", "marketing", "problem solving",
];

export default function Dashboard() {
  const { user, refreshUser } = useAuth();
  const [notices, setNotices] = useState([]);
  const [events, setEvents] = useState([]);
  const [winners, setWinners] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [filter, setFilter] = useState("all"); // all | mine
  const [loading, setLoading] = useState(true);

  // Modal for editing student interests & skills
  const [showInterestsModal, setShowInterestsModal] = useState(false);
  const [studentInterests, setStudentInterests] = useState([]);
  const [studentSkills, setStudentSkills] = useState([]);
  const [customInterestInput, setCustomInterestInput] = useState("");
  const [customSkillInput, setCustomSkillInput] = useState("");
  const [interestsMsg, setInterestsMsg] = useState("");
  const [savingInterests, setSavingInterests] = useState(false);

  // Chairperson Core Member Applications
  const [pendingCoreRequests, setPendingCoreRequests] = useState([]);
  const [requestFeedback, setRequestFeedback] = useState("");

  const openInterestsModal = () => {
    setStudentInterests(user?.interests ? [...user.interests] : []);
    setStudentSkills(user?.skills ? [...user.skills] : []);
    setCustomInterestInput("");
    setCustomSkillInput("");
    setInterestsMsg("");
    setShowInterestsModal(true);
  };

  const handleSaveInterests = async (e) => {
    e.preventDefault();
    setSavingInterests(true);
    setInterestsMsg("");
    try {
      await api.put("/users/me", {
        interests: studentInterests,
        skills: studentSkills,
      });
      if (refreshUser) await refreshUser();
      setInterestsMsg("Interests & skills updated! 🎉 Your recommended committees are now updated.");
      setTimeout(() => {
        setShowInterestsModal(false);
        setInterestsMsg("");
      }, 1600);
    } catch (err) {
      setInterestsMsg(err.response?.data?.message || "Failed to update profile");
    } finally {
      setSavingInterests(false);
    }
  };

  const isChairperson = Boolean(
    user &&
      (user.role === "chairperson" || user.role === "committee_head" || user.activeRole === "chairperson") &&
      Boolean(
        user.headOf ||
        user.isChairperson ||
        (user.memberships || []).some((m) => m.isChairperson || m.role === "chairperson") ||
        (user.availableContexts || []).some((c) => c.type === "chairperson")
      )
  );
  const isCoreMember = Boolean(
    user &&
      !isChairperson &&
      (user.role === "core_member" ||
        user.activeRole === "core_member" ||
        user.isCoreMember ||
        (user.memberships || []).some((m) => (m.isCoreMember || m.role === "core_member") && !m.isChairperson) ||
        (user.availableContexts || []).some((c) => c.type === "core_member"))
  );
  const isAdmin = Boolean(
    user && (user.role === "admin" || user.role === "faculty_advisor" || user.activeRole === "admin")
  );
  const isStudent = !isAdmin && !isChairperson;

  useEffect(() => {
    let noticeParams = {};
    let eventParams = { upcoming: "true" };

    if (filter === "mine") {
      noticeParams = { mine: "true" };
      eventParams = { mine: "true", upcoming: "true" };
    } else if (filter === "coordinated") {
      eventParams = { coordinated: "true", upcoming: "true" };
    }

    setLoading(true);
    Promise.all([
      filter === "coordinated" ? Promise.resolve({ data: [] }) : api.get("/notices", { params: noticeParams }),
      api.get("/events", { params: eventParams }),
      api.get("/winners"),
    ])
      .then(([n, e, w]) => {
        setNotices(n.data || []);
        setEvents(e.data || []);
        setWinners(w.data ? w.data.slice(0, 3) : []);
      })
      .finally(() => setLoading(false));
  }, [filter]);

  const myCommId = String(user?.assignedCommittee?._id || user?.assignedCommittee || user?.headOf?._id || user?.headOf || "");

  const loadPendingCoreRequests = () => {
    if (isChairperson && myCommId) {
      api
        .get(`/join-requests/committee/${myCommId}`)
        .then((res) => {
          setPendingCoreRequests((res.data || []).filter((r) => r.status === "pending"));
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadPendingCoreRequests();
  }, [user, isChairperson, myCommId]);

  const handleApproveCoreRequest = async (requestId) => {
    try {
      const res = await api.put(`/join-requests/${requestId}/approve`);
      setRequestFeedback(res.data?.message || "Student approved and inducted as Core Member! ⭐");
      setPendingCoreRequests((prev) => prev.filter((r) => r._id !== requestId));
      setTimeout(() => setRequestFeedback(""), 4000);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to approve request");
    }
  };

  const handleRejectCoreRequest = async (requestId) => {
    try {
      await api.put(`/join-requests/${requestId}/reject`);
      setRequestFeedback("Application marked as rejected.");
      setPendingCoreRequests((prev) => prev.filter((r) => r._id !== requestId));
      setTimeout(() => setRequestFeedback(""), 4000);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to reject request");
    }
  };

  // Merge notices + events into one reverse-chronological feed
  const feed = [
    ...notices.map((n) => ({ type: "notice", date: n.createdAt, data: n })),
    ...events.map((e) => ({ type: "event", date: e.createdAt, data: e })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  const firstName = user?.name ? user.name.split(" ")[0] : "Student";

  return (
    <div className="page dashboard-page">
      {/* Sleek Minimalist Glassmorphic Hero Banner */}
      <section className="dashboard-glass-hero">
        <div className="glass-hero-main">
          <div className="glass-hero-text">
            <div className="glass-badge">
              <span className="live-pulse"></span>
              <span>Academic Session 2026–2027 • Live Campus Portal</span>
            </div>

            <h1 className="glass-hero-title">
              Greetings, {firstName} ✨
            </h1>
            <p className="glass-hero-desc">
              Stay in the loop with official committee circulars, upcoming campus hackathons, workshops, and student initiatives.
            </p>
          </div>

          {/* Quick Stats in Compact Glass Capsules */}
          <div className="glass-stats-strip">
            <div className="glass-stat-pill">
              <span className="glass-stat-val">{notices.length}</span>
              <span className="glass-stat-lbl">Notices</span>
            </div>
            <div className="glass-stat-pill">
              <span className="glass-stat-val">{events.length}</span>
              <span className="glass-stat-lbl">Events</span>
            </div>
            <div className="glass-stat-pill">
              <span className="glass-stat-val">{winners.length}</span>
              <span className="glass-stat-lbl">Achievers</span>
            </div>
          </div>
        </div>

        {/* Clean, Sleek Actions Row */}
        <div className="glass-hero-actions">
          {isStudent && (
            <button
              className="glass-btn glass-btn-accent"
              onClick={openInterestsModal}
              title="Update your interests and skills for personalized committee recommendations"
            >
              <span>🎯</span> My Interests & Skills
            </button>
          )}

          {isStudent && (
            <Link to="/my-applications" className="glass-btn">
              <span>📂</span> My Applications
            </Link>
          )}

          {isCoreMember && myCommId && (
            <Link to={`/committees/${myCommId}`} className="glass-btn glass-btn-primary">
              <span>🏛️</span> My Committee ({user?.assignedCommittee?.name || "Chapter"})
            </Link>
          )}

          {isCoreMember && (
            <Link to="/tasks" className="glass-btn">
              <span>📋</span> My Assigned Tasks
            </Link>
          )}

          {isChairperson && (
            <Link to="/manage/event" className="glass-btn glass-btn-primary">
              <span>🎉</span> + Post Committee Event
            </Link>
          )}

          {isChairperson && (
            <Link to="/tasks" className="glass-btn">
              <span>📋</span> Tasks & Delegation
            </Link>
          )}

          {isAdmin && (
            <Link to="/admin" className="glass-btn glass-btn-primary">
              <span>🛡️</span> Open Admin Console
            </Link>
          )}
        </div>
      </section>

      {/* Core Member Workspace Card */}
      {isCoreMember && (
        <section
          style={{
            background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
            border: "1.5px solid #86efac",
            borderRadius: "14px",
            padding: "18px 22px",
            marginBottom: "2rem",
            boxShadow: "0 4px 12px rgba(22,163,74,0.06)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "1.8rem" }}>⭐</span>
            <div>
              <h3 style={{ margin: 0, color: "#166534", fontSize: "1.05rem", fontWeight: 700 }}>
                Core Member Workspace — {user?.assignedCommittee?.name || "Active Committee"}
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "#374151" }}>
                You are serving as an active Core Member. You can view tasks assigned to you by club leadership and collaborate on committee initiatives.
              </p>
            </div>
          </div>
          {myCommId && (
            <Link
              to={`/committees/${myCommId}`}
              style={{
                fontSize: "0.85rem",
                color: "#15803d",
                fontWeight: 700,
                textDecoration: "none",
                background: "#ffffff",
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid #bbf7d0",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              Open Committee Chapter →
            </Link>
          )}
        </section>
      )}

      {/* Chairperson Pending Core Member Applications Banner */}
      {isChairperson && pendingCoreRequests.length > 0 && (
        <section
          style={{
            background: "linear-gradient(135deg, #eff6ff 0%, #e0e7ff 100%)",
            border: "1.5px solid #93c5fd",
            borderRadius: "14px",
            padding: "20px 24px",
            marginBottom: "2rem",
            boxShadow: "0 6px 16px rgba(37,99,235,0.08)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "1.6rem" }}>📩</span>
              <div>
                <h3 style={{ margin: 0, color: "#1e3a8a", fontSize: "1.1rem", fontWeight: 700 }}>
                  Incoming Core Member Applications ({pendingCoreRequests.length})
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#475569" }}>
                  Students have applied to become Core Members of your committee. Approved members become eligible to lead events as Coordinators.
                </p>
              </div>
            </div>
            {myCommId && (
              <Link
                to={`/committees/${myCommId}`}
                style={{
                  fontSize: "0.82rem",
                  color: "#1d4ed8",
                  fontWeight: 600,
                  textDecoration: "none",
                  background: "#ffffff",
                  padding: "6px 14px",
                  borderRadius: "8px",
                  border: "1px solid #bfdbfe",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                }}
              >
                View in Committee Chapter →
              </Link>
            )}
          </div>

          {requestFeedback && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                marginBottom: "12px",
                background: "#ecfdf5",
                color: "#065f46",
                border: "1px solid #a7f3d0",
                fontSize: "0.85rem",
                fontWeight: 600,
              }}
            >
              {requestFeedback}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "12px" }}>
            {pendingCoreRequests.map((req) => (
              <div
                key={req._id}
                style={{
                  background: "#ffffff",
                  padding: "14px 16px",
                  borderRadius: "10px",
                  border: "1px solid #bfdbfe",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <strong style={{ fontSize: "0.95rem", color: "#0f172a" }}>{req.student?.name}</strong>
                    <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
                      {req.student?.email} · {req.student?.branch || "Branch N/A"} Yr {req.student?.year || 1}
                    </p>
                  </div>
                  <span
                    style={{
                      background: "#fef3c7",
                      color: "#92400e",
                      padding: "2px 8px",
                      borderRadius: "10px",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                    }}
                  >
                    ⭐ Core Request
                  </span>
                </div>

                {req.message && (
                  <p
                    style={{
                      fontSize: "0.84rem",
                      background: "#f8fafc",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      color: "#334155",
                      margin: "8px 0 10px",
                      borderLeft: "3px solid #3b82f6",
                    }}
                  >
                    "{req.message}"
                  </p>
                )}

                <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                  <button
                    type="button"
                    style={{
                      padding: "6px 14px",
                      fontSize: "0.82rem",
                      background: "#16a34a",
                      color: "#fff",
                      border: "none",
                      borderRadius: "6px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                    onClick={() => handleApproveCoreRequest(req._id)}
                  >
                    ✅ Accept (Make Core Member)
                  </button>
                  <button
                    type="button"
                    style={{
                      padding: "6px 12px",
                      fontSize: "0.82rem",
                      background: "#fee2e2",
                      color: "#dc2626",
                      border: "1px solid #fecaca",
                      borderRadius: "6px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                    onClick={() => handleRejectCoreRequest(req._id)}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}


      {/* Main Feed Section */}
      <section className="section feed-section">
        <div className="feed-header-controls">
          <div>
            <h2 className="section-title">
              <span className="title-icon">⚡</span> Campus Feed & Updates
            </h2>
            <p className="subtitle">Real-time notices and scheduled events across campus societies.</p>
          </div>

          <div className="feed-filter-pills">
            <button
              className={`filter-pill ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              {isAdmin ? "Institute Updates" : "All Committees"} ({notices.length + events.length})
            </button>
            {!isAdmin && (
              <button
                className={`filter-pill ${filter === "mine" ? "active" : ""}`}
                onClick={() => setFilter("mine")}
              >
                {isChairperson || user?.role === "coordinator"
                  ? "My Committee Updates"
                  : "My Joined Clubs & Events"}
              </button>
            )}
            {!isAdmin && (
              <button
                className={`filter-pill ${filter === "coordinated" ? "active" : ""}`}
                onClick={() => setFilter("coordinated")}
              >
                ⚡ My Coordinated Events
              </button>
            )}
          </div>
        </div>

        {loading && (
          <div className="feed-loading-state">
            <div className="loading-spinner"></div>
            <p>Gathering latest campus notices & events...</p>
          </div>
        )}

        {!loading && feed.length === 0 && (
          <div className="card empty-feed-state">
            <div className="empty-icon">📭</div>
            <h3>No updates published yet</h3>
            <p>
              {filter === "coordinated"
                ? "You have not been appointed as Event Coordinator for any upcoming events yet."
                : filter === "mine"
                ? isChairperson || user?.role === "coordinator"
                  ? "Your committee has not posted any notices or events yet."
                  : "You haven't joined any committees yet or your committees haven't posted updates."
                : "Check back later for fresh college announcements and club events."}
            </p>
            {filter === "mine" && isStudent && (
              <Link to="/committees" className="btn-small" style={{ marginTop: "1rem", display: "inline-block" }}>
                Browse & Join Committees →
              </Link>
            )}
          </div>
        )}

        <div className="grid">
          {feed.map((item) =>
            item.type === "notice" ? (
              <NoticeCard key={`n-${item.data._id}`} notice={item.data} />
            ) : (
              <EventCard
                key={`e-${item.data._id}`}
                event={item.data}
                onSelect={(eventId) => setSelectedEventId(eventId)}
              />
            )
          )}
        </div>
      </section>

      {/* Event Details & Registration Modal */}
      {selectedEventId && (
        <EventDetailModal
          eventId={selectedEventId}
          onClose={() => setSelectedEventId(null)}
          onUpdated={() => {
            const params = filter === "mine" ? { mine: "true" } : {};
            api.get("/events", { params: { ...params, upcoming: "true" } }).then((res) => setEvents(res.data));
          }}
        />
      )}

      {/* Student Edit Interests & Skills Modal */}
      {showInterestsModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: "680px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              position: "relative",
              padding: "24px",
              background: "#ffffff",
              borderRadius: "12px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px" }}>
              <div>
                <h2 style={{ margin: "0 0 4px 0", fontSize: "1.35rem" }}>🎯 Edit Your Interests & Skills</h2>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748b" }}>
                  Your selected interests and skills dynamically calculate your recommended committees in the directory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInterestsModal(false)}
                style={{ background: "none", border: "none", fontSize: "1.3rem", color: "#64748b", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {interestsMsg && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "6px",
                  marginBottom: "14px",
                  fontSize: "0.88rem",
                  background: interestsMsg.includes("Fail") || interestsMsg.includes("Error") ? "#fee2e2" : "#ecfdf5",
                  color: interestsMsg.includes("Fail") || interestsMsg.includes("Error") ? "#991b1b" : "#065f46",
                }}
              >
                {interestsMsg}
              </div>
            )}

            <form onSubmit={handleSaveInterests}>
              {/* Interests Section */}
              <div style={{ marginBottom: "1.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <strong style={{ fontSize: "0.95rem", color: "#1e293b" }}>Interests ({studentInterests.length})</strong>
                  <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Click chip to toggle</span>
                </div>

                <div className="chip-grid" style={{ marginBottom: "10px", maxHeight: "150px", overflowY: "auto" }}>
                  {PREDEFINED_INTERESTS.map((opt) => {
                    const isSel = studentInterests.some((i) => i.toLowerCase() === opt.toLowerCase());
                    return (
                      <button
                        type="button"
                        key={opt}
                        className={`chip ${isSel ? "selected" : ""}`}
                        onClick={() => {
                          const norm = opt.toLowerCase();
                          if (isSel) {
                            setStudentInterests(studentInterests.filter((i) => i.toLowerCase() !== norm));
                          } else {
                            setStudentInterests([...studentInterests, norm]);
                          }
                        }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                  <input
                    placeholder="Type custom interest not listed..."
                    value={customInterestInput}
                    onChange={(e) => setCustomInterestInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const v = customInterestInput.trim().toLowerCase();
                        if (v && !studentInterests.some((i) => i.toLowerCase() === v)) {
                          setStudentInterests([...studentInterests, v]);
                          setCustomInterestInput("");
                        }
                      }
                    }}
                    style={{ flex: 1, padding: "6px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.85rem" }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = customInterestInput.trim().toLowerCase();
                      if (v && !studentInterests.some((i) => i.toLowerCase() === v)) {
                        setStudentInterests([...studentInterests, v]);
                        setCustomInterestInput("");
                      }
                    }}
                    style={{ background: "#4f46e5", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "0.85rem", cursor: "pointer", fontWeight: 600 }}
                  >
                    + Add
                  </button>
                </div>

                {studentInterests.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", background: "#f8fafc", borderRadius: "6px" }}>
                    {studentInterests.map((item) => (
                      <span
                        key={item}
                        style={{
                          background: "#4f46e5",
                          color: "#fff",
                          padding: "2px 8px",
                          borderRadius: "14px",
                          fontSize: "0.8rem",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        {item}
                        <button
                          type="button"
                          onClick={() => setStudentInterests(studentInterests.filter((i) => i.toLowerCase() !== item.toLowerCase()))}
                          style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: "0 2px" }}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Skills Section */}
              <div style={{ marginBottom: "1.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <strong style={{ fontSize: "0.95rem", color: "#1e293b" }}>Skills ({studentSkills.length})</strong>
                  <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Click chip to toggle</span>
                </div>

                <div className="chip-grid" style={{ marginBottom: "10px", maxHeight: "150px", overflowY: "auto" }}>
                  {PREDEFINED_SKILLS.map((opt) => {
                    const isSel = studentSkills.some((s) => s.toLowerCase() === opt.toLowerCase());
                    return (
                      <button
                        type="button"
                        key={opt}
                        className={`chip ${isSel ? "selected" : ""}`}
                        onClick={() => {
                          const norm = opt.toLowerCase();
                          if (isSel) {
                            setStudentSkills(studentSkills.filter((s) => s.toLowerCase() !== norm));
                          } else {
                            setStudentSkills([...studentSkills, norm]);
                          }
                        }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                  <input
                    placeholder="Type custom skill..."
                    value={customSkillInput}
                    onChange={(e) => setCustomSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const v = customSkillInput.trim().toLowerCase();
                        if (v && !studentSkills.some((s) => s.toLowerCase() === v)) {
                          setStudentSkills([...studentSkills, v]);
                          setCustomSkillInput("");
                        }
                      }
                    }}
                    style={{ flex: 1, padding: "6px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.85rem" }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = customSkillInput.trim().toLowerCase();
                      if (v && !studentSkills.some((s) => s.toLowerCase() === v)) {
                        setStudentSkills([...studentSkills, v]);
                        setCustomSkillInput("");
                      }
                    }}
                    style={{ background: "#059669", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "0.85rem", cursor: "pointer", fontWeight: 600 }}
                  >
                    + Add
                  </button>
                </div>

                {studentSkills.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", background: "#f8fafc", borderRadius: "6px" }}>
                    {studentSkills.map((item) => (
                      <span
                        key={item}
                        style={{
                          background: "#059669",
                          color: "#fff",
                          padding: "2px 8px",
                          borderRadius: "14px",
                          fontSize: "0.8rem",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        {item}
                        <button
                          type="button"
                          onClick={() => setStudentSkills(studentSkills.filter((s) => s.toLowerCase() !== item.toLowerCase()))}
                          style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: "0 2px" }}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "1rem" }}>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setShowInterestsModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={savingInterests}
                  style={{ background: "#4f46e5", padding: "8px 18px", fontWeight: 600 }}
                >
                  {savingInterests ? "Saving..." : "Save My Interests & Skills"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
