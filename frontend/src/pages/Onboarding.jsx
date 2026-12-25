import { useState, useEffect, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

const PREDEFINED_INTERESTS = [
  "coding", "ai", "web development", "robotics", "hackathon",
  "dance", "music", "drama", "singing", "cultural", "fest",
  "sports", "cricket", "football", "fitness", "athletics",
  "photography", "editing", "content writing", "public speaking",
  "debate", "quiz", "social work", "entrepreneurship", "design",
  "astronomy", "gaming", "aeromodelling"
];

const PREDEFINED_SKILLS = [
  "python", "javascript", "java", "c++", "graphic design", "video editing",
  "public speaking", "writing", "photography", "leadership", "event management",
  "react", "ui/ux", "sound engineering", "marketing", "problem solving",
];

const CATEGORY_MAP = {
  technical: ["technical", "tech", "coding", "programming", "software", "ai", "ml", "robotics", "hackathon", "web development", "cybersecurity", "python", "javascript", "java", "c++", "react"],
  cultural: ["cultural", "dance", "music", "drama", "theatre", "singing", "fest", "arts", "video editing", "sound engineering", "acting"],
  sports: ["sports", "athletics", "fitness", "cricket", "football", "basketball", "volleyball", "badminton", "chess", "gym"],
  literary: ["literary", "debate", "quiz", "writing", "content writing", "poetry", "public speaking", "journalism", "elocution"],
  social: ["social", "social work", "community", "volunteering", "welfare", "environment"],
  research: ["research", "innovation", "science", "astronomy", "physics"],
  placement: ["placement", "career", "interview", "aptitude", "marketing"],
};

export default function Onboarding() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  // Guard: Admin, Chairperson, Coordinators, and students who already completed onboarding must NEVER see this page
  useEffect(() => {
    if (user) {
      const isStudentRole = user.role === "student" || user.role === "fresher";
      if (!isStudentRole || user.onboardingComplete) {
        if (user.role === "admin" || user.role === "faculty_advisor") {
          navigate("/admin", { replace: true });
        } else {
          navigate("/dashboard", { replace: true });
        }
      }
    }
  }, [user, navigate]);

  const [interests, setInterests] = useState([]);
  const [skills, setSkills] = useState([]);
  const [customInterest, setCustomInterest] = useState("");
  const [customSkill, setCustomSkill] = useState("");
  const [inlineFeedback, setInlineFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [allCommittees, setAllCommittees] = useState([]);
  const [loadingCommittees, setLoadingCommittees] = useState(true);

  // Load all committees on mount
  useEffect(() => {
    setLoadingCommittees(true);
    api
      .get("/committees")
      .then((res) => {
        setAllCommittees(res.data || []);
      })
      .catch(() => {
        setAllCommittees([]);
      })
      .finally(() => setLoadingCommittees(false));
  }, []);

  // Toggle predefined interest
  const toggleInterest = (val) => {
    const norm = val.toLowerCase().trim();
    if (interests.some((i) => i.toLowerCase() === norm)) {
      setInterests(interests.filter((i) => i.toLowerCase() !== norm));
    } else {
      setInterests([...interests, norm]);
    }
    setInlineFeedback("");
  };

  // Toggle predefined skill
  const toggleSkill = (val) => {
    const norm = val.toLowerCase().trim();
    if (skills.some((s) => s.toLowerCase() === norm)) {
      setSkills(skills.filter((s) => s.toLowerCase() !== norm));
    } else {
      setSkills([...skills, norm]);
    }
    setInlineFeedback("");
  };

  // Add custom interest
  const handleAddCustomInterest = () => {
    const norm = customInterest.trim().toLowerCase();
    if (!norm) return;

    if (interests.some((i) => i.toLowerCase() === norm)) {
      setInlineFeedback(`"${customInterest.trim()}" is already in your interests.`);
      setTimeout(() => setInlineFeedback(""), 3000);
      return;
    }

    setInterests([...interests, norm]);
    setCustomInterest("");
    setInlineFeedback("");
  };

  // Add custom skill
  const handleAddCustomSkill = () => {
    const norm = customSkill.trim().toLowerCase();
    if (!norm) return;

    if (skills.some((s) => s.toLowerCase() === norm)) {
      setInlineFeedback(`"${customSkill.trim()}" is already in your skills.`);
      setTimeout(() => setInlineFeedback(""), 3000);
      return;
    }

    setSkills([...skills, norm]);
    setCustomSkill("");
    setInlineFeedback("");
  };

  // Remove interest
  const removeInterest = (itemToRemove) => {
    setInterests(interests.filter((i) => i.toLowerCase() !== itemToRemove.toLowerCase()));
  };

  // Remove skill
  const removeSkill = (itemToRemove) => {
    setSkills(skills.filter((s) => s.toLowerCase() !== itemToRemove.toLowerCase()));
  };

  // Helper: check if a term matches a committee
  const termMatchesCommittee = (term, committee) => {
    const t = term.toLowerCase().trim();
    const cat = (committee.category || "").toLowerCase();
    const name = (committee.name || "").toLowerCase();
    const desc = (committee.description || "").toLowerCase();
    const tags = (committee.tags || []).map((x) => x.toLowerCase());

    if (tags.some((tag) => tag.includes(t) || t.includes(tag))) return true;
    if (name.includes(t) || desc.includes(t)) return true;
    if (CATEGORY_MAP[cat] && CATEGORY_MAP[cat].some((syn) => syn.includes(t) || t.includes(syn))) return true;
    return false;
  };

  // Live Matching Analysis
  const { recommendedCommittees, otherCommittees, unmatchedInterests } = useMemo(() => {
    const selectedTerms = [...interests, ...skills];

    if (selectedTerms.length === 0) {
      return {
        recommendedCommittees: [],
        otherCommittees: allCommittees,
        unmatchedInterests: [],
      };
    }

    const rec = [];
    const oth = [];

    allCommittees.forEach((comm) => {
      const isMatch = selectedTerms.some((term) => termMatchesCommittee(term, comm));
      if (isMatch) {
        rec.push(comm);
      } else {
        oth.push(comm);
      }
    });

    // Check which user interests do NOT match any existing committee
    const unmatched = interests.filter((interest) => {
      return !allCommittees.some((comm) => termMatchesCommittee(interest, comm));
    });

    return {
      recommendedCommittees: rec,
      otherCommittees: oth,
      unmatchedInterests: unmatched,
    };
  }, [interests, skills, allCommittees]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (interests.length === 0) {
      setError("Please select or add at least one interest to personalize your campus profile.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await api.put("/users/onboarding", { interests, skills });
      await refreshUser();
      navigate("/committees");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save your preferences");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="onboarding-page" style={{ padding: "2rem 1rem", minHeight: "100vh", background: "#f8fafc" }}>
      <div className="onboarding-card" style={{ maxWidth: "860px", margin: "0 auto", background: "#ffffff", padding: "2rem 2.5rem", borderRadius: "16px", boxShadow: "0 4px 20px rgba(0,0,0,0.06)", border: "1px solid #e2e8f0" }}>
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <span style={{ fontSize: "2.8rem" }}>🎯</span>
          <h1 style={{ margin: "10px 0 6px", fontSize: "1.85rem", color: "#0f172a", fontWeight: 800 }}>
            Welcome to CampusHub, {user?.name ? user.name.split(" ")[0] : "Student"}!
          </h1>
          <p style={{ margin: 0, fontSize: "0.95rem", color: "#64748b", maxWidth: "600px", marginInline: "auto", lineHeight: 1.5 }}>
            Pick your <strong>passions, interests, and technical strengths</strong>. We will match you directly to active student societies and recommend relevant committees!
          </p>
        </div>

        {error && <div className="error-box" style={{ marginBottom: "1.25rem", padding: "10px 14px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: "8px" }}>{error}</div>}
        {inlineFeedback && (
          <div style={{ padding: "8px 12px", background: "#fef3c7", color: "#92400e", borderRadius: "6px", marginBottom: "1rem", fontSize: "0.88rem" }}>
            ⚠️ {inlineFeedback}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Section 1: Interests Chips */}
          <div style={{ marginBottom: "2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "8px" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#1e293b", fontWeight: 700 }}>
                1. Your Interests & Passions ({interests.length} selected)
              </h3>
              <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Click chips to select/unselect</span>
            </div>

            {/* Predefined Interest Chips */}
            <div className="chip-grid" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
              {PREDEFINED_INTERESTS.map((opt) => {
                const isSelected = interests.some((i) => i.toLowerCase() === opt.toLowerCase());
                return (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => toggleInterest(opt)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "20px",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: isSelected ? "1.5px solid #4f46e5" : "1.5px solid #cbd5e1",
                      background: isSelected ? "#4f46e5" : "#ffffff",
                      color: isSelected ? "#ffffff" : "#334155",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {isSelected ? `✓ ${opt}` : `+ ${opt}`}
                  </button>
                );
              })}
            </div>

            {/* Custom Interest Input */}
            <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
              <input
                placeholder="Type a custom interest not listed above (e.g. drone, astronomy, filmmaking, gaming)..."
                value={customInterest}
                onChange={(e) => setCustomInterest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomInterest();
                  }
                }}
                style={{ flex: 1, padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              />
              <button
                type="button"
                onClick={handleAddCustomInterest}
                style={{ background: "#4f46e5", color: "#fff", padding: "9px 16px", borderRadius: "8px", cursor: "pointer", border: "none", fontWeight: 600, fontSize: "0.85rem" }}
              >
                + Add Custom
              </button>
            </div>

            {/* Selected Interests Display */}
            {interests.length > 0 && (
              <div style={{ padding: "10px 14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", display: "block", marginBottom: "6px" }}>
                  Selected Passions:
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {interests.map((item) => (
                    <span
                      key={item}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "#4f46e5",
                        color: "#ffffff",
                        padding: "3px 10px",
                        borderRadius: "14px",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                      }}
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() => removeInterest(item)}
                        style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", fontSize: "0.9rem", padding: "0 2px", lineHeight: 1 }}
                        title="Remove"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Skills Chips */}
          <div style={{ marginBottom: "2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "8px" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#1e293b", fontWeight: 700 }}>
                2. Your Technical & Creative Skills ({skills.length} selected)
              </h3>
              <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Optional</span>
            </div>

            {/* Predefined Skill Chips */}
            <div className="chip-grid" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
              {PREDEFINED_SKILLS.map((opt) => {
                const isSelected = skills.some((s) => s.toLowerCase() === opt.toLowerCase());
                return (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => toggleSkill(opt)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "20px",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: isSelected ? "1.5px solid #059669" : "1.5px solid #cbd5e1",
                      background: isSelected ? "#059669" : "#ffffff",
                      color: isSelected ? "#ffffff" : "#334155",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {isSelected ? `✓ ${opt}` : `+ ${opt}`}
                  </button>
                );
              })}
            </div>

            {/* Custom Skill Input */}
            <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
              <input
                placeholder="Type a custom skill (e.g. flutter, 3d modeling, anchoring, rust)..."
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomSkill();
                  }
                }}
                style={{ flex: 1, padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              />
              <button
                type="button"
                onClick={handleAddCustomSkill}
                style={{ background: "#059669", color: "#fff", padding: "9px 16px", borderRadius: "8px", cursor: "pointer", border: "none", fontWeight: 600, fontSize: "0.85rem" }}
              >
                + Add Custom
              </button>
            </div>

            {/* Selected Skills Display */}
            {skills.length > 0 && (
              <div style={{ padding: "10px 14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", display: "block", marginBottom: "6px" }}>
                  Selected Skills:
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {skills.map((item) => (
                    <span
                      key={item}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "#059669",
                        color: "#ffffff",
                        padding: "3px 10px",
                        borderRadius: "14px",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                      }}
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() => removeSkill(item)}
                        style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", fontSize: "0.9rem", padding: "0 2px", lineHeight: 1 }}
                        title="Remove"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Automatic Admin Recommendation Banner (if no committee exists for selected passions) */}
          {unmatchedInterests.length > 0 && (
            <div
              style={{
                background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)",
                border: "1.5px solid #f59e0b",
                borderRadius: "12px",
                padding: "16px 20px",
                marginBottom: "2rem",
                boxShadow: "0 2px 8px rgba(245, 158, 11, 0.1)",
              }}
            >
              <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                <span style={{ fontSize: "1.8rem" }}>📢</span>
                <div>
                  <h4 style={{ margin: "0 0 4px", color: "#92400e", fontSize: "1rem", fontWeight: 700 }}>
                    Direct Recommendation to College Administration!
                  </h4>
                  <p style={{ margin: 0, color: "#78350f", fontSize: "0.88rem", lineHeight: 1.5 }}>
                    No recognized student committee currently exists on campus covering:{" "}
                    <strong>{unmatchedInterests.join(", ")}</strong>.
                    When you click complete below, an official proposal will be{" "}
                    <strong>automatically forwarded to the College Admin panel</strong> to consider chartering a new club for this domain!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Section 4: Live Committee Recommendations & Directory Preview */}
          <div style={{ borderTop: "1.5px solid #e2e8f0", paddingTop: "1.75rem", marginBottom: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.15rem", color: "#0f172a", fontWeight: 700 }}>
              ✨ Recommended Committees for You ({recommendedCommittees.length})
            </h3>

            {recommendedCommittees.length === 0 ? (
              <div style={{ padding: "16px", background: "#f8fafc", borderRadius: "10px", border: "1px dashed #cbd5e1", color: "#64748b", fontSize: "0.9rem", textAlign: "center" }}>
                Select interests like <em>coding, web development, dance, sports, debate</em> above to see matching recommended clubs!
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "12px", marginBottom: "1.5rem" }}>
                {recommendedCommittees.map((c) => (
                  <div
                    key={c._id}
                    style={{
                      background: "#ffffff",
                      border: "1.5px solid #93c5fd",
                      borderRadius: "10px",
                      padding: "14px 16px",
                      boxShadow: "0 2px 6px rgba(37,99,235,0.06)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "#1e3a8a" }}>{c.name}</span>
                      <span style={{ fontSize: "0.72rem", background: "#dbeafe", color: "#1d4ed8", padding: "2px 8px", borderRadius: "10px", fontWeight: 700, textTransform: "uppercase" }}>
                        {c.category}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.82rem", color: "#64748b", lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                      {c.description || "Active student chapter."}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* All Registered Committees Accordion/List */}
            <div style={{ marginTop: "1.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <h4 style={{ margin: 0, fontSize: "0.95rem", color: "#475569", fontWeight: 700 }}>
                  🏛️ All Registered Committees ({allCommittees.length})
                </h4>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "10px" }}>
                {allCommittees.map((c) => {
                  const isRec = recommendedCommittees.some((r) => r._id === c._id);
                  return (
                    <div
                      key={c._id}
                      style={{
                        background: "#ffffff",
                        border: isRec ? "1px solid #bfdbfe" : "1px solid #e2e8f0",
                        borderRadius: "8px",
                        padding: "10px 12px",
                        fontSize: "0.85rem",
                      }}
                    >
                      <strong style={{ color: "#1e293b" }}>{c.name}</strong>
                      <span style={{ display: "block", fontSize: "0.75rem", color: "#64748b", marginTop: "2px", textTransform: "capitalize" }}>
                        Category: {c.category}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="primary-btn"
            disabled={loading}
            style={{
              width: "100%",
              padding: "13px",
              fontSize: "1.05rem",
              fontWeight: 700,
              background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
              borderRadius: "10px",
              border: "none",
              color: "#fff",
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(37,99,235,0.25)",
            }}
          >
            {loading ? "Saving Preferences..." : "Complete Setup & Explore Committees →"}
          </button>
        </form>
      </div>
    </div>
  );
}
