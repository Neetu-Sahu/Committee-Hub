import logoImg from "../assets/logo.png";

export default function AuthLayout({
  badgeText = "Academic Session 2026–2027 Active",
  quote = "“Empowering campus leadership, collaborative initiatives, and student governance.”",
  footerLeft = "SRMSCET Portal",
  footerRight = "Secure System",
  children,
}) {
  return (
    <div className="auth-split-container">
      {/* Left Hero Panel */}
      <div className="auth-hero-panel">
        <div className="auth-hero-top">
          <div className="auth-brand-badge">
            <img src={logoImg} alt="CommitteeHub Logo" className="auth-brand-logo" />
            <div className="auth-brand-text">
              <div className="auth-brand-title">
                Committee <span>Hub</span>
              </div>
              <div className="auth-brand-sub">COLLEGE COMMITTEE MANAGEMENT PORTAL</div>
            </div>
          </div>
        </div>

        <div className="auth-hero-middle">
          <div className="auth-session-pill">
            <span className="pulsing-dot"></span>
            {badgeText}
          </div>
          <h1 className="auth-hero-quote">{quote}</h1>
        </div>

        <div className="auth-hero-footer">
          <span className="auth-footer-left">{footerLeft}</span>
          <span className="auth-footer-right">
            <span className="online-dot"></span>
            {footerRight}
          </span>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="auth-form-panel">
        <div className="auth-card-wrapper">{children}</div>
      </div>
    </div>
  );
}
