import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import api from "../api/axios";

const COLORS = ["#dc2626", "#ea580c", "#d97706", "#65a30d", "#16a34a", "#0891b2"];

export default function AdminAnalytics() {
  const [gapData, setGapData] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [committeeForm, setCommitteeForm] = useState({
    name: "",
    category: "technical",
    description: "",
    tags: "",
  });
  const [formationStatus, setFormationStatus] = useState("");

  const loadData = () => {
    api.get("/analytics/interest-gap").then((res) => setGapData(res.data));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateNewCommittee = async (e) => {
    e.preventDefault();
    setFormationStatus("");
    try {
      await api.post("/committees", {
        ...committeeForm,
        tags: committeeForm.tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      setFormationStatus("Committee successfully created!");
      setTimeout(() => {
        setShowCreateModal(false);
        setCommitteeForm({ name: "", category: "technical", description: "", tags: "" });
        loadData();
      }, 1500);
    } catch (err) {
      setFormationStatus(err.response?.data?.message || "Failed to create committee");
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Student Interest & Committee Formation Analytics</h1>
          <p className="subtitle">
            Read-only analytical report aggregating interest columns submitted by freshers and students.
            Use these findings to decide which committees to form.
          </p>
        </div>

        {/* Separate Admin Action to Create Committee */}
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            className="primary-btn"
            onClick={() => setShowCreateModal(true)}
          >
            + Create Committee
          </button>
          <Link to="/admin" className="btn-small" style={{ display: "inline-flex", alignItems: "center" }}>
            Admin Panel →
          </Link>
        </div>
      </div>

      {!gapData && <p>Loading analytics...</p>}

      {/* Separate Create Committee Form / Modal for Admin */}
      {showCreateModal && (
        <div className="card form-card" style={{ marginBottom: "2rem", border: "2px solid #4f46e5" }}>
          <h3>Create New Committee</h3>
          <p className="subtitle">Launch an official campus club or committee based on institutional goals and student interest.</p>
          {formationStatus && <div className="hint">{formationStatus}</div>}

          <form onSubmit={handleCreateNewCommittee}>
            <label>Committee Name</label>
            <input
              required
              value={committeeForm.name}
              onChange={(e) => setCommitteeForm({ ...committeeForm, name: e.target.value })}
              placeholder="e.g. Photography & Media Club"
            />

            <label>Category</label>
            <select
              value={committeeForm.category}
              onChange={(e) => setCommitteeForm({ ...committeeForm, category: e.target.value })}
            >
              {["technical", "cultural", "sports", "literary", "social", "research", "placement", "anti-ragging", "other"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>

            <label>Description</label>
            <textarea
              rows={3}
              required
              value={committeeForm.description}
              onChange={(e) => setCommitteeForm({ ...committeeForm, description: e.target.value })}
              placeholder="State the committee's purpose and objectives..."
            />

            <label>Tags (comma-separated - used for student interest matching)</label>
            <input
              value={committeeForm.tags}
              onChange={(e) => setCommitteeForm({ ...committeeForm, tags: e.target.value })}
              placeholder="e.g. photography, editing, visual media"
            />

            <div style={{ display: "flex", gap: "10px", marginTop: "1rem" }}>
              <button type="submit" className="primary-btn">Create & Publish Committee</button>
              <button type="button" className="btn-link" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {gapData && (
        <>
          <div className="stats-row">
            <div className="stat-card">
              <span className="stat-number">{gapData.totalStudentsSurveyed}</span>
              <span>Total Students Surveyed</span>
            </div>
            <div className="stat-card">
              <span className="stat-number">{gapData.gaps.filter((g) => g.existingCommittees === 0).length}</span>
              <span>Uncovered Student Interests</span>
            </div>
            <div className="stat-card">
              <span className="stat-number">
                {gapData.gaps.reduce((acc, g) => (g.existingCommittees === 0 ? acc + g.studentCount : acc), 0)}
              </span>
              <span>Student Demand Votes for New Clubs</span>
            </div>
          </div>

          <section className="section">
            <h2>Gap Score & Student Demand Distribution</h2>
            <div style={{ width: "100%", height: 380 }}>
              <ResponsiveContainer>
                <BarChart data={gapData.gaps.slice(0, 12)} margin={{ top: 10, right: 20, left: 0, bottom: 60 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="tag" angle={-40} textAnchor="end" interval={0} height={80} />
                  <YAxis label={{ value: "Gap Score", angle: -90, position: "insideLeft" }} />
                  <Tooltip />
                  <Bar dataKey="gapScore">
                    {gapData.gaps.slice(0, 12).map((entry, index) => (
                      <Cell key={entry.tag} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Purely Read-Only Analytical Report for Admin */}
          <section className="section">
            <h2>Student Interest Breakdown & Analytical Suggestions (Read-Only)</h2>
            <p className="subtitle">
              Review student interests and demand metrics below. When ready to launch a new committee, use the "+ Create Committee" option above.
            </p>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Student Interest Tag</th>
                  <th>Students Interested</th>
                  <th>Existing Committees</th>
                  <th>Gap Score</th>
                  <th>Strategic Suggestion & Coverage Analysis</th>
                </tr>
              </thead>
              <tbody>
                {gapData.gaps.map((g) => (
                  <tr key={g.tag} className={g.existingCommittees === 0 ? "highlight-row" : ""}>
                    <td><strong>{g.tag}</strong></td>
                    <td>{g.studentCount} students</td>
                    <td>{g.existingCommittees}</td>
                    <td><span className="tag">{g.gapScore}</span></td>
                    <td>{g.suggestion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
