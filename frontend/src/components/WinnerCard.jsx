export default function WinnerCard({ winner, canDelete, onDelete }) {
  return (
    <div className="card winner-card" style={{ position: "relative" }}>
      {winner.photoUrl ? (
        <img src={winner.photoUrl} alt={winner.studentName} className="winner-photo" />
      ) : (
        <div className="winner-photo placeholder">🏆</div>
      )}
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <h4>{winner.studentName}</h4>
          {canDelete && (
            <button
              onClick={() => onDelete && onDelete(winner._id)}
              className="btn-small danger"
              style={{ padding: "2px 8px", fontSize: "0.75rem" }}
              title="Remove Winner"
            >
              ✕
            </button>
          )}
        </div>
        <p className="achievement">{winner.achievement}</p>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", marginTop: "6px" }}>
          <span className="tag category-tag">{winner.committee?.name || "Campus Club"}</span>
          {winner.event?.title && (
            <span
              style={{
                fontSize: "0.75rem",
                background: "#f3e8ff",
                color: "#7e22ce",
                padding: "2px 8px",
                borderRadius: "12px",
                fontWeight: 600,
              }}
            >
              🎯 {winner.event.title}
            </span>
          )}
          <span className="year">{winner.year}</span>
        </div>
      </div>
    </div>
  );
}
