import { useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "../components/AuthLayout";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialEmailParam = searchParams.get("email") || "";

  const [form, setForm] = useState({
    name: "",
    email: initialEmailParam,
    enrollmentNo: "",
    branch: "",
    year: "1",
    phone: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    // Validate email domain
    const emailRegex = /^[a-zA-Z0-9._%+-]+@(gmail\.com|srmscet\.ac\.in)$/i;
    if (!emailRegex.test(form.email.trim())) {
      setError(
        "Registration policy: Only valid institutional emails (@srmscet.ac.in) or verified Gmail accounts (@gmail.com) are permitted."
      );
      return;
    }

    // Validate password match
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    if (form.password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);
    try {
      const res = await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        enrollmentNo: form.enrollmentNo.trim(),
        branch: form.branch.trim(),
        year: Number(form.year),
        phone: form.phone.trim(),
        password: form.password,
      });

      setSuccessMsg(res?.message || "Account registered successfully! Redirecting to login page...");

      setTimeout(() => {
        navigate(`/login?registered=true&email=${encodeURIComponent(form.email.trim().toLowerCase())}`);
      }, 1000);
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed. Please verify your details.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      badgeText="Academic Session 2026 Active"
      quote="“Unite leaders, organize chapters, and elevate campus student life.”"
      footerLeft="CampusHub Autonomous Network"
      footerRight="Fast Registration"
    >
      <div className="auth-card">
        <h2 className="auth-title">Create your student account</h2>
        <p className="auth-subtitle">
          Join your campus community to discover clubs, participate in events, and connect with student committees.
        </p>

        {error && <div className="auth-error-alert">{error}</div>}
        {successMsg && <div className="auth-success-alert">{successMsg}</div>}

        <form onSubmit={handleSignupSubmit} className="auth-inner-form">
          {/* Full Name */}
          <div className="form-group">
            <label className="form-label">Full Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={update("name")}
              placeholder="e.g. Rahul Sharma"
              className="form-control"
            />
          </div>

          {/* College Email */}
          <div className="form-group">
            <label className="form-label">Institutional / College Email *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={update("email")}
              placeholder="e.g. rahul@srmscet.ac.in or student@gmail.com"
              className="form-control"
            />
          </div>

          {/* Student ID & Department row */}
          <div className="form-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div className="form-group">
              <label className="form-label">Student ID / Roll No *</label>
              <input
                type="text"
                required
                value={form.enrollmentNo}
                onChange={update("enrollmentNo")}
                placeholder="e.g. 2100430100045"
                className="form-control"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Department / Branch *</label>
              <select
                value={form.branch}
                onChange={update("branch")}
                required
                className="form-control form-select"
              >
                <option value="">Select Branch...</option>
                <option value="CSE">Computer Science (CSE)</option>
                <option value="IT">Information Technology (IT)</option>
                <option value="ECE">Electronics & Comm. (ECE)</option>
                <option value="EE">Electrical Engg. (EE)</option>
                <option value="ME">Mechanical Engg. (ME)</option>
                <option value="CE">Civil Engg. (CE)</option>
                <option value="MBA">Management (MBA)</option>
                <option value="MCA">Computer Apps (MCA)</option>
                <option value="Pharmacy">Pharmacy</option>
              </select>
            </div>
          </div>

          {/* Academic Year & Phone row */}
          <div className="form-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div className="form-group">
              <label className="form-label">Academic Year *</label>
              <select
                value={form.year}
                onChange={update("year")}
                required
                className="form-control form-select"
              >
                <option value="1">1st Year (Fresher)</option>
                <option value="2">2nd Year (Sophomore)</option>
                <option value="3">3rd Year (Junior)</option>
                <option value="4">4th Year (Senior)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Phone Number (optional)</label>
              <input
                type="tel"
                value={form.phone}
                onChange={update("phone")}
                placeholder="e.g. +91 9876543210"
                className="form-control"
              />
            </div>
          </div>

          {/* Passwords */}
          <div className="form-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div className="form-group">
              <label className="form-label">Password *</label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={form.password}
                onChange={update("password")}
                placeholder="Min 6 characters"
                className="form-control"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={form.confirmPassword}
                onChange={update("confirmPassword")}
                placeholder="Repeat password"
                className="form-control"
              />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "-4px 0 16px" }}>
            <input
              type="checkbox"
              id="showPass"
              checked={showPassword}
              onChange={() => setShowPassword(!showPassword)}
            />
            <label htmlFor="showPass" style={{ fontSize: "0.85rem", color: "#64748b", cursor: "pointer" }}>
              Show password
            </label>
          </div>

          <button type="submit" disabled={loading} className="auth-submit-btn">
            {loading ? "Creating Account..." : "Create Account →"}
          </button>
        </form>

        <div className="auth-footer-link">
          Already have an account? <Link to="/login">Sign In</Link>
        </div>
      </div>
    </AuthLayout>
  );
}
