import { useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "../components/AuthLayout";
import api from "../api/axios";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isRegisteredSuccess = searchParams.get("registered") === "true";
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [step, setStep] = useState(1); // 1: enter email, 2: enter new password with token

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login(email, password);
      // ONLY brand new students/freshers on their first login go to /onboarding
      const isStudentRole = user.role === "student" || user.role === "fresher";
      if (isStudentRole && !user.onboardingComplete) {
        navigate("/onboarding");
      } else if (user.role === "admin" || user.role === "faculty_advisor") {
        navigate("/admin");
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      if (!err.response) {
        setError("Server connection failed. Please ensure the backend is running and connected.");
      } else if (err.response?.data?.requiresVerification) {
        setError(
          <span>
            {err.response.data.message}{" "}
            <Link
              to={`/register?email=${encodeURIComponent(email)}&verify=true`}
              style={{ color: "#1e40af", fontWeight: 700, textDecoration: "underline", marginLeft: "4px" }}
            >
              Verify OTP Now
            </Link>
          </span>
        );
      } else {
        setError(err.response?.data?.message || "Invalid credentials. Please verify your email and password.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setForgotMsg("");
    try {
      const res = await api.post("/auth/forgot-password", { email: forgotEmail });
      setForgotMsg(res.data.message);
      if (res.data.resetToken) {
        setResetToken(res.data.resetToken);
        setStep(2);
      }
    } catch (err) {
      setForgotMsg(err.response?.data?.message || "Failed to process request");
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetting(true);
    try {
      const res = await api.post("/auth/reset-password", { token: resetToken, newPassword });
      alert(res.data.message || "Password reset successful! You can now sign in.");
      setShowForgotModal(false);
      setStep(1);
      setForgotEmail("");
      setNewPassword("");
    } catch (err) {
      alert(err.response?.data?.message || "Reset failed");
    } finally {
      setResetting(false);
    }
  };

  return (
    <AuthLayout
      badgeText="Academic Session 2026–2027 Active"
      quote="“Empowering campus leadership, collaborative initiatives, and student governance.”"
      footerLeft="SRMSCET Portal"
      footerRight="Secure System"
    >
      <div className="auth-card">
        <h2 className="auth-title">Log in to CampusHub</h2>
        <p className="auth-subtitle">
          Enter your registered institutional credentials to access your portal space.
        </p>

        {isRegisteredSuccess && (
          <div className="auth-success-alert" style={{ marginBottom: "1rem" }}>
            ✅ Account registered successfully! Please log in with your password to continue.
          </div>
        )}
        {error && <div className="auth-error-alert">{error}</div>}

        <form onSubmit={handleSubmit} className="auth-inner-form">
          <div className="form-group">
            <label className="form-label">College Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. name@srmscet.ac.in or gmail"
              required
              className="form-control"
            />
          </div>

          <div className="form-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label className="form-label">Password</label>
              <button
                type="button"
                onClick={() => {
                  setShowForgotModal(true);
                  setForgotEmail(email);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#2563eb",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                  marginBottom: "4px",
                }}
              >
                Forgot Password?
              </button>
            </div>

            <div className="password-input-wrapper">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="form-control"
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="Toggle password visibility"
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading} className="auth-submit-btn">
            {loading ? "Signing in..." : "Sign In →"}
          </button>

          <div className="auth-footer-link">
            Don't have an account yet? <Link to="/register">Register as Student</Link>
          </div>
        </form>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="modal-backdrop">
          <div className="modal-content-card" style={{ maxWidth: "440px" }}>
            <div className="modal-header" style={{ marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>🔑 Password Recovery</h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowForgotModal(false)}
              >
                ✕
              </button>
            </div>

            {forgotMsg && <div className="hint" style={{ marginBottom: "1rem" }}>{forgotMsg}</div>}

            {step === 1 ? (
              <form onSubmit={handleForgotPassword}>
                <p style={{ fontSize: "0.85rem", color: "#64748b", marginBottom: "12px" }}>
                  Enter your registered college email. We will generate an expiring single-use reset token.
                </p>
                <div className="form-group">
                  <label className="form-label">College Email</label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="e.g. neetu@srmscet.ac.in"
                    className="form-control"
                  />
                </div>
                <div style={{ display: "flex", gap: "8px", marginTop: "1rem" }}>
                  <button type="submit" className="primary-btn">Request Reset Token</button>
                  <button type="button" className="btn-link" onClick={() => setShowForgotModal(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetPassword}>
                <p style={{ fontSize: "0.85rem", color: "#166534", marginBottom: "12px" }}>
                  Reset token verified. Please enter your new password below.
                </p>
                <div className="form-group">
                  <label className="form-label">New Password</label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="form-control"
                  />
                </div>
                <div style={{ display: "flex", gap: "8px", marginTop: "1rem" }}>
                  <button type="submit" disabled={resetting} className="primary-btn">
                    {resetting ? "Updating..." : "Update Password"}
                  </button>
                  <button type="button" className="btn-link" onClick={() => setStep(1)}>
                    Back
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
