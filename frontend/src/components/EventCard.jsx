import { useAuth } from "../context/AuthContext";

export default function EventCard({ event, onSelect }) {
  const { user } = useAuth();
  const isUpcoming = new Date(event.date) >= new Date();
  const eventDate = new Date(event.date);

  const currentUserId = user?._id ? String(user._id) : null;
  const isMyCoordinatedEvent = Boolean(
    currentUserId && (
      String(event.assignedCoordinator?._id || event.assignedCoordinator) === currentUserId ||
      (event.assignedCoordinators || []).some((c) => String(c?._id || c) === currentUserId)
    )
  );

  const allCoordinators = [];
  if (event.assignedCoordinator && typeof event.assignedCoordinator === "object") {
    allCoordinators.push(event.assignedCoordinator);
  }
  if (Array.isArray(event.assignedCoordinators)) {
    for (const c of event.assignedCoordinators) {
      if (c && typeof c === "object" && !allCoordinators.some((x) => String(x._id) === String(c._id))) {
        allCoordinators.push(c);
      }
    }
  }

  const posterSrc = event.posterUrl
    ? event.posterUrl.startsWith("/")
      ? `https://committeehub-backend.onrender.com${event.posterUrl}`
      : event.posterUrl
    : "";

  return (
    <div
      className="card feed-card event-feed-card"
      style={{
        border: isMyCoordinatedEvent ? "2px solid #f59e0b" : undefined,
        boxShadow: isMyCoordinatedEvent ? "0 4px 14px rgba(245, 158, 11, 0.22)" : undefined,
      }}
      onClick={() => onSelect && onSelect(event._id)}
    >
      {posterSrc ? (
        <div className="event-poster-wrapper">
          <img src={posterSrc} alt={event.title} className="event-poster" />
          <span className={`event-status-floating ${isUpcoming ? "status-upcoming" : "status-past"}`}>
            {isUpcoming ? "⚡ Upcoming" : "Completed"}
          </span>
        </div>
      ) : (
        <div className="event-poster-placeholder">
          <span>🎉 {event.committee?.name || "Campus Event"}</span>
        </div>
      )}

      <div className="feed-card-body">
        {isMyCoordinatedEvent && (
          <div
            style={{
              background: "linear-gradient(135deg, #f59e0b, #d97706)",
              color: "#ffffff",
              padding: "4px 10px",
              fontSize: "0.74rem",
              fontWeight: 800,
              borderRadius: "6px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              marginBottom: "8px",
              letterSpacing: "0.02em",
              boxShadow: "0 2px 6px rgba(217, 119, 6, 0.3)",
              alignSelf: "flex-start",
            }}
          >
            ⚡ You are Event Coordinator
          </div>
        )}

        <div className="feed-card-header">
          <span className={`feed-type event ${isUpcoming ? "" : "past"}`}>
            {isUpcoming ? "EVENT" : "PAST EVENT"}
          </span>
          <span className="feed-committee-tag">{event.committee?.name}</span>
        </div>

        <h4 className="feed-title">{event.title}</h4>
        <p className="feed-snippet">{event.description}</p>

        <div className="event-meta-chips">
          <span className="meta-chip date-chip">
            📅 {eventDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </span>
          {event.venue && (
            <span className="meta-chip venue-chip">
              📍 {event.venue}
            </span>
          )}
        </div>

        {allCoordinators.length > 0 && (
          <div style={{ margin: "8px 0 4px", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>⚡ Coordinators:</span>
            {allCoordinators.map((c) => {
              const isSelf = String(c._id) === currentUserId;
              return (
                <span
                  key={c._id}
                  style={{
                    fontSize: "0.75rem",
                    background: isSelf ? "#fef3c7" : "#f1f5f9",
                    color: isSelf ? "#92400e" : "#334155",
                    border: isSelf ? "1px solid #fde68a" : "1px solid #e2e8f0",
                    padding: "1px 8px",
                    borderRadius: "10px",
                    fontWeight: isSelf ? 700 : 500,
                  }}
                >
                  {c.name} {isSelf ? "(You)" : ""}
                </span>
              );
            })}
          </div>
        )}

        <div className="feed-card-footer">
          <button
            type="button"
            className="action-btn-subtle"
            onClick={(e) => {
              e.stopPropagation();
              if (onSelect) onSelect(event._id);
            }}
          >
            {isMyCoordinatedEvent ? "Manage Event / RSVP →" : "View Details & RSVP →"}
          </button>
          {isUpcoming && (
            <span className="rsvp-callout">
              RSVP Open
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
