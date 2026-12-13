const express = require("express");
const User = require("../models/User");
const Committee = require("../models/Committee");
const { protect, authorize } = require("../middleware/auth");
const { getUserContext } = require("../utils/userContext");

const router = express.Router();

// @route  GET /api/users/me
router.get("/me", protect, async (req, res) => {
  const user = await User.findById(req.user._id)
    .populate("assignedCommittee", "name category logoUrl")
    .populate("headOf", "name category logoUrl")
    .populate("committees", "name category logoUrl")
    .select("-password");

  if (!user) return res.status(404).json({ message: "User not found" });

  const userWithContext = await getUserContext(user);
  res.json(userWithContext);
});

// @route  GET /api/users
// @desc   Admin retrieves all users to manage roles and assignments
router.get("/", protect, authorize("admin"), async (req, res) => {
  try {
    const { search, role } = req.query;
    const filter = {};
    if (role) filter.role = role;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const users = await User.find(filter)
      .populate("assignedCommittee", "name category")
      .populate("headOf", "name category")
      .select("-password")
      .sort({ createdAt: -1 });

    res.json(users);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch users", error: err.message });
  }
});

// @route  PUT /api/users/:id/role
// @desc   Admin assigns or changes a user's role and committee
router.put("/:id/role", protect, authorize("admin"), async (req, res) => {
  try {
    const { role, committeeId } = req.body;
    const validRoles = ["admin", "chairperson", "coordinator", "member", "student"];

    if (!validRoles.includes(role)) {
      return res.status(400).json({ message: `Role must be one of: ${validRoles.join(", ")}` });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.role = role;

    if (["chairperson", "coordinator", "member"].includes(role)) {
      if (!committeeId) {
        return res.status(400).json({ message: "committeeId is required for this role" });
      }

      const committee = await Committee.findById(committeeId);
      if (!committee) return res.status(404).json({ message: "Committee not found" });

      user.assignedCommittee = committee._id;
      user.headOf = role === "chairperson" ? committee._id : null;
      if (!user.committees.includes(committee._id)) {
        user.committees.push(committee._id);
      }

      if (role === "chairperson") {
        committee.chairperson = user._id;
        committee.head = user._id;
        if (!committee.members.includes(user._id)) committee.members.push(user._id);
        await committee.save();
      } else if (role === "coordinator") {
        if (!committee.coordinators.includes(user._id)) committee.coordinators.push(user._id);
        if (!committee.members.includes(user._id)) committee.members.push(user._id);
        await committee.save();
      } else if (role === "member") {
        if (!committee.members.includes(user._id)) committee.members.push(user._id);
        await committee.save();
      }
    } else {
      user.assignedCommittee = null;
      user.headOf = null;
    }

    await user.save();

    const updated = await User.findById(user._id)
      .populate("assignedCommittee", "name category")
      .select("-password");

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: "Failed to update role", error: err.message });
  }
});

// @route  PUT /api/users/onboarding
// @desc   Fresher / Student submits interests/skills
router.put("/onboarding", protect, async (req, res) => {
  try {
    const { interests = [], skills = [] } = req.body;

    if (!Array.isArray(interests) || !Array.isArray(skills)) {
      return res.status(400).json({ message: "interests and skills must be arrays" });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Deduplicate case-insensitively, trim, and filter empty strings
    const cleanInterests = [];
    const seenInterests = new Set();
    for (const item of interests) {
      if (typeof item === "string") {
        const trimmed = item.trim().toLowerCase();
        if (trimmed && !seenInterests.has(trimmed)) {
          seenInterests.add(trimmed);
          cleanInterests.push(trimmed);
        }
      }
    }

    const cleanSkills = [];
    const seenSkills = new Set();
    for (const item of skills) {
      if (typeof item === "string") {
        const trimmed = item.trim().toLowerCase();
        if (trimmed && !seenSkills.has(trimmed)) {
          seenSkills.add(trimmed);
          cleanSkills.push(trimmed);
        }
      }
    }

    user.interests = cleanInterests;
    user.skills = cleanSkills;
    user.onboardingComplete = true;
    if (user.role === "fresher") user.role = "student";
    await user.save();

    // Check for unmatched interests: interests that do not match ANY active committee
    const Committee = require("../models/Committee");
    const Suggestion = require("../models/Suggestion");
    const { computeMatchScore } = require("../utils/matchScore");

    const activeCommittees = await Committee.find({ status: "active" });

    const unmatchedInterests = cleanInterests.filter((interest) => {
      return !activeCommittees.some((c) => {
        const score = computeMatchScore({ interests: [interest], skills: [] }, c);
        return score > 0;
      });
    });

    let autoRecommendation = null;
    if (unmatchedInterests.length > 0) {
      const formattedNames = unmatchedInterests
        .map((i) => i.charAt(0).toUpperCase() + i.slice(1))
        .join(" & ");
      const title = `New Committee Demand: ${formattedNames} Society`;
      const description = `Student ${user.name} (${user.email}, ${user.branch || "General"} Year ${user.year || 1}) selected passions [${unmatchedInterests.join(", ")}] during onboarding for which no recognized student committee currently exists on campus. Forwarded to Administration to charter a new club.`;

      const existing = await Suggestion.findOne({
        student: user._id,
        category: "new_committee",
        status: { $in: ["pending", "reviewed"] },
      });

      if (!existing) {
        autoRecommendation = await Suggestion.create({
          student: user._id,
          title,
          category: "new_committee",
          description,
          status: "pending",
        });
      }
    }

    res.json({
      ...user.toSafeObject(),
      unmatchedInterests,
      autoRecommended: Boolean(autoRecommendation),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to save onboarding data", error: err.message });
  }
});

// @route  PUT /api/users/me
// @desc   Update basic profile fields (including interests and skills for existing users)
router.put("/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const allowed = ["name", "branch", "year", "avatarUrl", "phone", "interests", "skills"];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === "interests") {
          if (!Array.isArray(req.body.interests)) {
            return res.status(400).json({ message: "interests must be an array of strings" });
          }
          const cleanInterests = [];
          const seenInterests = new Set();
          for (const item of req.body.interests) {
            if (typeof item === "string") {
              const trimmed = item.trim().toLowerCase();
              if (trimmed && !seenInterests.has(trimmed)) {
                seenInterests.add(trimmed);
                cleanInterests.push(trimmed);
              }
            }
          }
          user.interests = cleanInterests;
        } else if (key === "skills") {
          if (!Array.isArray(req.body.skills)) {
            return res.status(400).json({ message: "skills must be an array of strings" });
          }
          const cleanSkills = [];
          const seenSkills = new Set();
          for (const item of req.body.skills) {
            if (typeof item === "string") {
              const trimmed = item.trim().toLowerCase();
              if (trimmed && !seenSkills.has(trimmed)) {
                seenSkills.add(trimmed);
                cleanSkills.push(trimmed);
              }
            }
          }
          user.skills = cleanSkills;
        } else {
          user[key] = req.body[key];
        }
      }
    }

    await user.save();

    const userWithContext = await getUserContext(user);
    res.json(userWithContext);
  } catch (err) {
    res.status(500).json({ message: "Failed to update profile", error: err.message });
  }
});

