import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";

export default function MyApplications() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = () => {
    setLoading(true);
    api
      .get("/join-requests/my")
      .then((res) => {
        setRequests(res.data || []);
      })
      .catch(() => {
        setRequests([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>My Committee Applications</h1>
          <p className="subtitle">
            Track the status of your applications to join college committees and become an active Core Member.
          </p>
        </div>
        <Link to="/committees" className="primary-btn">
          Explore Committees
        </Link>
      </div>

      {loading && <p>Loading your applications...</p>}

      {!loading && (
        <>
          {requests.length === 0 ? (
            <div className="card empty-state">
              <h3>No applications submitted yet</h3>
              <p>
                You haven't applied for Core Membership in any committee yet. Explore our committees directory to find
                clubs matching your skills and interests!
              </p>
              <Link to="/committees" className="btn-small" style={{ marginTop: "1rem", display: "inline-block" }}>
                Browse Committees →
              </Link>
            </div>
          ) : (
            <div className="grid">
              {requests.map((r) => {
                const statusColors = {
                  approved: "#10b981",
                  pending: "#f59e0b",
                  rejected: "#ef4444",
                };

                return (
                  <div
                    key={r._id}
                    className="card"
                    style={{ borderTop: `4px solid ${statusColors[r.status] || "#6b7280"}` }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <h3 style={{ margin: "0 0 4px" }}>{r.committee?.name || "Committee"}</h3>
                        <span className="tag category-tag">{r.committee?.category}</span>
                      </div>
                      <span
                        className="badge"
                        style={{
                          backgroundColor:
                            r.status === "approved"
                              ? "rgba(16, 185, 129, 0.15)"
                              : r.status === "pending"
                              ? "rgba(245, 158, 11, 0.15)"
                              : "rgba(239, 68, 68, 0.15)",
                          color: statusColors[r.status] || "#374151",
                          textTransform: "uppercase",
                          fontWeight: 600,
                        }}
                      >
                        {r.status === "pending" ? "Pending Review" : r.status}
                      </span>
                    </div>

                    {r.message && (
                      <div style={{ margin: "12px 0", fontSize: "0.9rem", color: "#4b5563" }}>
                        <strong>Your application note:</strong> "{r.message}"
                      </div>
                    )}

                    <div style={{ fontSize: "0.85rem", color: "#9ca3af", margin: "12px 0 16px" }}>
                      Applied on: {new Date(r.createdAt).toLocaleDateString()}
                    </div>

                    <div style={{ borderTop: "1px solid #f3f4f6", paddingTop: "12px" }}>
                      {r.status === "approved" && (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ color: "#059669", fontSize: "0.85rem", fontWeight: 600 }}>
                            ⭐ Approved as Core Member!
                          </span>
                          <Link to={`/committees/${r.committee?._id}`} className="btn-small">
                            View Committee Chapter
                          </Link>
                        </div>
                      )}
                      {r.status === "pending" && (
                        <span style={{ color: "#d97706", fontSize: "0.85rem" }}>
                          ⏳ Under review by the Committee Chairperson.
                        </span>
                      )}
                      {r.status === "rejected" && (
                        <span style={{ color: "#dc2626", fontSize: "0.85rem" }}>
                          ❌ Not accepted for this cycle. You can apply again with an updated note or explore other committees.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
