import { useEffect, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

export default function CreateNotice() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedCommitteeId = searchParams.get("committee") || searchParams.get("committeeId");
  const preselectedEventId = searchParams.get("event") || searchParams.get("eventId");

  const [committees, setCommittees] = useState([]);
  const [assignedEvents, setAssignedEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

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
  const isCoordinator = Boolean(
    user &&
      (user.role === "coordinator" ||
        user.activeRole === "coordinator" ||
        Boolean(user.isCoordinator) ||
        (user.coordinatorAssignments && user.coordinatorAssignments.length > 0) ||
        (user.activeCoordAssignments && user.activeCoordAssignments.length > 0))
  );
  const isOnlyCoordinator = isCoordinator && !isChairperson;

  const [form, setForm] = useState({
    committeeId: "",
    eventId: preselectedEventId || "",
    title: "",
    content: "",
    attachmentUrl: "",
    attachmentName: "",
    attachmentType: "",
    pinned: false,
  });
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (isOnlyCoordinator) {
      setLoadingEvents(true);
      api
        .get("/events", { params: { coordinated: true } })
        .then((res) => {
          const list = res.data || [];
          setAssignedEvents(list);
          const initialEvent =
            preselectedEventId && list.some((e) => String(e._id) === preselectedEventId)
              ? list.find((e) => String(e._id) === preselectedEventId)
              : list[0];

          if (initialEvent) {
            setForm((f) => ({
              ...f,
              eventId: String(initialEvent._id),
              committeeId: String(initialEvent.committee?._id || initialEvent.committee),
            }));
          }
        })
        .catch((err) => {
          console.error("Failed to load coordinator events", err);
        })
        .finally(() => setLoadingEvents(false));
    } else {
      // Chairperson: load committees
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
    }
  }, [user, preselectedCommitteeId, preselectedEventId, isOnlyCoordinator]);

  const update = (key) => (e) =>
    setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  // Handle file upload of official notice softcopy (PDF or Image)
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.endsWith(".pdf");
    const isImage = file.type.startsWith("image/");

    if (!isPdf && !isImage) {
      setUploadError("Please upload a valid PDF document or Image notice (PNG, JPG, WebP).");
      return;
    }

    setUploadingFile(true);
    setUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await api.post("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setForm((prev) => ({
        ...prev,
        attachmentUrl: res.data.url,
        attachmentName: file.name,
        attachmentType: isPdf ? "pdf" : "image",
      }));
    } catch (err) {
      console.warn("Upload endpoint fallback:", err.message);
      const reader = new FileReader();
      reader.onload = () => {
        setForm((prev) => ({
          ...prev,
          attachmentUrl: reader.result,
          attachmentName: file.name,
          attachmentType: isPdf ? "pdf" : "image",
        }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingFile(false);
    }
  };

  const handleRemoveFile = () => {
    setForm((prev) => ({
      ...prev,
      attachmentUrl: "",
      attachmentName: "",
      attachmentType: "",
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("");

    if (isOnlyCoordinator && !form.eventId) {
      setStatus("Please select your assigned event before publishing.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post("/notices", form);
      setStatus("Official notice circular published successfully! 📢");
      setForm({
        committeeId: form.committeeId,
        eventId: isOnlyCoordinator ? form.eventId : "",
        title: "",
        content: "",
        attachmentUrl: "",
        attachmentName: "",
        attachmentType: "",
        pinned: false,
      });
      setTimeout(() => navigate("/dashboard"), 1200);
    } catch (err) {
      setStatus(err.response?.data?.message || "Failed to publish notice");
    } finally {
      setSubmitting(false);
    }
  };

  const isPdf =
    form.attachmentType === "pdf" ||
    (form.attachmentUrl && form.attachmentUrl.toLowerCase().includes(".pdf")) ||
    (form.attachmentName && form.attachmentName.toLowerCase().endsWith(".pdf"));

  // If coordinator has no assigned events, display clean restricted banner
  if (isOnlyCoordinator && !loadingEvents && assignedEvents.length === 0) {
    return (
      <div className="page" style={{ maxWidth: "600px", margin: "3rem auto", textAlign: "center" }}>
        <div className="card" style={{ padding: "3rem 2rem", borderTop: "4px solid #f59e0b" }}>
          <div style={{ fontSize: "3rem", marginBottom: "0.75rem" }}>⚡</div>
          <h2>No Assigned Events Found</h2>
          <p style={{ color: "#64748b", margin: "1rem 0 2rem", fontSize: "0.95rem", lineHeight: 1.6 }}>
            As an Event Coordinator, you can upload circular notices and record winners specifically for events assigned to you by the Chairperson. You currently have no active event assignments.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <Link to="/dashboard" className="primary-btn" style={{ textDecoration: "none" }}>
              Back to Campus Feed
            </Link>
            <Link to="/winners" className="btn-small" style={{ textDecoration: "none", padding: "10px 18px" }}>
              🏆 Hall of Fame
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>
            {isOnlyCoordinator ? "📢 Publish Event Notice Circular" : "Publish Committee Notice"}
          </h1>
          <p className="subtitle">
            {isOnlyCoordinator
              ? "Publish official notices and circular updates specifically for your coordinated event."
              : "Upload official college circulars, notices, and guidelines for students and faculty."}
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
        {/* If Only Coordinator: Must select their assigned event */}
        {isOnlyCoordinator ? (
          <div style={{ marginBottom: "14px" }}>
            <label style={{ display: "block", fontSize: "0.95rem", fontWeight: 700, color: "#0f172a", marginBottom: "6px" }}>
              🎯 Your Coordinated Event *
            </label>
            <select
              required
              value={form.eventId}
              onChange={(e) => {
                const evId = e.target.value;
                const ev = assignedEvents.find((x) => String(x._id) === String(evId));
                setForm((prev) => ({
                  ...prev,
                  eventId: evId,
                  committeeId: ev ? String(ev.committee?._id || ev.committee) : prev.committeeId,
                }));
              }}
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1.5px solid #2563eb",
                background: "#f0f9ff",
                fontWeight: 600,
                fontSize: "0.95rem",
                color: "#1e3a8a",
              }}
            >
              {assignedEvents.map((ev) => (
                <option key={ev._id} value={ev._id}>
                  🎉 {ev.title} ({ev.committee?.name || "Committee"}) — {new Date(ev.date).toLocaleDateString()}
                </option>
              ))}
            </select>
            <span style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "4px", display: "block" }}>
              ⚡ As an Event Coordinator, notices published here are specifically linked to your assigned event.
            </span>
          </div>
        ) : (
          <div style={{ marginBottom: "14px" }}>
            <label>Select Committee / Club</label>
            <select value={form.committeeId} onChange={update("committeeId")} required>
              {committees.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} ({c.category})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 1. Notice Topic / Title */}
        <label>Notice Topic / Circular Title *</label>
        <input
          value={form.title}
          onChange={update("title")}
          placeholder={
            isOnlyCoordinator
              ? "e.g. Schedule & Problem Statements for HackEquinox 2026"
              : "e.g. Schedule for Mid-Term Project Evaluations & Submissions"
          }
          required
        />

        {/* 2. Softcopy Document Upload */}
        <div style={{ margin: "16px 0", padding: "18px", background: "#f8fafc", borderRadius: "12px", border: "1.5px solid #cbd5e1" }}>
          <label style={{ display: "block", fontSize: "0.95rem", fontWeight: 700, color: "#0f172a", marginBottom: "4px" }}>
            📁 Upload Official Notice Softcopy (PDF or Image)
          </label>
          <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "#64748b" }}>
            Upload the official circular document or scanned page. Students will see a preview on their feed and can click to read the full notice.
          </p>

          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginBottom: "10px" }}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "#2563eb",
                color: "#ffffff",
                padding: "9px 18px",
                borderRadius: "8px",
                cursor: uploadingFile ? "wait" : "pointer",
                fontWeight: 600,
                fontSize: "0.88rem",
                boxShadow: "0 2px 6px rgba(37,99,235,0.25)",
              }}
            >
              <span>📄</span> {uploadingFile ? "Uploading Softcopy..." : "Choose Notice Document from Device"}
              <input
                type="file"
                accept=".pdf, image/*, .png, .jpg, .jpeg, .webp"
                onChange={handleFileUpload}
                style={{ display: "none" }}
                disabled={uploadingFile}
              />
            </label>

            {form.attachmentUrl && (
              <button
                type="button"
                onClick={handleRemoveFile}
                style={{
                  background: "#fee2e2",
                  color: "#dc2626",
                  border: "1px solid #fca5a5",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ✕ Remove Document
              </button>
            )}
          </div>

          {uploadError && (
            <div style={{ color: "#dc2626", fontSize: "0.82rem", marginBottom: "8px" }}>{uploadError}</div>
          )}

          {/* Attached Softcopy Preview */}
          {form.attachmentUrl && (
            <div style={{ marginTop: "12px", padding: "12px", background: "#ffffff", borderRadius: "10px", border: "1.5px solid #93c5fd" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div style={{ fontSize: "2rem" }}>{isPdf ? "📑" : "🖼️"}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: "0.92rem", color: "#1e293b", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {form.attachmentName || "Official Circular Softcopy"}
                  </strong>
                  <span style={{ fontSize: "0.78rem", color: "#2563eb", fontWeight: 600 }}>
                    {isPdf ? "✓ PDF Document Attached" : "✓ Scanned Image Notice Attached"}
                  </span>
                </div>
              </div>

              {/* Image Thumbnail Preview (if image) */}
              {!isPdf && (
                <div style={{ marginTop: "10px", borderRadius: "8px", overflow: "hidden", maxHeight: "180px", maxWidth: "340px", border: "1px solid #e2e8f0" }}>
                  <img
                    src={form.attachmentUrl.startsWith("/") ? `http://localhost:5000${form.attachmentUrl}` : form.attachmentUrl}
                    alt="Notice preview"
                    style={{ width: "100%", maxHeight: "180px", objectFit: "cover" }}
                  />
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: "12px" }}>
            <span style={{ fontSize: "0.78rem", color: "#64748b", display: "block", marginBottom: "4px" }}>
              Or paste softcopy document URL directly:
            </span>
            <input
              value={form.attachmentUrl}
              onChange={update("attachmentUrl")}
              placeholder="https://... or /uploads/..."
              style={{ fontSize: "0.85rem" }}
            />
          </div>
        </div>

        {/* 3. Optional Summary Note */}
        <label>Brief Summary / Additional Note (optional)</label>
        <textarea
          rows={3}
          value={form.content}
          onChange={update("content")}
          placeholder="Brief note or summary of the circular (optional)..."
        />

        {/* 4. Pin Checkbox */}
        <div style={{ margin: "10px 0", display: "flex", alignItems: "center", gap: "10px" }}>
          <input
            type="checkbox"
            id="pinnedNotice"
            checked={form.pinned}
            onChange={update("pinned")}
            style={{ width: "auto", margin: 0, cursor: "pointer", transform: "scale(1.2)" }}
          />
          <label htmlFor="pinnedNotice" style={{ margin: 0, fontWeight: 600, fontSize: "0.9rem", color: "#334155", cursor: "pointer" }}>
            📌 Pin this notice to the top of the campus feed
          </label>
        </div>

        <button type="submit" className="primary-btn" disabled={submitting} style={{ marginTop: "10px" }}>
          {submitting ? "Publishing Circular..." : "📢 Publish Official Notice"}
        </button>
      </form>
    </div>
  );
}
