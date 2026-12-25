import { useEffect, useState } from "react";
import api from "../api/axios";
import CommitteeCard from "../components/CommitteeCard";
import EventCard from "../components/EventCard";
import EventDetailModal from "../components/EventDetailModal";
import { useAuth } from "../context/AuthContext";

const CATEGORIES = [
  { id: "", label: "All Societies", icon: "🏛️" },
  { id: "technical", label: "Technical", icon: "💻" },
  { id: "cultural", label: "Cultural", icon: "🎭" },
  { id: "sports", label: "Sports", icon: "⚽" },
  { id: "literary", label: "Literary", icon: "📚" },
  { id: "social", label: "Social", icon: "🤝" },
  { id: "research", label: "Research", icon: "🔬" },
  { id: "placement", label: "Placement", icon: "💼" },
];

export default function Committees() {
  const { user } = useAuth();
  const [committees, setCommittees] = useState([]);
  const [coordinatedEvents, setCoordinatedEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all"); // 'all' | 'my' | 'recommended'
  const [loading, setLoading] = useState(true);

  const fetchCommittees = () => {
    setLoading(true);
    Promise.all([
      api.get("/committees", { params: { category: category || undefined, search: search || undefined } }),
      api.get("/events", { params: { coordinated: "true" } }).catch(() => ({ data: [] })),
    ])
      .then(([commRes, coordRes]) => {
        setCommittees(commRes.data || []);
        setCoordinatedEvents(coordRes.data || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCommittees();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchCommittees();
  };

  const recommended = committees.filter((c) => c.recommended);
  const myCommittees = committees.filter((c) => c.isMyCommittee);
  const others = committees.filter((c) => !c.recommended);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>College Committee & Club Directory</h1>
          <p className="subtitle">
            Explore official student chapters, technical societies, cultural clubs, and your appointed events & roles.
          </p>
        </div>
      </div>

      {/* Main Mode Filter (All / My Committees & Events / Recommended) */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "1.5rem", flexWrap: "wrap" }}>
        <button
          className={`filter-pill ${activeTab === "all" ? "active" : ""}`}
          onClick={() => setActiveTab("all")}
          style={{ padding: "8px 16px", fontSize: "0.92rem", fontWeight: 600, borderRadius: "20px" }}
        >
          🏛️ All Societies ({committees.length})
        </button>

        {user && (
          <button
            className={`filter-pill ${activeTab === "my" ? "active" : ""}`}
            onClick={() => setActiveTab("my")}
            style={{ padding: "8px 16px", fontSize: "0.92rem", fontWeight: 600, borderRadius: "20px" }}
          >
            👤 My Committees & Events ({myCommittees.length + coordinatedEvents.length})
          </button>
        )}

        {recommended.length > 0 && (
          <button
            className={`filter-pill ${activeTab === "recommended" ? "active" : ""}`}
            onClick={() => setActiveTab("recommended")}
            style={{ padding: "8px 16px", fontSize: "0.92rem", fontWeight: 600, borderRadius: "20px" }}
          >
            ✨ Recommended For You ({recommended.length})
          </button>
        )}
      </div>

      {/* Search and Category Quick Chips (visible in 'all' view) */}
      {activeTab === "all" && (
        <div style={{ marginBottom: "2rem" }}>
          <form className="search-row" onSubmit={handleSearch} style={{ marginBottom: "1rem" }}>
            <input
              placeholder="Search committees by name, tags, or description (e.g. coding, robot, dance)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit">Search Directory</button>
            {search && (
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  setSearch("");
                  setCategory("");
                }}
              >
                Clear
              </button>
            )}
          </form>

          {/* Category Pills */}
          <div className="filter-toggle">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                className={category === c.id ? "active" : ""}
                onClick={() => setCategory(c.id)}
              >
                {c.icon} {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && <p>Loading college committees & assignments...</p>}

      {/* VIEW 1: MY COMMITTEES & COORDINATED EVENTS */}
      {!loading && activeTab === "my" && (
        <div>
          {/* Section A: Events Appointed to Coordinate */}
          {coordinatedEvents.length > 0 && (
            <section className="section" style={{ marginTop: 0, marginBottom: "2.5rem" }}>
              <div className="section-header-row">
                <div>
                  <h2 className="section-title">
                    <span className="title-icon">⚡</span> Events You Are Appointed to Coordinate ({coordinatedEvents.length})
                  </h2>
                  <p className="subtitle">
                    You have been designated as an official Event Coordinator by the club Chairperson. Click on any event to manage event details, assign coordinators, or publish competition winners to the Hall of Fame.
                  </p>
                </div>
                <span className="badge" style={{ position: "static", background: "#ea580c" }}>
                  Active Coordinator
                </span>
              </div>

              <div className="grid">
                {coordinatedEvents.map((ev) => (
                  <EventCard
                    key={ev._id}
                    event={ev}
                    onSelect={(id) => setSelectedEventId(id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section B: Committee Memberships & Appointments */}
          <section className="section" style={{ marginTop: 0 }}>
            <div className="section-header-row">
              <div>
                <h2 className="section-title">
                  <span className="title-icon">👑</span> Your Committee Memberships & Designations ({myCommittees.length})
                </h2>
                <p className="subtitle">Clubs where you hold leadership appointments or active memberships.</p>
              </div>
            </div>

            {myCommittees.length === 0 && coordinatedEvents.length === 0 ? (
              <div className="card empty-state">
                <div style={{ fontSize: "2.5rem", marginBottom: "8px" }}>🏛️</div>
                <h3>No active committee memberships or coordinator appointments yet</h3>
                <p>Browse through the societies directory and apply to join clubs matching your skills and interests!</p>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => setActiveTab("all")}
                  style={{ marginTop: "1rem" }}
                >
                  Explore All Committees →
                </button>
              </div>
            ) : myCommittees.length === 0 ? (
              <p style={{ color: "#64748b", fontStyle: "italic" }}>
                You do not have direct committee memberships yet, but you are coordinating the events listed above.
              </p>
            ) : (
              <div className="grid">
                {myCommittees.map((c) => (
                  <CommitteeCard key={c._id} committee={c} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 2: RECOMMENDED FOR YOU */}
      {!loading && activeTab === "recommended" && (
        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-header-row">
            <div>
              <h2 className="section-title">
                <span className="title-icon">✨</span> Recommended For You ({recommended.length})
              </h2>
              <p className="subtitle">Curated based on your interests and skills submitted during onboarding.</p>
            </div>
          </div>

          {recommended.length === 0 ? (
            <div className="card empty-state">
              <p>No specific recommendations match your profile right now. Browse our full directory!</p>
            </div>
          ) : (
            <div className="grid">
              {recommended.map((c) => (
                <CommitteeCard key={c._id} committee={c} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* VIEW 3: ALL SOCIETIES */}
      {!loading && activeTab === "all" && (
        <>
          {recommended.length > 0 && !category && !search && (
            <section className="section" style={{ marginTop: 0 }}>
              <div className="section-header-row">
                <div>
                  <h2 className="section-title">
                    <span className="title-icon">✨</span> Recommended For You
                  </h2>
                  <p className="subtitle">Curated based on your interests and skills submitted during onboarding.</p>
                </div>
                <span className="badge" style={{ position: "static", background: "#2563eb" }}>
                  {recommended.length} Clubs Matched
                </span>
              </div>

              <div className="grid">
                {recommended.map((c) => (
                  <CommitteeCard key={c._id} committee={c} />
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="section-header-row">
              <div>
                <h2 className="section-title">
                  <span className="title-icon">🏛️</span> All Registered Committees ({committees.length})
                </h2>
                <p className="subtitle">Official clubs recognized by SRMS CET student council.</p>
              </div>
            </div>

            {committees.length === 0 && (
              <div className="card empty-state">
                <p>No committees found matching your filter. Try clearing the search or category.</p>
              </div>
            )}

            <div className="grid">
              {category || search
                ? committees.map((c) => <CommitteeCard key={c._id} committee={c} />)
                : others.map((c) => <CommitteeCard key={c._id} committee={c} />)}
            </div>
          </section>
        </>
      )}

      {/* Modal for viewing & managing event details */}
      {selectedEventId && (
        <EventDetailModal
          eventId={selectedEventId}
          onClose={() => setSelectedEventId(null)}
          onUpdated={fetchCommittees}
        />
      )}
    </div>
  );
}
