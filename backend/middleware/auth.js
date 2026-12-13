const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Verifies JWT and attaches the full user document to req.user
const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Not authorized, no token" });
    }
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id).select("-password");
    if (!user) return res.status(401).json({ message: "User no longer exists" });

    // Validate account status: suspended or deactivated accounts are blocked
    if (user.status === "suspended" || user.status === "deactivated") {
      return res.status(403).json({
        message: "Account suspended or deactivated. Please contact the college administration.",
      });
    }

    // Unverified accounts cannot access protected resources
    if (user.isVerified === false || user.status === "pending_verification") {
      return res.status(403).json({
        message: "Account email verification pending. Please verify your email before accessing portal resources.",
        requiresVerification: true,
        email: user.email,
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Not authorized, token failed" });
  }
};

// Verifies JWT if present; allows request to continue even if unauthenticated
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = await User.findById(decoded.id).select("-password");
    }
  } catch (err) {
    req.user = null;
  }
  next();
};

// Restricts a route to specific roles, e.g. authorize('admin', 'faculty_advisor')
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden: insufficient role" });
    }
    next();
  };
};

module.exports = { protect, authorize, optionalAuth };