// @route  GET /api/users/me/committees
router.get("/me/committees", protect, async (req, res) => {
  const user = await User.findById(req.user._id).populate("committees");
  res.json(user.committees);
});

// @route  GET /api/users/authorized-chairpersons
// @desc   Admin views list of pre-authorized chairperson emails
router.get("/authorized-chairpersons", protect, authorize("admin"), async (req, res) => {
  try {
    const AuthorizedEmail = require("../models/AuthorizedEmail");
    const list = await AuthorizedEmail.find()
      .populate("committee", "name category")
      .populate("authorizedBy", "name email")
      .sort({ createdAt: -1 });
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch authorized emails", error: err.message });
  }
});

// @route  POST /api/users/authorized-chairpersons
// @desc   Admin authorizes an email ID to sign up / log in as Chairperson for a committee
router.post("/authorized-chairpersons", protect, authorize("admin"), async (req, res) => {
  try {
    const AuthorizedEmail = require("../models/AuthorizedEmail");
    const { email, committeeId } = req.body;

    if (!email || !committeeId) {
      return res.status(400).json({ message: "Email and committeeId are required" });
    }

    const committee = await Committee.findById(committeeId);
    if (!committee) return res.status(404).json({ message: "Committee not found" });

    const normalizedEmail = email.toLowerCase().trim();

    const existing = await AuthorizedEmail.findOne({ email: normalizedEmail });
    if (existing) {
      existing.committee = committee._id;
      existing.authorizedBy = req.user._id;
      existing.status = "pending";
      await existing.save();
      const populated = await AuthorizedEmail.findById(existing._id).populate("committee", "name category");
      return res.json(populated);
    }

    const authorized = await AuthorizedEmail.create({
      email: normalizedEmail,
      role: "chairperson",
      committee: committee._id,
      authorizedBy: req.user._id,
      status: "pending",
    });

    const populated = await AuthorizedEmail.findById(authorized._id).populate("committee", "name category");
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: "Failed to authorize chairperson email", error: err.message });
  }
});

// @route  DELETE /api/users/authorized-chairpersons/:id
// @desc   Admin revokes chairperson pre-authorization
router.delete("/authorized-chairpersons/:id", protect, authorize("admin"), async (req, res) => {
  try {
    const AuthorizedEmail = require("../models/AuthorizedEmail");
    await AuthorizedEmail.findByIdAndDelete(req.params.id);
    res.json({ message: "Authorization removed successfully" });
  } catch (err) {
    res.status(500).json({ message: "Failed to revoke authorization", error: err.message });
  }
});

// @route  DELETE /api/users/me
// @desc   Permanent Account Deletion (frees email for re-registration under a new role)
router.delete("/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Clean up committee relationships so committee rosters stay consistent
    await Committee.updateMany(
      { chairperson: user._id },
      { $set: { chairperson: null, head: null } }
    );
    await Committee.updateMany(
      { coordinators: user._id },
      { $pull: { coordinators: user._id } }
    );
    await Committee.updateMany(
      { members: user._id },
      { $pull: { members: user._id } }
    );

    // Clean up join requests
    const JoinRequest = require("../models/JoinRequest");
    await JoinRequest.deleteMany({ student: user._id });

    // Delete user permanently
    await user.deleteOne();

    res.json({
      message: "Account permanently deleted. Your email is now freed to register with a new role.",
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete account", error: err.message });
  }
});

module.exports = router;

