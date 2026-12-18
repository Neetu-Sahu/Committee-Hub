import { Link } from "react-router-dom";

export default function CommitteeCard({ committee }) {
  const categoryIcons = {
    technical: "💻",
    cultural: "🎭",
    sports: "⚽",
    literary: "📚",
    social: "🤝",
    research: "🔬",
    placement: "💼",
    "anti-ragging": "🛡️",
    other: "🏛️",
  };

  const icon = categoryIcons[committee.category] || "🏛️";

  return (
    <div className={`card committee-card ${committee.recommended ? "recommended" : ""}`} style={{ position: "relative" }}>
      {committee.userDesignation && (
        <span
          className="badge"
          style={{
            position: "absolute",
            top: "12px",
            right: "12px",
            background:
              committee.userRole === "chairperson"
                ? "#7c3aed"
                : committee.userRole === "core_member"
                ? "#d97706"
                : committee.userRole === "coordinator"
                ? "#ea580c"
                : "#2563eb",
            color: "#ffffff",
            fontWeight: 800,
            fontSize: "0.75rem",
            padding: "4px 10px",
            borderRadius: "14px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
            zIndex: 2,
          }}
        >
          {committee.userDesignation}
        </span>
      )}

      {committee.recommended && !committee.userDesignation && (
        <span className="badge recommended-badge">
          ✨ Recommended for You
        </span>
      )}

      <div className="committee-card-header">
        {committee.logoUrl ? (
          <img src={committee.logoUrl} alt={committee.name} className="committee-logo" />
        ) : (
          <div className="committee-logo placeholder">
            {icon}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="committee-title" title={committee.name}>{committee.name}</h3>
          <span className={`tag category-tag category-${committee.category}`}>
            {icon} {committee.category}
          </span>
        </div>
      </div>

      <p className="committee-desc">{committee.description}</p>

      <div className="tag-row">
        {(committee.tags || []).slice(0, 4).map((t) => (
          <span key={t} className="tag tag-interest">
            #{t}
          </span>
        ))}
      </div>

      {committee.userCoordinatedEvents && committee.userCoordinatedEvents.length > 0 && (
        <div
          style={{
            margin: "10px 0 6px",
            padding: "6px 10px",
            background: "#fffbeb",
            border: "1px solid #fef3c7",
            borderRadius: "6px",
            fontSize: "0.78rem",
            color: "#92400e",
            fontWeight: 600,
          }}
        >
          ⚡ Assigned Event Coordinator for:{" "}
          <strong>{committee.userCoordinatedEvents.map((ev) => ev.title).join(", ")}</strong>
        </div>
      )}

      <div className="committee-card-footer">
        <span className="member-count-badge">
          👥 {committee.memberCount ?? committee.members?.length ?? 0} members
        </span>
        <Link to={`/committees/${committee._id}`} className="view-committee-btn">
          View Chapter →
        </Link>
      </div>
    </div>
  );
}
