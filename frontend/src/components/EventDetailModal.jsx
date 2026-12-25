import { useEffect, useState } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

export default function EventDetailModal({ eventId, onClose, onUpdated }) {
  const { user } = useAuth();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [statusMsg, setStatusMsg] = useState("");

  // Poster Lightbox & Upload states
  const [showPosterLightbox, setShowPosterLightbox] = useState(false);
  const [uploadingEditPoster, setUploadingEditPoster] = useState(false);
  const [deletingEvent, setDeletingEvent] = useState(false);

  // Multi-coordinator management states
  const [eventCoordinators, setEventCoordinators] = useState([]);
  const [eligibleMembers, setEligibleMembers] = useState([]);
  const [selectedNewCoordId, setSelectedNewCoordId] = useState("");
  const [appointingCoord, setAppointingCoord] = useState(false);
  const [showCoordAdd, setShowCoordAdd] = useState(false);
  const [coordMsg, setCoordMsg] = useState("");

  // Winner recording states (Organizer Tools)
  const [eventWinners, setEventWinners] = useState([]);
  const [showWinnerForm, setShowWinnerForm] = useState(false);
  const [showOrganizerTools, setShowOrganizerTools] = useState(false);
  const [winnerForm, setWinnerForm] = useState({
    studentName: "",
    achievement: "",
    year: new Date().getFullYear(),
    photoUrl: "",
  });
  const [savingWinner, setSavingWinner] = useState(false);
  const [winnerStatusMsg, setWinnerStatusMsg] = useState("");

  const loadEventWinners = async () => {
    try {
      const wRes = await api.get("/winners", { params: { event: eventId } });
      setEventWinners(wRes.data || []);
    } catch (err) {
      console.error("Failed to load event winners", err);
    }
  };

  const loadCoordinators = async () => {
    try {
      const cRes = await api.get(`/events/${eventId}/coordinators`);
      setEventCoordinators(cRes.data || []);
    } catch (err) {
      console.error("Failed to load event coordinators", err);
    }
  };

  const fetchEventDetails = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/events/${eventId}`);
      setEvent(res.data);

      // Pre-fill edit form
      const dateStr = res.data.date ? new Date(res.data.date).toISOString().slice(0, 16) : "";
      setEditForm({
        title: res.data.title || "",
        description: res.data.description || "",
        posterUrl: res.data.posterUrl || "",
        date: dateStr,
        venue: res.data.venue || "",
        registrationLink: res.data.registrationLink || "",
      });

      const evYear = res.data.date ? new Date(res.data.date).getFullYear() : new Date().getFullYear();
      setWinnerForm((wf) => ({
        ...wf,
        achievement: `1st Prize - ${res.data.title}`,
        year: evYear,
      }));

      loadEventWinners();
      loadCoordinators();

      // If chairperson/admin, load eligible members for coordinator appointment
      const commId = res.data.committee?._id;
      if (commId) {
        api.get(`/committees/${commId}/eligible-coordinators`).then((cRes) => {
          setEligibleMembers(cRes.data || []);
        }).catch(() => { });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (eventId) fetchEventDetails();
  }, [eventId]);

  if (!eventId) return null;

  const isAdmin = user && (user.role === "admin" || user.role === "faculty_advisor");

  // Chairperson check: strictly chairperson of this committee
  const isChairperson =
    user &&
    (user.role === "chairperson" || user.role === "committee_head") &&
    (String(event?.committee?.chairperson?._id || event?.committee?.chairperson) === String(user._id) ||
      String(user.assignedCommittee?._id || user.assignedCommittee || user.headOf) ===
      String(event?.committee?._id));

  // Coordinator check: assigned coordinator of this event
  const isAssignedCoordinator =
    user &&
    (String(event?.assignedCoordinator?._id || event?.assignedCoordinator) === String(user._id) ||
      (event?.assignedCoordinators || []).some((c) => String(c?._id || c) === String(user._id)) ||
      (eventCoordinators || []).some((c) => String(c.user?._id || c.user) === String(user._id)));

  const canManageCoordinators = isChairperson;
  const canRecordWinner = !isAdmin && (isChairperson || isAssignedCoordinator);
  const canDeleteEvent = isChairperson || isAdmin;

  // Delete Event Handler
  const handleDeleteEvent = async () => {
    const confirmed = window.confirm(
      `⚠️ PERMANENT EVENT DELETION\n\nAre you sure you want to permanently delete "${event.title}"?\n\n• This will delete the event update from everywhere (Campus Feed, Committee page, My Events).\n• Associated coordinator assignments and registrations will be cleared.\n\nThis cannot be undone. Continue?`
    );
    if (!confirmed) return;

    setDeletingEvent(true);
    try {
      await api.delete(`/events/${event._id}`);
      alert("Event deleted successfully from everywhere.");
      if (onUpdated) onUpdated();
      onClose();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete event");
    } finally {
      setDeletingEvent(false);
    }
  };

  // Upload poster inside Edit Mode
  const handleEditPosterUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingEditPoster(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setEditForm((prev) => ({ ...prev, posterUrl: res.data.url }));
    } catch (err) {
      const reader = new FileReader();
      reader.onload = () => {
        setEditForm((prev) => ({ ...prev, posterUrl: reader.result }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingEditPoster(false);
    }
  };

  const handleAddEventWinner = async (e) => {
    e.preventDefault();
    setSavingWinner(true);
    setWinnerStatusMsg("");
    try {
      await api.post("/winners", {
        committeeId: event.committee?._id || event.committee,
        eventId: event._id,
        studentName: winnerForm.studentName,
        achievement: winnerForm.achievement,
        year: Number(winnerForm.year),
        photoUrl: winnerForm.photoUrl,
      });
      setWinnerStatusMsg("Winner published to Hall of Fame successfully! 🏆");
      setWinnerForm((wf) => ({
        ...wf,
        studentName: "",
        achievement: `Runner Up - ${event.title}`,
        photoUrl: "",
      }));
      await loadEventWinners();
      if (onUpdated) onUpdated();
      setTimeout(() => setWinnerStatusMsg(""), 3500);
    } catch (err) {
      setWinnerStatusMsg(err.response?.data?.message || "Failed to record winner");
    } finally {
      setSavingWinner(false);
    }
  };

  const handleDeleteEventWinner = async (winnerId) => {
    if (!window.confirm("Remove this winner from Hall of Fame?")) return;
    try {
      await api.delete(`/winners/${winnerId}`);
      await loadEventWinners();
      if (onUpdated) onUpdated();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete winner");
    }
  };

  const handleAppointCoordinator = async (e) => {
    e.preventDefault();
    if (!selectedNewCoordId) return;
    setAppointingCoord(true);
    setCoordMsg("");
    try {
      await api.post(`/events/${eventId}/coordinators`, { userId: selectedNewCoordId });
      setCoordMsg("Coordinator appointed successfully! ⚡");
      setSelectedNewCoordId("");
      setShowCoordAdd(false);
      await loadCoordinators();
      await fetchEventDetails();
      if (onUpdated) onUpdated();
      setTimeout(() => setCoordMsg(""), 3000);
    } catch (err) {
      setCoordMsg(err.response?.data?.message || "Failed to appoint coordinator");
    } finally {
      setAppointingCoord(false);
    }
  };

  const handleRemoveCoordinator = async (coordUserId) => {
    if (!window.confirm("Revoke this member's Event Coordinator appointment?")) return;
    try {
      await api.delete(`/events/${eventId}/coordinators/${coordUserId}`);
      setCoordMsg("Coordinator removed.");
      await loadCoordinators();
      await fetchEventDetails();
      if (onUpdated) onUpdated();
      setTimeout(() => setCoordMsg(""), 3000);
    } catch (err) {
      setCoordMsg(err.response?.data?.message || "Failed to remove coordinator");
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.put(`/events/${eventId}`, editForm);
      setEvent(res.data);
      setIsEditing(false);
      setStatusMsg("Event updated successfully!");
      if (onUpdated) onUpdated();
    } catch (err) {
      setStatusMsg(err.response?.data?.message || "Failed to update event");
    }
  };

  // Compile active coordinators
  const displayCoordinators =
    eventCoordinators.length > 0
      ? eventCoordinators.map((c) => ({
        id: c.user?._id || c.user,
        name: c.user?.name || "Coordinator",
        email: c.user?.email || "",
        branch: c.user?.branch || "",
        year: c.user?.year || "",
        designation: "Event Coordinator",
      }))
      : event?.assignedCoordinators?.length > 0
        ? event.assignedCoordinators.map((c) => ({
          id: c._id || c,
          name: c.name || "Coordinator",
          email: c.email || "",
          branch: c.branch || "",
          year: c.year || "",
          designation: "Event Coordinator",
        }))
        : event?.assignedCoordinator
          ? [{
            id: event.assignedCoordinator._id || event.assignedCoordinator,
            name: event.assignedCoordinator.name || "Lead Coordinator",
            email: event.assignedCoordinator.email || "",
            branch: event.assignedCoordinator.branch || "",
            year: event.assignedCoordinator.year || "",
            designation: "Event Coordinator",
          }]
          : [];

  const availableToAppoint = eligibleMembers.filter(
    (m) => !displayCoordinators.some((c) => String(c.id) === String(m._id || m.user?._id || m.user))
  );

  const posterSrc = event?.posterUrl
    ? event.posterUrl.startsWith("/")
      ? `https://committeehub-backend.onrender.com${event.posterUrl}`
      : event.posterUrl
    : "";

  return (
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
        zIndex: 9999,
        padding: "20px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "680px",
          maxHeight: "90vh",
          overflowY: "auto",
          padding: "24px",
          boxShadow: "0 20px 35px -5px rgba(0, 0, 0, 0.25)",
          position: "relative",
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "none",
            border: "none",
            fontSize: "1.4rem",
            cursor: "pointer",
            color: "#6b7280",
            lineHeight: 1,
          }}
          title="Close"
        >
          ✕
        </button>

        {loading && <p>Loading event details...</p>}

        {!loading && event && (
          <div>
            {statusMsg && <div className="hint" style={{ marginBottom: "1rem" }}>{statusMsg}</div>}

            {/* Header: Title & Management Action Buttons */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px", paddingRight: "36px", flexWrap: "wrap", gap: "10px" }}>
              <div>
                <span className="tag category-tag" style={{ background: "#e0e7ff", color: "#3730a3", fontWeight: 700 }}>
                  🏛️ {event.committee?.name || "Committee"}
                </span>
                <h2 style={{ margin: "6px 0 0", fontSize: "1.5rem", color: "#0f172a" }}>{event.title}</h2>
              </div>

              {/* Action Buttons: Edit & Delete */}
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {isChairperson && (
                  <button
                    type="button"
                    className="btn-small"
                    style={{ background: isEditing ? "#64748b" : "#4f46e5", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontWeight: 600 }}
                    onClick={() => setIsEditing(!isEditing)}
                  >
                    {isEditing ? "Cancel Edit" : "✏️ Edit Event"}
                  </button>
                )}

                {canDeleteEvent && (
                  <button
                    type="button"
                    className="btn-small"
                    disabled={deletingEvent}
                    onClick={handleDeleteEvent}
                    style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontWeight: 600 }}
                    title="Permanently delete this event from everywhere"
                  >
                    {deletingEvent ? "Deleting..." : "🗑️ Delete Event"}
                  </button>
                )}
              </div>
            </div>

            {/* Poster Preview (Click to view full lightbox) */}
            {posterSrc && !isEditing && (
              <div
                style={{
                  marginBottom: "16px",
                  borderRadius: "10px",
                  overflow: "hidden",
                  maxHeight: "220px",
                  position: "relative",
                  cursor: "pointer",
                  border: "1px solid #cbd5e1",
                  background: "#0f172a",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                onClick={() => setShowPosterLightbox(true)}
                title="Click to expand full event poster"
              >
                <img
                  src={posterSrc}
                  alt={event.title}
                  style={{ width: "100%", maxHeight: "220px", objectFit: "cover", display: "block" }}
                />
                <div
                  style={{
                    position: "absolute",
                    bottom: "10px",
                    right: "10px",
                    background: "rgba(15, 23, 42, 0.8)",
                    color: "#ffffff",
                    padding: "4px 12px",
                    borderRadius: "20px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    backdropFilter: "blur(4px)",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
                  }}
                >
                  <span>🔍</span> Click to view full poster
                </div>
              </div>
            )}

            {/* VIEW MODE: Strictly what was written when creating the event */}
            {!isEditing ? (
              <div>
                {/* 1. Date, Time & Venue */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", padding: "12px 16px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0", marginBottom: "16px" }}>
                  <div>
                    <span style={{ fontSize: "0.78rem", color: "#64748b", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.03em" }}>
                      Date & Time
                    </span>
                    <p style={{ margin: "4px 0 0", fontWeight: 600, color: "#1e293b", fontSize: "0.92rem" }}>
                      📅 {new Date(event.date).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                      <br />
                      ⏰ {new Date(event.date).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <div>
                    <span style={{ fontSize: "0.78rem", color: "#64748b", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.03em" }}>
                      Venue / Location
                    </span>
                    <p style={{ margin: "4px 0 0", fontWeight: 600, color: "#1e293b", fontSize: "0.92rem" }}>
                      📍 {event.venue || "Campus Auditorium / TBA"}
                    </p>
                  </div>
                </div>

                {/* 2. Appointed Event Coordinators (Clean chip list) */}
                {(displayCoordinators.length > 0 || canManageCoordinators) && (
                  <div style={{ padding: "12px 14px", border: "1px solid #fed7aa", borderRadius: "10px", marginBottom: "16px", background: "#fffbf5" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: displayCoordinators.length > 0 ? "8px" : 0 }}>
                      <span style={{ fontSize: "0.82rem", color: "#c2410c", textTransform: "uppercase", fontWeight: 700, display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>⚡</span> Event Coordinators ({displayCoordinators.length})
                      </span>
                      {canManageCoordinators && (
                        <button
                          type="button"
                          className="btn-small"
                          onClick={() => setShowCoordAdd(!showCoordAdd)}
                          style={{ fontSize: "0.78rem", padding: "4px 10px", background: showCoordAdd ? "#64748b" : "#ea580c", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: 600 }}
                        >
                          {showCoordAdd ? "✕ Cancel" : "+ Add Coordinator"}
                        </button>
                      )}
                    </div>

                    {coordMsg && (
                      <div style={{ padding: "6px 10px", margin: "6px 0", borderRadius: "6px", fontSize: "0.82rem", background: coordMsg.includes("Fail") || coordMsg.includes("Error") ? "#fee2e2" : "#ecfdf5", color: coordMsg.includes("Fail") || coordMsg.includes("Error") ? "#991b1b" : "#065f46" }}>
                        {coordMsg}
                      </div>
                    )}

                    {/* Add Coordinator Dropdown for Chairperson */}
                    {canManageCoordinators && showCoordAdd && (
                      <form onSubmit={handleAppointCoordinator} style={{ padding: "12px", background: "#fff", border: "1px solid #fed7aa", borderRadius: "8px", margin: "8px 0" }}>
                        <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#9a3412", marginBottom: "6px" }}>
                          Select Active Core Member to Appoint as Coordinator:
                        </label>
                        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                          <select
                            value={selectedNewCoordId}
                            onChange={(e) => setSelectedNewCoordId(e.target.value)}
                            style={{ flex: 1, padding: "8px 12px", borderRadius: "6px", border: "1px solid #d1d5db", fontSize: "0.85rem", background: "#fff" }}
                            required
                          >
                            <option value="">-- Choose Core Member to Appoint --</option>
                            {availableToAppoint
                              .filter((m) => m.isCoreMember || m.role === "core_member")
                              .map((m) => {
                                const id = m._id || m.user?._id;
                                const name = m.name || m.user?.name || "Member";
                                const email = m.email || m.user?.email || "";
                                return (
                                  <option key={id} value={id}>
                                    ⭐ {name} ({email}) — Core Member
                                  </option>
                                );
                              })}
                          </select>
                          <button
                            type="submit"
                            disabled={appointingCoord || !selectedNewCoordId}
                            style={{ padding: "8px 14px", background: "#ea580c", color: "#fff", border: "none", borderRadius: "6px", fontSize: "0.85rem", cursor: "pointer", fontWeight: 700 }}
                          >
                            {appointingCoord ? "Adding..." : "Appoint"}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Display Appointed Coordinators List */}
                    {displayCoordinators.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {displayCoordinators.map((c) => (
                          <div
                            key={c.id}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "8px",
                              background: "#ffffff",
                              border: "1px solid #fed7aa",
                              borderRadius: "8px",
                              padding: "6px 12px",
                            }}
                          >
                            <span style={{ fontSize: "0.95rem" }}>⚡</span>
                            <div style={{ lineHeight: 1.2 }}>
                              <strong style={{ fontSize: "0.85rem", color: "#0f172a" }}>{c.name}</strong>
                              <span style={{ fontSize: "0.76rem", color: "#64748b", marginLeft: "6px" }}>({c.email})</span>
                            </div>
                            {canManageCoordinators && (
                              <button
                                type="button"
                                onClick={() => handleRemoveCoordinator(c.id)}
                                style={{
                                  marginLeft: "4px",
                                  background: "#fee2e2",
                                  color: "#dc2626",
                                  border: "none",
                                  borderRadius: "50%",
                                  width: "20px",
                                  height: "20px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "0.72rem",
                                  fontWeight: "bold",
                                  cursor: "pointer",
                                }}
                                title="Revoke coordinator appointment"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Event Description */}
                <div style={{ marginBottom: "18px" }}>
                  <h4 style={{ margin: "0 0 6px", fontSize: "0.95rem", color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                    Description & Overview
                  </h4>
                  <p style={{ margin: 0, whiteSpace: "pre-line", color: "#334155", lineHeight: 1.6, fontSize: "0.95rem" }}>
                    {event.description}
                  </p>
                </div>

                {/* 4. Official Notice (ONLY if one was specifically linked to this event) */}
                {event.notice && typeof event.notice === "object" && event.notice.title && (
                  <div style={{ padding: "12px 14px", background: "#eff6ff", borderRadius: "8px", borderLeft: "4px solid #3b82f6", marginBottom: "16px" }}>
                    <span style={{ fontSize: "0.78rem", color: "#1d4ed8", textTransform: "uppercase", fontWeight: 700 }}>
                      📢 Linked Circular
                    </span>
                    <h4 style={{ margin: "4px 0", color: "#1e3a8a", fontSize: "0.95rem" }}>{event.notice.title}</h4>
                    <p style={{ margin: "4px 0 6px", fontSize: "0.88rem", color: "#1e40af" }}>{event.notice.content}</p>
                    {event.notice.attachmentUrl && (
                      <a href={event.notice.attachmentUrl} target="_blank" rel="noreferrer" className="btn-small">
                        📄 View Document
                      </a>
                    )}
                  </div>
                )}

                {/* 5. Hall of Fame Winners (ONLY if winners have been officially announced) */}
                {eventWinners.length > 0 && (
                  <div style={{ marginBottom: "18px", padding: "14px", background: "#fefce8", border: "1px solid #fef08a", borderRadius: "10px" }}>
                    <h4 style={{ margin: "0 0 10px", color: "#854d0e", display: "flex", alignItems: "center", gap: "6px", fontSize: "0.95rem" }}>
                      🏆 Event Winners & Hall of Fame
                    </h4>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "10px" }}>
                      {eventWinners.map((w) => (
                        <div
                          key={w._id}
                          style={{
                            background: "#ffffff",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            border: "1px solid #fde047",
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                          }}
                        >
                          <div style={{ fontSize: "1.4rem" }}>🥇</div>
                          <div style={{ flex: 1 }}>
                            <strong style={{ fontSize: "0.9rem", color: "#1e293b", display: "block" }}>{w.studentName}</strong>
                            <span style={{ fontSize: "0.78rem", color: "#854d0e", fontWeight: 600 }}>{w.achievement}</span>
                          </div>
                          {!isAdmin && (canRecordWinner || String(w.createdBy?._id || w.createdBy) === String(user?._id)) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteEventWinner(w._id)}
                              style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "0.85rem", padding: "4px" }}
                              title="Delete winner"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 6. Registration & Student Actions */}
                <div style={{ display: "flex", gap: "10px", alignItems: "center", borderTop: "1px solid #e2e8f0", paddingTop: "14px", marginTop: "16px", flexWrap: "wrap" }}>
                  {event.registrationLink && (
                    <a
                      href={event.registrationLink}
                      target="_blank"
                      rel="noreferrer"
                      className="primary-btn"
                      style={{ textDecoration: "none" }}
                    >
                      Open Registration Form ↗
                    </a>
                  )}

                  <button className="btn-link" onClick={onClose} style={{ marginLeft: "auto" }}>
                    Close
                  </button>
                </div>

                {/* 7. Organizer Tools (Clean Accordion for Chairperson & Event Coordinator ONLY) */}
                {canRecordWinner && (
                  <div style={{ marginTop: "18px", borderTop: "1px dashed #cbd5e1", paddingTop: "14px" }}>
                    <button
                      type="button"
                      onClick={() => setShowOrganizerTools(!showOrganizerTools)}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#475569",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <span>🛠️</span> {showOrganizerTools ? "Hide Organizer Tools ▲" : "Organizer Tools (Record Event Winners) ▼"}
                    </button>

                    {showOrganizerTools && (
                      <div style={{ marginTop: "10px", padding: "14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#854d0e" }}>
                            🏆 Publish Event Winner to Hall of Fame
                          </span>
                          <button
                            type="button"
                            className="btn-small"
                            onClick={() => setShowWinnerForm(!showWinnerForm)}
                            style={{ background: showWinnerForm ? "#64748b" : "#ca8a04", color: "#fff", border: "none", borderRadius: "4px", padding: "4px 10px", fontSize: "0.78rem", cursor: "pointer" }}
                          >
                            {showWinnerForm ? "Cancel Form" : "+ Record Winner"}
                          </button>
                        </div>

                        {showWinnerForm && (
                          <form onSubmit={handleAddEventWinner} style={{ marginTop: "10px" }}>
                            {winnerStatusMsg && (
                              <div style={{ padding: "6px 10px", borderRadius: "6px", marginBottom: "8px", fontSize: "0.82rem", background: winnerStatusMsg.includes("Fail") ? "#fee2e2" : "#dcfce7", color: winnerStatusMsg.includes("Fail") ? "#dc2626" : "#166534" }}>
                                {winnerStatusMsg}
                              </div>
                            )}

                            <label style={{ fontSize: "0.8rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>Winner / Student / Team Name</label>
                            <input
                              required
                              value={winnerForm.studentName}
                              onChange={(e) => setWinnerForm({ ...winnerForm, studentName: e.target.value })}
                              placeholder="e.g. Rahul Sharma or Team CyberKnights"
                              style={{ width: "100%", padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: "6px", marginBottom: "8px" }}
                            />

                            <label style={{ fontSize: "0.8rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>Position / Achievement Title</label>
                            <input
                              required
                              value={winnerForm.achievement}
                              onChange={(e) => setWinnerForm({ ...winnerForm, achievement: e.target.value })}
                              placeholder={`e.g. 1st Prize - ${event.title}`}
                              style={{ width: "100%", padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: "6px", marginBottom: "8px" }}
                            />

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "10px" }}>
                              <div>
                                <label style={{ fontSize: "0.8rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>Year</label>
                                <input
                                  type="number"
                                  required
                                  value={winnerForm.year}
                                  onChange={(e) => setWinnerForm({ ...winnerForm, year: Number(e.target.value) })}
                                  min="2020"
                                  max="2035"
                                  style={{ width: "100%", padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: "6px" }}
                                />
                              </div>
                              <div>
                                <label style={{ fontSize: "0.8rem", fontWeight: 600, display: "block", marginBottom: "4px" }}>Photo URL (optional)</label>
                                <input
                                  value={winnerForm.photoUrl}
                                  onChange={(e) => setWinnerForm({ ...winnerForm, photoUrl: e.target.value })}
                                  placeholder="https://..."
                                  style={{ width: "100%", padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: "6px" }}
                                />
                              </div>
                            </div>

                            <button type="submit" className="primary-btn" disabled={savingWinner} style={{ background: "#ca8a04", border: "none", fontSize: "0.85rem", padding: "6px 14px" }}>
                              {savingWinner ? "Publishing..." : "Publish to Hall of Fame 🏆"}
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* EDIT MODE: Chairperson Edits Event Schedule & Details */
              <form onSubmit={handleEditSubmit} className="form-card" style={{ padding: 0, border: "none" }}>
                <p style={{ fontSize: "0.85rem", color: "#4f46e5", fontWeight: 600, margin: "0 0 12px" }}>
                  🔒 Chairperson Privileges: Edit title, schedule, venue, poster, or description.
                </p>

                <label>Event Title</label>
                <input
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                />

                <div className="form-row">
                  <div>
                    <label>Date & Time</label>
                    <input
                      type="datetime-local"
                      required
                      value={editForm.date}
                      onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    />
                  </div>
                  <div>
                    <label>Venue / Location</label>
                    <input
                      value={editForm.venue}
                      onChange={(e) => setEditForm({ ...editForm, venue: e.target.value })}
                    />
                  </div>
                </div>

                <label>Event Description</label>
                <textarea
                  rows={4}
                  required
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />

                {/* Poster Upload in Edit Mode */}
                <div style={{ margin: "12px 0", padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                  <label style={{ display: "block", fontSize: "0.88rem", fontWeight: 700, marginBottom: "4px" }}>
                    🖼️ Event Poster
                  </label>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px", flexWrap: "wrap" }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "#2563eb",
                        color: "#fff",
                        padding: "6px 12px",
                        borderRadius: "6px",
                        cursor: uploadingEditPoster ? "wait" : "pointer",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                      }}
                    >
                      📁 {uploadingEditPoster ? "Uploading..." : "Upload New Poster"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleEditPosterUpload}
                        style={{ display: "none" }}
                        disabled={uploadingEditPoster}
                      />
                    </label>
                    {editForm.posterUrl && (
                      <button
                        type="button"
                        onClick={() => setEditForm({ ...editForm, posterUrl: "" })}
                        style={{ background: "#fee2e2", color: "#dc2626", border: "none", padding: "6px 10px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600 }}
                      >
                        ✕ Remove
                      </button>
                    )}
                  </div>
                  <input
                    value={editForm.posterUrl}
                    onChange={(e) => setEditForm({ ...editForm, posterUrl: e.target.value })}
                    placeholder="Poster URL (https://... or /uploads/...)"
                    style={{ fontSize: "0.85rem" }}
                  />
                  {editForm.posterUrl && (
                    <div style={{ marginTop: "8px", maxHeight: "120px", maxWidth: "240px", borderRadius: "6px", overflow: "hidden", border: "1px solid #cbd5e1" }}>
                      <img
                        src={editForm.posterUrl.startsWith("/") ? `https://committeehub-backend.onrender.com${editForm.posterUrl}` : editForm.posterUrl}
                        alt="Poster preview"
                        style={{ width: "100%", maxHeight: "120px", objectFit: "cover" }}
                      />
                    </div>
                  )}
                </div>

                <label>Registration Link</label>
                <input
                  value={editForm.registrationLink}
                  onChange={(e) => setEditForm({ ...editForm, registrationLink: e.target.value })}
                  placeholder="https://forms.gle/..."
                />

                <div style={{ display: "flex", gap: "10px", marginTop: "1rem" }}>
                  <button type="submit" className="primary-btn">Save Changes</button>
                  <button type="button" className="btn-link" onClick={() => setIsEditing(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* FULL-SCREEN POSTER LIGHTBOX */}
      {showPosterLightbox && posterSrc && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.92)",
            backdropFilter: "blur(8px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100000,
            padding: "20px",
          }}
          onClick={() => setShowPosterLightbox(false)}
        >
          <button
            type="button"
            onClick={() => setShowPosterLightbox(false)}
            style={{
              position: "absolute",
              top: "20px",
              right: "24px",
              background: "#ffffff",
              color: "#0f172a",
              border: "none",
              borderRadius: "50%",
              width: "40px",
              height: "40px",
              fontSize: "1.3rem",
              fontWeight: "bold",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
              zIndex: 100001,
            }}
            title="Close Lightbox"
          >
            ✕
          </button>

          <img
            src={posterSrc}
            alt={event?.title || "Event Poster"}
            style={{
              maxWidth: "92vw",
              maxHeight: "88vh",
              objectFit: "contain",
              borderRadius: "8px",
              boxShadow: "0 20px 40px rgba(0,0,0,0.8)",
            }}
            onClick={(e) => e.stopPropagation()}
          />

          <span style={{ color: "#94a3b8", marginTop: "12px", fontSize: "0.85rem" }}>
            Click anywhere outside or press ✕ to close
          </span>
        </div>
      )}
    </div>
  );
}
