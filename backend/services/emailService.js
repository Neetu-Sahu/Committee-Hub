const nodemailer = require("nodemailer");

let transporter = null;
let lastSentOtpForTesting = null; // Used strictly for automated test suites in non-production

function isSmtpConfigured() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  return Boolean(host && user && pass);
}

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (host && user && pass) {
    if (!transporter) {
      transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
    }
    return transporter;
  }
  return null;
}

/**
 * Sends a branded 6-digit OTP email to the student
 *
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.name - Student full name
 * @param {string} options.otp - 6-digit numeric OTP
 * @param {number} [options.expiresMinutes=5] - Expiration duration in minutes
 */
async function sendOtpEmail({ to, name, otp, expiresMinutes = 5 }) {
  if (process.env.NODE_ENV !== "production") {
    lastSentOtpForTesting = { to, otp, sentAt: new Date() };
  }

  const configured = isSmtpConfigured();

  // If real email is required or in production, reject missing SMTP
  if (!configured) {
    if (process.env.NODE_ENV === "production" || process.env.REQUIRE_REAL_EMAIL === "true") {
      throw new Error("SMTP server is not configured. Real email delivery is required.");
    }
    // Development simulated dispatch: output clearly to server terminal
    console.log(`\n======================================================`);
    console.log(`📧 [DEV EMAIL SIMULATION] Verification OTP for: ${to}`);
    console.log(`🔑 OTP Code: >>> ${otp} <<< (Expires in ${expiresMinutes} mins)`);
    console.log(`======================================================\n`);

    return {
      success: true,
      simulated: true,
      devOtp: process.env.NODE_ENV !== "production" ? otp : undefined,
      message: "Development simulated email dispatch (SMTP not configured).",
    };
  }

  const activeTransporter = getTransporter();
  const fromAddress = process.env.EMAIL_FROM || '"CommitteeHub" <noreply@srmscet.ac.in>';
  const subject = `${otp} is your CommitteeHub Verification Code`;
  const textContent = `Hello ${name || "Student"},\n\nYour CommitteeHub verification code is: ${otp}\n\nThis code will expire in ${expiresMinutes} minutes.\n\nFor your security, do not share this code with anyone.\n\n- CommitteeHub Team`;
  const htmlContent = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
      <div style="text-align: center; margin-bottom: 28px;">
        <div style="display: inline-block; font-size: 32px; line-height: 1; margin-bottom: 8px;">🏛️</div>
        <h1 style="color: #0f172a; font-size: 24px; font-weight: 800; margin: 0; letter-spacing: -0.025em;">Committee<span style="color: #2563eb;">Hub</span></h1>
        <p style="color: #64748b; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin: 6px 0 0 0;">College Committee Management Portal</p>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 26px 20px; text-align: center;">
        <p style="color: #334155; font-size: 15px; margin: 0 0 12px 0;">Hello <strong>${name || "Student"}</strong>,</p>
        <p style="color: #64748b; font-size: 14px; margin: 0 0 22px 0; line-height: 1.55;">
          Welcome to CommitteeHub! Use the six-digit verification code below to verify your college email address and activate your student account:
        </p>

        <div style="background: #1e40af; color: #ffffff; font-size: 34px; font-weight: 800; letter-spacing: 12px; padding: 14px 28px; border-radius: 10px; display: inline-block; font-family: monospace; user-select: all; box-shadow: 0 4px 12px rgba(30, 64, 175, 0.25);">
          ${otp}
        </div>

        <p style="color: #b91c1c; font-size: 13px; font-weight: 600; margin: 20px 0 0 0;">
          ⏱️ This code expires in ${expiresMinutes} minutes.
        </p>
        <p style="color: #94a3b8; font-size: 12px; margin: 8px 0 0 0;">
          🔒 Never share this OTP with anyone. College administrators will never ask for your verification code.
        </p>
      </div>

      <div style="margin-top: 28px; text-align: center; font-size: 12px; color: #94a3b8; line-height: 1.5;">
        If you did not initiate this registration on CommitteeHub, you can safely ignore this email.<br/>
        &copy; 2026 CommitteeHub · SRMSCET Student Governance Network
      </div>
    </div>
  `;

  try {
    const info = await activeTransporter.sendMail({
      from: fromAddress,
      to,
      subject,
      text: textContent,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId, simulated: false };
  } catch (err) {
    // Log failure reason without exposing credentials or OTP
    console.error("[EmailService] SMTP delivery failed to recipient:", err.message);
    throw new Error(`SMTP delivery failed: ${err.message}`);
  }
}

function getLastSentOtpForTesting() {
  return lastSentOtpForTesting;
}

module.exports = {
  sendOtpEmail,
  isSmtpConfigured,
  getLastSentOtpForTesting,
};
