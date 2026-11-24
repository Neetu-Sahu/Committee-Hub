import { useEffect, useState } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import WinnerCard from "../components/WinnerCard";

export default function Winners() {
  const { user } = useAuth();
  const [winners, setWinners] = useState([]);
  const [year, setYear] = useState("");
  const [loading, setLoading] = useState(true);

  // Add winner modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [committees, setCommittees] = useState([]);
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({
    committeeId: "",
    eventId: "",
    studentName: "",
    achievement: "",
    year: new Date().getFullYear(),
    photoUrl: "",
  });
  const [modalStatus, setModalStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const isAdmin = user && (user.role === "admin" || user.role === "faculty_advisor");
  const isChairperson = user && (user.role === "chairperson" || user.role === "committee_head");
  const isCoordinator = user && user.role === "coordinator";
  // Committee Chairperson OR Event Coordinator can record competition winners for their club. Admin and students only view.
  const canAddWinner = isChairperson || isCoordinator;

  const loadWinners = () => {
    setLoading(true);
    api
      .get("/winners", { params: { year: year || undefined } })
      .then((res) => setWinners(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadWinners();
  }, [year]);

  useEffect(() => {
    if (canAddWinner) {
      api.get("/committees").then((res) => {
        let list = res.data;
        if (!isAdmin && (isChairperson || isCoordinator)) {
          const myCommId = String(user.assignedCommittee?._id || user.assignedCommittee || user.headOf || "");
          list = res.data.filter(
            (c) =>
              String(c._id) === myCommId ||
              String(c.chairperson?._id || c.chairperson) === String(user._id) ||
              String(c.head?._id || c.head) === String(user._id) ||
              (c.coordinators || []).some((coord) => String(coord._id || coord) === String(user._id)) ||
              (user.committees || []).some((uComm) => String(uComm._id || uComm) === String(c._id))
          );
        }
        setCommittees(list);
        if (list.length > 0 && !form.committeeId) {
          setForm((f) => ({ ...f, committeeId: list[0]._id }));
        }
      });
    }
  }, [user, canAddWinner]);

  // Load events for the selected committee so coordinator can select their event
  useEffect(() => {
    if (form.committeeId) {
      api
        .get("/events", { params: { committee: form.committeeId } })
        .then((res) => setEvents(res.data || []))
        .catch(() => setEvents([]));
    }
  }, [form.committeeId]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setUploadError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setForm((prev) => ({ ...prev, photoUrl: res.data.url }));
    } catch (err) {
      setUploadError(err.response?.data?.message || "Failed to upload photo");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setModalStatus("");
    setSubmitting(true);
    try {
      await api.post("/winners", form);
      setModalStatus("Winner added to Hall of Fame successfully! 🏆");
      loadWinners();
      setTimeout(() => {
        setShowAddModal(false);
        setForm({
          committeeId: committees[0]?._id || "",
          studentName: "",
          achievement: "",
          year: new Date().getFullYear(),
          photoUrl: "",
        });
        setModalStatus("");
      }, 1200);
    } catch (err) {
      setModalStatus(err.response?.data?.message || "Failed to add winner");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteWinner = async (winnerId) => {
    if (!window.confirm("Are you sure you want to remove this winner entry?")) return;
    try {
      await api.delete(`/winners/${winnerId}`);
      loadWinners();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete winner");
    }
  };

  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>🏆 Hall of Fame</h1>
          <p className="subtitle">
            Celebrating outstanding student achievements, hackathon winners, and competition champions.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All Years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {canAddWinner && (
            <button
              className="primary-btn"
              onClick={() => setShowAddModal(true)}
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              + Record Winner / Achiever
            </button>
          )}
        </div>
      </div>

      {/* Add Winner Modal */}
      {showAddModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
            boxSizing: "border-box",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "600px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              padding: "26px 30px",
              boxSizing: "border-box",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: "18px",
                borderBottom: "1px solid #f1f5f9",
                paddingBottom: "14px",
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "1.25rem",
                    fontWeight: 700,
                    color: "#0f172a",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <span>🏆</span> Record New Achiever
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                  Publish competition winners and achievers to the SRMS CET Hall of Fame.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1rem",
                  color: "#64748b",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            {modalStatus && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "8px",
                  marginBottom: "16px",
                  fontSize: "0.85rem",
                  background: modalStatus.includes("Fail") || modalStatus.includes("Error") ? "#fee2e2" : "#ecfdf5",
                  color: modalStatus.includes("Fail") || modalStatus.includes("Error") ? "#991b1b" : "#065f46",
                  border: `1px solid ${modalStatus.includes("Fail") || modalStatus.includes("Error") ? "#fecaca" : "#a7f3d0"}`,
                  fontWeight: 600,
                }}
              >
                {modalStatus}
              </div>
            )}

            <form onSubmit={handleAddSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {/* Row 1: Committee / Club & Associated Event */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                    Committee / Organizing Club *
                  </label>
                  {committees.length === 1 ? (
                    <div
                      style={{
                        padding: "9px 12px",
                        background: "#f0fdf4",
                        borderRadius: "8px",
                        border: "1px solid #bbf7d0",
                        fontWeight: 600,
                        color: "#166534",
                        fontSize: "0.85rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span>🏛️ {committees[0].name}</span>
                      <span style={{ background: "#dcfce7", color: "#15803d", padding: "1px 6px", borderRadius: "8px", fontSize: "0.72rem", fontWeight: 700 }}>
                        Auto-Set
                      </span>
                    </div>
                  ) : (
                    <select
                      value={form.committeeId}
                      onChange={(e) => setForm({ ...form, committeeId: e.target.value })}
                      required
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "9px 12px",
                        borderRadius: "8px",
                        border: "1.5px solid #cbd5e1",
                        fontSize: "0.88rem",
                        color: "#0f172a",
                        background: "#ffffff",
                      }}
                    >
                      {committees.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name} ({c.category})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                    Associated Club Event (optional)
                  </label>
                  <select
                    value={form.eventId}
                    onChange={(e) => {
                      const evId = e.target.value;
                      const selectedEv = events.find((ev) => ev._id === evId);
                      setForm((prev) => ({
                        ...prev,
                        eventId: evId,
                        achievement: selectedEv && !prev.achievement ? `1st Prize - ${selectedEv.title}` : prev.achievement,
                        year: selectedEv ? new Date(selectedEv.date).getFullYear() : prev.year,
                      }));
                    }}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.88rem",
                      color: "#0f172a",
                      background: "#ffffff",
                    }}
                  >
                    <option value="">-- General / External Competition --</option>
                    {events.map((ev) => (
                      <option key={ev._id} value={ev._id}>
                        📅 {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Field 2: Student / Achiever Name */}
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Student / Achiever Name *
                </label>
                <input
                  required
                  value={form.studentName}
                  onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                  placeholder="e.g. Tom Charles or Team CyberKnights"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "0.9rem",
                    color: "#0f172a",
                    background: "#ffffff",
                    outline: "none",
                  }}
                />
              </div>

              {/* Field 3: Achievement / Award Title */}
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Achievement / Award Title *
                </label>
                <input
                  required
                  value={form.achievement}
                  onChange={(e) => setForm({ ...form, achievement: e.target.value })}
                  placeholder="e.g. 1st Prize - Smart India Hackathon (SIH) 2026"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "0.9rem",
                    color: "#0f172a",
                    background: "#ffffff",
                    outline: "none",
                  }}
                />
              </div>

              {/* Row 4: Award Year & Photo / Certificate */}
              <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                    Award Year *
                  </label>
                  <input
                    type="number"
                    required
                    value={form.year}
                    onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                    min="2020"
                    max="2035"
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "0.9rem",
                      color: "#0f172a",
                      background: "#ffffff",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                    Photo / Certificate URL or Upload (optional)
                  </label>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <input
                      value={form.photoUrl}
                      onChange={(e) => setForm({ ...form, photoUrl: e.target.value })}
                      placeholder="https://... or upload certificate"
                      style={{
                        flex: 1,
                        boxSizing: "border-box",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: "1.5px solid #cbd5e1",
                        fontSize: "0.88rem",
                        color: "#0f172a",
                        background: "#ffffff",
                        outline: "none",
                      }}
                    />
                    <label
                      style={{
                        padding: "9px 12px",
                        background: "#f1f5f9",
                        border: "1.5px solid #cbd5e1",
                        borderRadius: "8px",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                        color: "#334155",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span>📁</span> {uploadingPhoto ? "Uploading..." : "Upload"}
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        style={{ display: "none" }}
                        onChange={handlePhotoUpload}
                        disabled={uploadingPhoto}
                      />
                    </label>
                  </div>
                  {uploadError && <p style={{ fontSize: "0.78rem", color: "#dc2626", margin: "4px 0 0" }}>{uploadError}</p>}
                </div>
              </div>

              {/* Photo Preview if available */}
              {form.photoUrl && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 14px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                  }}
                >
                  <img
                    src={form.photoUrl}
                    alt="Certificate Preview"
                    style={{ width: "48px", height: "48px", objectFit: "cover", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    onError={(e) => { e.target.style.display = "none"; }}
                  />
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <span style={{ fontSize: "0.8rem", color: "#166534", fontWeight: 600, display: "block" }}>
                      ✓ Certificate / Photo Attached
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "#64748b", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", display: "block" }}>
                      {form.photoUrl}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, photoUrl: "" }))}
                    style={{ background: "#fee2e2", border: "none", color: "#dc2626", borderRadius: "6px", padding: "4px 8px", fontSize: "0.75rem", cursor: "pointer" }}
                  >
                    Remove
                  </button>
                </div>
              )}

              {/* Submit & Cancel Buttons */}
              <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "8px", paddingTop: "14px", borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: "11px 22px",
                    background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(37,99,235,0.25)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <span>🏆</span> {submitting ? "Publishing..." : "Add to Hall of Fame"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: "11px 18px",
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {loading && <p>Loading...</p>}
      {!loading && winners.length === 0 && <p className="empty-state">No winners recorded yet for this filter.</p>}

      <div className="grid">
        {winners.map((w) => {
          const commId = String(w.committee?._id || w.committee);
          const myCommId = String(
            user?.assignedCommittee?._id ||
            user?.assignedCommittee ||
            user?.headOf?._id ||
            user?.headOf ||
            ""
          );
          // STRICT SPECIFICATION:
          // Delete cross [✕] appears ONLY for the Chairperson of THIS SPECIFIC club.
          // Coordinators, general members, and students are strictly VIEW-ONLY (canDelete = false).
          const canDeleteThis = isChairperson && myCommId && commId === myCommId;

          return (
            <WinnerCard
              key={w._id}
              winner={w}
              canDelete={Boolean(canDeleteThis)}
              onDelete={handleDeleteWinner}
            />
          );
        })}
      </div>
    </div>
  );
}
