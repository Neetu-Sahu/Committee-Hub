import { useState } from "react";

export default function NoticeCard({ notice }) {
  const [showReaderModal, setShowReaderModal] = useState(false);

  const attachmentUrl = notice.attachmentUrl
    ? notice.attachmentUrl.startsWith("/")
      ? `https://committeehub-backend.onrender.com${notice.attachmentUrl}`
      : notice.attachmentUrl
    : "";

  const isPdf =
    notice.attachmentType === "pdf" ||
    (attachmentUrl && attachmentUrl.toLowerCase().includes(".pdf")) ||
    (notice.attachmentName && notice.attachmentName.toLowerCase().endsWith(".pdf"));

  const isImage =
    notice.attachmentType === "image" ||
    (attachmentUrl && !isPdf && (
      attachmentUrl.includes("/uploads/") ||
      attachmentUrl.match(/\.(png|jpe?g|webp|gif)($|\?)/i) ||
      attachmentUrl.startsWith("data:image/")
    ));

  return (
    <>
      <div
        className={`card feed-card notice-feed-card ${notice.pinned ? "notice-pinned" : ""}`}
        onClick={() => setShowReaderModal(true)}
        style={{ cursor: "pointer", transition: "transform 0.15s ease, box-shadow 0.15s ease" }}
      >
        <div className="feed-card-body">
          {/* Header */}
          <div className="feed-card-header">
            <span className="feed-type notice">
              📢 NOTICE
            </span>
            <span className="feed-committee-tag">{notice.committee?.name}</span>
            {notice.pinned && (
              <span className="badge pin-badge">
                📌 Pinned
              </span>
            )}
          </div>

          {/* Notice Topic / Title */}
          <h4 className="feed-title" style={{ fontSize: "1.1rem", marginBottom: "8px" }}>
            {notice.title}
          </h4>

          {/* Softcopy Document Page Preview */}
          {attachmentUrl && (
            <div style={{ margin: "10px 0 12px" }}>
              {isImage ? (
                /* Scanned Notice Image Preview */
                <div
                  style={{
                    borderRadius: "10px",
                    overflow: "hidden",
                    border: "1.5px solid #cbd5e1",
                    maxHeight: "180px",
                    position: "relative",
                    background: "#0f172a",
                  }}
                  title="Click to read full notice"
                >
                  <img
                    src={attachmentUrl}
                    alt={notice.title}
                    style={{
                      width: "100%",
                      maxHeight: "180px",
                      objectFit: "cover",
                      objectPosition: "top",
                      display: "block",
                      filter: "brightness(0.96)",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      bottom: "8px",
                      right: "8px",
                      background: "rgba(15, 23, 42, 0.8)",
                      color: "#ffffff",
                      padding: "3px 10px",
                      borderRadius: "14px",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      backdropFilter: "blur(4px)",
                    }}
                  >
                    <span>🔍</span> Click to read full notice
                  </div>
                </div>
              ) : isPdf ? (
                /* PDF Softcopy Document Preview Banner */
                <div
                  style={{
                    padding: "12px 14px",
                    background: "#f8fafc",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <div style={{ fontSize: "2rem" }}>📑</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ fontSize: "0.9rem", color: "#1e293b", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {notice.attachmentName || "Official Circular Softcopy"}
                    </strong>
                    <span style={{ fontSize: "0.76rem", color: "#2563eb", fontWeight: 600 }}>
                      Official PDF Circular • Click to read full page
                    </span>
                  </div>
                  <span style={{ fontSize: "0.78rem", background: "#dbeafe", color: "#1e40af", padding: "4px 10px", borderRadius: "12px", fontWeight: 700 }}>
                    Read PDF ↗
                  </span>
                </div>
              ) : (
                /* Generic Document Link */
                <div style={{ padding: "8px 12px", background: "#f1f5f9", borderRadius: "8px", fontSize: "0.82rem", color: "#2563eb", fontWeight: 600 }}>
                  📎 Official Circular Document Attached (Click to open)
                </div>
              )}
            </div>
          )}

          {/* Optional Content text (if provided) */}
          {notice.content && !notice.content.includes("Official college circular") && (
            <p className="feed-content-text" style={{ fontSize: "0.88rem", color: "#475569", margin: "6px 0 10px", lineHeight: 1.5 }}>
              {notice.content}
            </p>
          )}

          {/* Footer */}
          <div className="feed-card-footer" style={{ borderTop: "1px solid #f1f5f9", paddingTop: "8px", marginTop: "10px" }}>
            <span className="author-tag" style={{ fontSize: "0.8rem", color: "#64748b" }}>
              By <strong>{notice.createdBy?.name || "Chairperson"}</strong>
            </span>
            <span className="timestamp-tag" style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
              📅 {new Date(notice.createdAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          </div>
        </div>
      </div>

      {/* FULL-SCREEN NOTICE READER MODAL */}
      {showReaderModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 99999,
            padding: "20px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReaderModal(false);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "760px",
              maxHeight: "92vh",
              overflowY: "auto",
              padding: "24px",
              boxShadow: "0 25px 40px -10px rgba(0, 0, 0, 0.3)",
              position: "relative",
            }}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowReaderModal(false)}
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                background: "#f1f5f9",
                border: "none",
                borderRadius: "50%",
                width: "32px",
                height: "32px",
                fontSize: "1.1rem",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#475569",
                fontWeight: "bold",
              }}
              title="Close Notice"
            >
              ✕
            </button>

            {/* Modal Header */}
            <div style={{ marginBottom: "16px", paddingRight: "40px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
                <span className="tag category-tag" style={{ background: "#e0e7ff", color: "#3730a3", fontWeight: 700 }}>
                  📢 {notice.committee?.name || "Official Notice"}
                </span>
                {notice.pinned && (
                  <span className="badge pin-badge" style={{ position: "static" }}>
                    📌 Pinned Notice
                  </span>
                )}
                <span style={{ fontSize: "0.8rem", color: "#64748b", marginLeft: "auto" }}>
                  📅 {new Date(notice.createdAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </span>
              </div>

              <h2 style={{ margin: "4px 0 0", fontSize: "1.4rem", color: "#0f172a" }}>
                {notice.title}
              </h2>
            </div>

            {/* Softcopy Viewer */}
            {attachmentUrl ? (
              <div style={{ marginBottom: "16px" }}>
                {isImage ? (
                  /* High-Resolution Full Notice Image */
                  <div style={{ borderRadius: "10px", overflow: "hidden", border: "1px solid #cbd5e1", background: "#f8fafc", textAlign: "center" }}>
                    <img
                      src={attachmentUrl}
                      alt={notice.title}
                      style={{ maxWidth: "100%", maxHeight: "65vh", objectFit: "contain", display: "block", margin: "0 auto" }}
                    />
                  </div>
                ) : isPdf ? (
                  /* Interactive PDF Embedded Viewer */
                  <div style={{ borderRadius: "10px", overflow: "hidden", border: "1px solid #cbd5e1" }}>
                    <iframe
                      src={attachmentUrl}
                      title={notice.title}
                      style={{ width: "100%", height: "60vh", border: "none", display: "block" }}
                    />
                  </div>
                ) : (
                  <div style={{ padding: "16px", background: "#f8fafc", borderRadius: "10px", textAlign: "center" }}>
                    <p style={{ margin: "0 0 10px", color: "#334155" }}>Attached Document: <strong>{notice.attachmentName || "Official Circular"}</strong></p>
                    <a href={attachmentUrl} target="_blank" rel="noreferrer" className="primary-btn" style={{ textDecoration: "none" }}>
                      📥 Open / Download Document ↗
                    </a>
                  </div>
                )}

                {/* External Open / Download Link */}
                <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                  <a
                    href={attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: "0.85rem", color: "#2563eb", fontWeight: 700, textDecoration: "none" }}
                  >
                    🔗 Open in Separate Tab / Download Softcopy ↗
                  </a>
                </div>
              </div>
            ) : (
              /* No attachment, text only */
              <div style={{ padding: "16px", background: "#f8fafc", borderRadius: "10px", marginBottom: "16px" }}>
                <p style={{ margin: 0, whiteSpace: "pre-line", color: "#334155", lineHeight: 1.6 }}>
                  {notice.content}
                </p>
              </div>
            )}

            {/* Brief content if provided alongside softcopy */}
            {attachmentUrl && notice.content && !notice.content.includes("Official college circular") && (
              <div style={{ padding: "12px 16px", background: "#f8fafc", borderRadius: "8px", marginBottom: "16px" }}>
                <strong style={{ fontSize: "0.85rem", color: "#475569", display: "block", marginBottom: "4px" }}>Note / Summary:</strong>
                <p style={{ margin: 0, color: "#1e293b", fontSize: "0.9rem", lineHeight: 1.5 }}>
                  {notice.content}
                </p>
              </div>
            )}

            {/* Modal Footer */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                Issued by: <strong>{notice.createdBy?.name || "Committee Chairperson"}</strong>
              </span>
              <button
                type="button"
                className="btn-small"
                onClick={() => setShowReaderModal(false)}
                style={{ padding: "6px 16px" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
