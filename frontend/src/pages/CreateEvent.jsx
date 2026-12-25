import { useEffect, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

export default function CreateEvent() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedCommitteeId = searchParams.get("committee") || searchParams.get("committeeId");

  const [committees, setCommittees] = useState([]);
  const [eligibleCoordinators, setEligibleCoordinators] = useState([]);
  const [selectedCoordinatorIds, setSelectedCoordinatorIds] = useState([]);
  const [selectedMemberToAdd, setSelectedMemberToAdd] = useState("");
  const [loadingEligible, setLoadingEligible] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [posterUploadError, setPosterUploadError] = useState("");

  const [form, setForm] = useState({
    committeeId: "",
    title: "",
    description: "",
    posterUrl: "",
    date: "",
    venue: "",
    registrationLink: "",
  });
  const [status, setStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);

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

  // Fetch committees this user can manage as Chairperson
  useEffect(() => {
    if (!isChairperson) return;
    api.get("/committees").then((res) => {
      const commId = String(user?.assignedCommittee?._id || user?.assignedCommittee || user?.headOf);
      const list = res.data.filter(
        (c) =>
          String(c._id) === commId ||
          String(c._id) === preselectedCommitteeId ||
          String(c.chairperson?._id || c.chairperson) === String(user?._id) ||
          String(c.head?._id || c.head) === String(user?._id)
      );
      setCommittees(list);
      const initialId =
        preselectedCommitteeId && list.some((c) => String(c._id) === preselectedCommitteeId)
          ? preselectedCommitteeId
          : list[0]?._id || "";
      setForm((f) => ({ ...f, committeeId: initialId }));
    });
  }, [user, preselectedCommitteeId, isChairperson]);

  if (!isChairperson) {
    return (
      <div className="page" style={{ maxWidth: "600px", margin: "3rem auto", textAlign: "center" }}>
        <div className="card" style={{ padding: "3rem 2rem", borderTop: "4px solid #ef4444" }}>
          <div style={{ fontSize: "3rem", marginBottom: "0.75rem" }}>🔒</div>
          <h2>Access Restricted</h2>
          <p style={{ color: "#64748b", margin: "1rem 0 2rem", fontSize: "0.95rem", lineHeight: 1.6 }}>
            Only Committee Chairpersons can schedule new events. As an Event Coordinator, you can upload notices and record winners specifically for your assigned event.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <Link to="/manage/notice" className="primary-btn" style={{ textDecoration: "none" }}>
              📢 Post Event Notice
            </Link>
            <Link to="/winners" className="btn-small" style={{ textDecoration: "none", padding: "10px 18px" }}>
              🏆 Hall of Fame
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // When selected committee changes, fetch eligible active members for coordinator appointment
  useEffect(() => {
    if (!form.committeeId) {
      setEligibleCoordinators([]);
      setSelectedCoordinatorIds([]);
      return;
    }

    setLoadingEligible(true);
    api
      .get(`/committees/${form.committeeId}/eligible-coordinators`)
      .then((res) => {
        setEligibleCoordinators(res.data || []);
      })
      .catch((err) => {
        console.warn("Could not load eligible coordinators:", err.response?.data?.message || err.message);
        setEligibleCoordinators([]);
      })
      .finally(() => setLoadingEligible(false));
  }, [form.committeeId]);

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const handleAddCoordinator = (id) => {
    if (!id) return;
    if (!selectedCoordinatorIds.includes(id)) {
      setSelectedCoordinatorIds((prev) => [...prev, id]);
    }
    setSelectedMemberToAdd("");
  };

  const handleRemoveCoordinator = (id) => {
    setSelectedCoordinatorIds((prev) => prev.filter((item) => item !== id));
  };

  const handlePosterFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setPosterUploadError("Please select a valid image file (PNG, JPG, WebP).");
      return;
    }

    setUploadingPoster(true);
    setPosterUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await api.post("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setForm((prev) => ({ ...prev, posterUrl: res.data.url }));
    } catch (err) {
      console.warn("Upload endpoint fallback to FileReader:", err.message);
      const reader = new FileReader();
      reader.onload = () => {
        setForm((prev) => ({ ...prev, posterUrl: reader.result }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("");
    setSubmitting(true);
    try {
      await api.post("/events", {
        ...form,
        coordinatorIds: selectedCoordinatorIds,
      });
      setStatus("Event created and scheduled successfully!");
      setForm({
        committeeId: form.committeeId,
        title: "",
        description: "",
        posterUrl: "",
        date: "",
        venue: "",
        registrationLink: "",
      });
      setSelectedCoordinatorIds([]);
      setTimeout(() => navigate(`/committees/${form.committeeId}`), 1200);
    } catch (err) {
      setStatus(err.response?.data?.message || "Failed to post event");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Create & Schedule Committee Event</h1>
          <p className="subtitle">
            Organize workshops, hackathons, seminars, and club activities for college students.
          </p>
        </div>
      </div>

      {status && (
        <div
          className="hint"
          style={{
            background: status.includes("success") ? "#f0fdf4" : "#fee2e2",
            color: status.includes("success") ? "#166534" : "#dc2626",
            border: `1px solid ${status.includes("success") ? "#bbf7d0" : "#fca5a5"}`,
            padding: "10px 14px",
            borderRadius: "8px",
            marginBottom: "16px",
          }}
        >
          {status}
        </div>
      )}

      <form className="form-card" onSubmit={handleSubmit}>
        <label>Committee</label>
        <select value={form.committeeId} onChange={update("committeeId")} required>
          {committees.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name} ({c.category})
            </option>
          ))}
        </select>

        <label>Event Title</label>
        <input
          value={form.title}
          onChange={update("title")}
          placeholder="e.g. Hackfest 2026: 24h Hackathon"
          required
        />

        <label>Description</label>
        <textarea
          rows={4}
          value={form.description}
          onChange={update("description")}
          placeholder="Overview, rules, eligibility, prizes..."
          required
        />

        {/* Direct Coordinator Appointment Dropdown */}
        <div style={{ margin: "16px 0", padding: "16px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #cbd5e1" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
            <div>
              <strong style={{ fontSize: "0.95rem", color: "#0f172a", display: "flex", alignItems: "center", gap: "6px" }}>
                <span>⚡</span> Appoint Event Coordinators (Direct Dropdown)
              </strong>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                Select from active Core Members of this committee to lead and coordinate this event.
              </p>
            </div>
            {selectedCoordinatorIds.length > 0 && (
              <span style={{ fontSize: "0.82rem", background: "#dbeafe", color: "#1e40af", padding: "3px 10px", borderRadius: "12px", fontWeight: 700 }}>
                {selectedCoordinatorIds.length} Appointed
              </span>
            )}
          </div>

          {loadingEligible && <p style={{ fontSize: "0.85rem", color: "#64748b" }}>Loading eligible committee members...</p>}

          {!loadingEligible && eligibleCoordinators.length === 0 && (
            <p style={{ fontSize: "0.85rem", color: "#94a3b8", fontStyle: "italic", margin: "6px 0" }}>
              No Core Members available in this committee yet. Approve student membership requests to induct Core Members first.
            </p>
          )}

          {!loadingEligible && eligibleCoordinators.length > 0 && (
            <div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "10px" }}>
                <select
                  value={selectedMemberToAdd}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddCoordinator(val);
                  }}
                  style={{
                    flex: 1,
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1.5px solid #94a3b8",
                    fontSize: "0.9rem",
                    background: "#ffffff",
                    color: "#0f172a",
                    fontWeight: 500,
                  }}
                >
                  <option value="">-- Choose Core Member to Appoint as Event Coordinator --</option>
                  {eligibleCoordinators
                    .filter((m) => !selectedCoordinatorIds.includes(m._id))
                    .map((m) => (
                      <option key={m._id} value={m._id}>
                        ⭐ {m.name} ({m.email}) — Core Member {m.branch ? `· ${m.branch}` : ""}
                      </option>
                    ))}
                </select>
              </div>

              {/* Display Selected Coordinator Chips */}
              {selectedCoordinatorIds.length > 0 ? (
                <div style={{ marginTop: "14px" }}>
                  <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#334155", display: "block", marginBottom: "6px" }}>
                    Appointed Coordinators for this event:
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {selectedCoordinatorIds.map((id) => {
                      const member = eligibleCoordinators.find((m) => m._id === id);
                      if (!member) return null;
                      return (
                        <div
                          key={id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "8px",
                            background: "#ffffff",
                            border: "1.5px solid #2563eb",
                            borderRadius: "8px",
                            padding: "6px 12px",
                            boxShadow: "0 1px 4px rgba(37,99,235,0.12)",
                          }}
                        >
                          <span style={{ fontSize: "1rem" }}>⚡</span>
                          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                            <strong style={{ fontSize: "0.88rem", color: "#0f172a" }}>
                              {member.name}{" "}
                              <span
                                style={{
                                  fontSize: "0.72rem",
                                  padding: "1px 5px",
                                  borderRadius: "4px",
                                  fontWeight: 600,
                                  background: "#fef3c7",
                                  color: "#92400e",
                                }}
                              >
                                ⭐ Core Member
                              </span>
                            </strong>
                            <span style={{ fontSize: "0.78rem", color: "#64748b" }}>{member.email}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveCoordinator(id)}
                            title="Remove coordinator"
                            style={{
                              marginLeft: "6px",
                              background: "#fee2e2",
                              color: "#dc2626",
                              border: "none",
                              borderRadius: "50%",
                              width: "22px",
                              height: "22px",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "0.78rem",
                              fontWeight: "bold",
                              cursor: "pointer",
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "#64748b", fontStyle: "italic" }}>
                  💡 Select a member from the dropdown above to assign them as Event Coordinator.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Upload Event Poster Section */}
        <div style={{ margin: "16px 0", padding: "16px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #cbd5e1" }}>
          <label style={{ display: "block", fontSize: "0.95rem", fontWeight: 700, color: "#0f172a", marginBottom: "4px" }}>
            🖼️ Upload Event Poster (Optional)
          </label>
          <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "#64748b" }}>
            Upload an image poster for this event. Viewers will see a compact preview and can click to view the full image.
          </p>

          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginBottom: "10px" }}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "#2563eb",
                color: "#ffffff",
                padding: "8px 16px",
                borderRadius: "8px",
                cursor: uploadingPoster ? "wait" : "pointer",
                fontWeight: 600,
                fontSize: "0.88rem",
                boxShadow: "0 1px 3px rgba(37,99,235,0.3)",
              }}
            >
              <span>📁</span> {uploadingPoster ? "Uploading Poster..." : "Upload Poster from Device"}
              <input
                type="file"
                accept="image/*"
                onChange={handlePosterFileUpload}
                style={{ display: "none" }}
                disabled={uploadingPoster}
              />
            </label>

            {form.posterUrl && (
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, posterUrl: "" }))}
                style={{
                  background: "#fee2e2",
                  color: "#dc2626",
                  border: "1px solid #fca5a5",
                  padding: "7px 14px",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ✕ Remove Poster
              </button>
            )}
          </div>

          {posterUploadError && (
            <div style={{ color: "#dc2626", fontSize: "0.82rem", marginBottom: "8px" }}>{posterUploadError}</div>
          )}

          {/* Poster Preview */}
          {form.posterUrl && (
            <div style={{ marginTop: "10px", borderRadius: "8px", overflow: "hidden", border: "1px solid #cbd5e1", maxHeight: "180px", maxWidth: "340px", background: "#0f172a", position: "relative" }}>
              <img
                src={form.posterUrl.startsWith("/") ? `https://committeehub-backend.onrender.com${form.posterUrl}` : form.posterUrl}
                alt="Poster preview"
                style={{ width: "100%", maxHeight: "180px", objectFit: "cover", display: "block" }}
              />
              <div style={{ position: "absolute", bottom: "6px", right: "6px", background: "rgba(0,0,0,0.75)", color: "#fff", fontSize: "0.72rem", padding: "2px 8px", borderRadius: "10px", fontWeight: 600 }}>
                ✓ Poster Attached
              </div>
            </div>
          )}

          <div style={{ marginTop: "10px" }}>
            <span style={{ fontSize: "0.78rem", color: "#64748b", display: "block", marginBottom: "4px" }}>Or paste an image URL directly:</span>
            <input
              value={form.posterUrl}
              onChange={update("posterUrl")}
              placeholder="https://images.unsplash.com/... or /uploads/..."
              style={{ fontSize: "0.85rem" }}
            />
          </div>
        </div>

        <div className="form-row">
          <div>
            <label>Date & Time</label>
            <input type="datetime-local" value={form.date} onChange={update("date")} required />
          </div>
          <div>
            <label>Venue / Location</label>
            <input
              value={form.venue}
              onChange={update("venue")}
              placeholder="e.g. CS Block Auditorium"
            />
          </div>
        </div>

        <label>Registration Link (optional)</label>
        <input
          value={form.registrationLink}
          onChange={update("registrationLink")}
          placeholder="https://forms.gle/... or website link"
        />

        <button type="submit" className="primary-btn" disabled={submitting}>
          {submitting ? "Scheduling Event..." : "Schedule Event →"}
        </button>
      </form>
    </div>
  );
}
