import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";

export default function Navbar() {
  const { user, logout, deleteAccount, switchContext } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleLogout = () => {
    if (!window.confirm("Are you sure you want to log out of CampusHub?")) return;
    logout();
    navigate("/login");
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      "Are you sure you want to permanently delete your account? This action cannot be undone."
    );

    if (!confirmed) return;

    setDeleting(true);
    try {
      await deleteAccount();
      alert("Account deleted permanently. You can now register with your new role.");
      navigate("/register");
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete account. Please try again.");
    } finally {
      setDeleting(false);
      setShowProfileModal(false);
    }
  };

  const isActive = (path) => {
    if (path === "/dashboard" && location.pathname === "/dashboard") return true;
    if (path !== "/dashboard" && location.pathname.startsWith(path)) return true;
    return false;
  };

  if (!user) {
    return (
      <header className="navbar">
        <div className="nav-container">
          <Link to="/login" className="brand">
            <span className="brand-icon">🏛️</span>
            <span>Campus<strong className="brand-accent">Hub</strong></span>
          </Link>
          <div className="nav-links">
            <Link to="/login" className="nav-item">Sign In</Link>
            <Link to="/register" className="nav-item-btn">Get Started</Link>
          </div>
        </div>
      </header>
    );
  }

  const role = user.role;
  const hasChair =
    role === "chairperson" ||
    role === "committee_head" ||
    Boolean(user.headOf) ||
    Boolean(user.isChairperson) ||
    (user.memberships || []).some((m) => m.isChairperson || m.role === "chairperson") ||
    (user.availableContexts || []).some((c) => c.type === "chairperson");

  const hasCoord =
    role === "coordinator" ||
    Boolean(user.isCoordinator) ||
    (user.coordinatorAssignments && user.coordinatorAssignments.length > 0) ||
    (user.activeCoordAssignments && user.activeCoordAssignments.length > 0) ||
    (user.availableContexts || []).some((c) => c.type === "coordinator");

  const hasAdmin =
    role === "admin" ||
    role === "faculty_advisor" ||
    (user.availableContexts || []).some((c) => c.type === "admin");

  const hasCore =
    role === "core_member" ||
    user.isCoreMember ||
    (user.memberships || []).some((m) => m.isCoreMember || m.role === "core_member") ||
    (user.availableContexts || []).some((c) => c.type === "core_member");

  let displayRole = "Student";
  if (hasAdmin) {
    displayRole = "Admin";
  } else if (hasChair && hasCoord) {
    displayRole = "Chairperson & Coordinator";
  } else if (hasChair) {
    displayRole = "Chairperson";
  } else if (hasCoord) {
    displayRole = "Coordinator";
  } else if (hasCore) {
    displayRole = "Core Member";
  } else if (role === "member") {
    displayRole = "Member";
  }

  const isAdmin = hasAdmin;
  const isChairperson = hasChair;
  const isCoordinator = hasCoord;
  const isCoreMember = hasCore;
  const isMember = role === "member" || hasCore;
  const isStudent = !hasAdmin && !hasChair && !hasCoord && !hasCore;

  const canPost = isChairperson || isCoordinator;
  const myCommitteeId = user.assignedCommittee?._id || user.assignedCommittee || user.headOf;
  const [pendingReqCount, setPendingReqCount] = useState(0);

  useEffect(() => {
    if (isChairperson && myCommitteeId) {
      api
        .get(`/join-requests/committee/${myCommitteeId}`)
        .then((res) => {
          const pending = (res.data || []).filter((r) => r.status === "pending");
          setPendingReqCount(pending.length);
        })
        .catch(() => {});
    }
  }, [user, isChairperson, myCommitteeId, location.pathname]);

  const roleLabels = {
    admin: "Admin",
    faculty_advisor: "Faculty Advisor",
    chairperson: "Chairperson",
    committee_head: "Chairperson",
    coordinator: "Coordinator",
    member: "Member",
    student: "Student",
    fresher: "Fresher",
  };

  return (
    <>
      <header className="navbar">
        <div className="nav-container">
          <Link to="/dashboard" className="brand">
            <span className="brand-icon">🏛️</span>
            <span>Campus<strong className="brand-accent">Hub</strong></span>
          </Link>

          <nav className="nav-links">
            <Link to="/dashboard" className={`nav-item ${isActive("/dashboard") ? "active" : ""}`}>
              Feed
            </Link>

            {myCommitteeId && (isChairperson || isCoordinator || isMember) && (
              <Link
                to={`/committees/${myCommitteeId}`}
                className={`nav-item ${location.pathname === `/committees/${myCommitteeId}` ? "active" : ""}`}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <span>My Committee</span>
                {isChairperson && pendingReqCount > 0 && (
                  <span
                    style={{
                      background: "#ef4444",
                      color: "#ffffff",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: "10px",
                      lineHeight: 1.2,
                    }}
                    title={`${pendingReqCount} pending student Core Member request(s)`}
                  >
                    {pendingReqCount}
                  </span>
                )}
              </Link>
            )}

            <Link to="/committees" className={`nav-item ${isActive("/committees") && location.pathname === "/committees" ? "active" : ""}`}>
              Committees
            </Link>

            {(isChairperson || isCoordinator || isMember) && (
              <Link to="/tasks" className={`nav-item ${isActive("/tasks") ? "active" : ""}`}>
                Tasks & Delegation
              </Link>
            )}

            {isStudent && (
              <Link to="/my-applications" className={`nav-item ${isActive("/my-applications") ? "active" : ""}`}>
                My Applications
              </Link>
            )}

            {canPost && (
              <Link to="/manage/notice" className={`nav-item ${isActive("/manage/notice") ? "active" : ""}`}>
                + Notice
              </Link>
            )}
            {isChairperson && (
              <Link to="/manage/event" className={`nav-item ${isActive("/manage/event") ? "active" : ""}`}>
                + Event
              </Link>
            )}

            {isAdmin && (
              <Link to="/admin" className={`nav-item ${location.pathname === "/admin" ? "active" : ""}`}>
                Admin Panel
              </Link>
            )}

            <Link to="/winners" className={`nav-item ${isActive("/winners") ? "active" : ""}`}>
              🏆 Hall of Fame
            </Link>
          </nav>

          <div className="nav-user-cluster">
            <div
              className="user-profile-badge"
              onClick={() => setShowProfileModal(true)}
              style={{ cursor: "pointer" }}
              title="Click to view account settings & role details"
            >
              <div className="user-avatar-circle">
                {user.name?.charAt(0).toUpperCase()}
              </div>
              <div className="user-text-meta">
                <span className="user-name-label">{user.name?.split(" ")[0]} ⚙️</span>
                <span className="role-pill">
                  {displayRole}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Account Profile Modal */}
      {showProfileModal && (
        <div className="modal-backdrop">
          <div className="modal-content-card" style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                <span>👤</span> Account & Role Settings
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowProfileModal(false)}
              >
                ✕
              </button>
            </div>

            <div style={{ margin: "1.25rem 0", background: "#f8fafc", padding: "1.1rem", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: "0.82rem", color: "#64748b", fontWeight: 600, marginBottom: "4px" }}>NAME</div>
              <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "#0f172a" }}>{user.name}</div>

              <div style={{ fontSize: "0.82rem", color: "#64748b", fontWeight: 600, marginTop: "14px", marginBottom: "4px" }}>REGISTERED EMAIL</div>
              <div style={{ fontWeight: 600, color: "#1e40af", wordBreak: "break-all" }}>{user.email}</div>

              <div style={{ fontSize: "0.82rem", color: "#64748b", fontWeight: 600, marginTop: "14px", marginBottom: "6px" }}>CURRENT ACTIVE ROLE</div>
              <span
                style={{
                  display: "inline-block",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  background: hasChair && hasCoord
                    ? "linear-gradient(135deg, #4f46e5, #0284c7)"
                    : hasChair
                    ? "#4f46e5"
                    : hasCoord
                    ? "#0284c7"
                    : hasAdmin
                    ? "#dc2626"
                    : hasCore
                    ? "#f59e0b"
                    : "#64748b",
                  color: "#ffffff",
                }}
              >
                {displayRole}
              </span>
            </div>

            <div
              style={{
                marginTop: "1.25rem",
                borderTop: "1px solid #e2e8f0",
                paddingTop: "1rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn-small danger"
                onClick={handleDeleteAccount}
                disabled={deleting}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#fee2e2",
                  color: "#dc2626",
                  border: "1px solid #fecaca",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {deleting ? "Deleting..." : "🗑️ Delete Account"}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#f1f5f9",
                  color: "#334155",
                  border: "1px solid #cbd5e1",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                🚪 Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
