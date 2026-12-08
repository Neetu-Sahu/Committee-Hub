const express = require("express");
const mongoose = require("mongoose");
const Committee = require("../models/Committee");
const User = require("../models/User");
const ClubMembership = require("../models/ClubMembership");
const AuthorizedEmail = require("../models/AuthorizedEmail");
const { protect, authorize } = require("../middleware/auth");

const router = express.Router();

/**
 * @route   GET /api/appointments/chairpersons
 * @desc    Admin lists all committees with their current Chairperson details and pending appointment info
 * @access  Private (Admin only)
 */
router.get("/chairpersons", protect, authorize("admin"), async (req, res) => {
  try {
    const committees = await Committee.find({ status: { $ne: "archived" } })
      .populate("chairperson", "name email phone year branch avatarUrl status isVerified")
      .populate("head", "name email")
      .sort({ name: 1 })
      .lean();

    const appointments = await AuthorizedEmail.find({
      status: { $in: ["active", "pending"] },
    })
      .populate("user", "name email phone year branch avatarUrl status isVerified")
      .populate("authorizedBy", "name email")
      .sort({ createdAt: -1 })
      .lean();

    // Group active/pending appointments by committee ID
    const appointmentMap = new Map();
    for (const appt of appointments) {
      const commId = String(appt.committee);
      if (!appointmentMap.has(commId)) {
        appointmentMap.set(commId, appt);
      }
    }

    const result = committees.map((comm) => {
      const commId = String(comm._id);
      const appt = appointmentMap.get(commId) || null;

      let assignedStatus = "vacant";
      if (comm.chairperson) {
        assignedStatus = "assigned";
      } else if (appt && appt.status === "pending") {
        assignedStatus = "pending_activation";
      } else if (appt && appt.status === "active") {
        assignedStatus = "assigned";
      }

      return {
        committeeId: comm._id,
        committeeName: comm.name,
        category: comm.category,
        description: comm.description,
        logoUrl: comm.logoUrl,
        status: comm.status,
        assignedStatus,
        chairperson: comm.chairperson
          ? {
              _id: comm.chairperson._id,
              name: comm.chairperson.name,
              email: comm.chairperson.email,
              phone: comm.chairperson.phone || "",
              year: comm.chairperson.year || 1,
              branch: comm.chairperson.branch || "",
              avatarUrl: comm.chairperson.avatarUrl || "",
              isVerified: comm.chairperson.isVerified,
            }
          : null,
        currentAppointment: appt
          ? {
              _id: appt._id,
              name: appt.name,
              email: appt.email,
              phone: appt.phone || "",
              year: appt.year || 1,
              status: appt.status,
              appointedAt: appt.createdAt,
              activatedAt: appt.activatedAt,
              appointedBy: appt.authorizedBy
                ? { _id: appt.authorizedBy._id, name: appt.authorizedBy.name, email: appt.authorizedBy.email }
                : null,
            }
          : null,
      };
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch committee appointments", error: err.message });
  }
});

/**
 * @route   POST /api/appointments/chairpersons
 * @desc    Admin appoints or replaces a Chairperson for a committee.
 *          Supports both existing verified students and unregistered emails.
 * @access  Private (Admin only)
 */
router.post("/chairpersons", protect, authorize("admin"), async (req, res) => {
  try {
    const { committeeId, name, email, phone, year } = req.body;

    if (!committeeId || !name || !email) {
      return res.status(400).json({
        message: "Committee ID, candidate Name, and College Email are required.",
      });
    }

    const trimmedEmail = email.toLowerCase().trim();
    // Validate domain
    const emailRegex = /^[a-zA-Z0-9._%+-]+@(gmail\.com|srmscet\.ac\.in)$/i;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({
        message: "Only institutional emails (@srmscet.ac.in) or verified Gmail accounts (@gmail.com) are permitted.",
      });
    }

    const committee = await Committee.findById(committeeId);
    if (!committee) {
      return res.status(404).json({ message: "Committee not found." });
    }

    // Check if the candidate user already exists in the database
    const candidateUser = await User.findOne({ email: trimmedEmail });
    const isExistingVerifiedStudent = Boolean(
      candidateUser && candidateUser.isVerified && candidateUser.status === "active"
    );

    // -------------------------------------------------------------------------
    // STEP 1: SAFE REPLACEMENT OF PREVIOUS CHAIRPERSON (IF ANY)
    // -------------------------------------------------------------------------
    const previousChairpersonId = committee.chairperson || committee.head;
    const isReplacingDifferentUser =
      previousChairpersonId &&
      (!candidateUser || String(previousChairpersonId) !== String(candidateUser._id));

    if (isReplacingDifferentUser) {
      // 1a. Automatically shift previous chairperson to Core Member of this committee
      await ClubMembership.findOneAndUpdate(
        { user: previousChairpersonId, committee: committee._id },
        { isChairperson: false, isCoreMember: true, role: "core_member", status: "active" },
        { upsert: true }
      );

      // Ensure user is retained in committee members
      if (!committee.members.some((m) => String(m) === String(previousChairpersonId))) {
        committee.members.push(previousChairpersonId);
      }

      // Demote previous user to student and clear headOf
      await User.findByIdAndUpdate(previousChairpersonId, {
        role: "student",
        headOf: null,
      });

      // 1b. Mark any existing active or pending appointment for this committee as revoked
      await AuthorizedEmail.updateMany(
        { committee: committee._id, status: { $in: ["active", "pending"] } },
        {
          status: "revoked",
          revokedAt: new Date(),
          revokedBy: req.user._id,
          notes: `Replaced by admin appointment of ${trimmedEmail}`,
        }
      );
    } else {
      // Clean up any stale pending appointment for this committee if candidate is different
      await AuthorizedEmail.updateMany(
        { committee: committee._id, email: { $ne: trimmedEmail }, status: "pending" },
        {
          status: "revoked",
          revokedAt: new Date(),
          revokedBy: req.user._id,
          notes: "Superseded by new appointment",
        }
      );
    }

    // -------------------------------------------------------------------------
    // STEP 2A: CANDIDATE IS AN EXISTING VERIFIED STUDENT
    // -------------------------------------------------------------------------
    if (isExistingVerifiedStudent) {
      // 2a. Update or create ClubMembership as Chairperson
      const membership = await ClubMembership.findOneAndUpdate(
        { user: candidateUser._id, committee: committee._id },
        {
          user: candidateUser._id,
          committee: committee._id,
          role: "chairperson",
          isChairperson: true,
          status: "active",
          joinedAt: new Date(),
          appointedBy: req.user._id,
        },
        { upsert: true, new: true }
      );

      // 2b. Update committee chairperson and head references
      committee.chairperson = candidateUser._id;
      committee.head = candidateUser._id;
      if (!committee.members.some((m) => String(m) === String(candidateUser._id))) {
        committee.members.push(candidateUser._id);
      }
      await committee.save();

      // 2c. Ensure committee is included in user's committees list
      await User.findByIdAndUpdate(candidateUser._id, {
        $addToSet: { committees: committee._id },
      });

      // 2d. Create or update AuthorizedEmail record as active
      // First revoke any previous record for this exact user/committee
      await AuthorizedEmail.updateMany(
        { committee: committee._id, status: { $in: ["active", "pending"] } },
        { status: "revoked", revokedAt: new Date(), revokedBy: req.user._id }
      );

      const appointment = await AuthorizedEmail.create({
        name: name.trim(),
        email: trimmedEmail,
        phone: phone ? phone.trim() : candidateUser.phone || "",
        year: Number(year) || candidateUser.year || 1,
        role: "chairperson",
        committee: committee._id,
        authorizedBy: req.user._id,
        user: candidateUser._id,
        status: "active",
        activatedAt: new Date(),
      });

      const populatedAppointment = await AuthorizedEmail.findById(appointment._id)
        .populate("committee", "name category")
        .populate("user", "name email phone year")
        .populate("authorizedBy", "name email");

      return res.status(201).json({
        success: true,
        status: "active",
        message: `Successfully appointed ${candidateUser.name} as Chairperson of ${committee.name}!`,
        appointment: populatedAppointment,
        membership,
      });
    }

    // -------------------------------------------------------------------------
    // STEP 2B: CANDIDATE IS NOT REGISTERED (OR PENDING OTP VERIFICATION)
    // -------------------------------------------------------------------------
    // Check if there is already an active or pending appointment for this committee
    await AuthorizedEmail.updateMany(
      { committee: committee._id, status: { $in: ["active", "pending"] } },
      {
        status: "revoked",
        revokedAt: new Date(),
        revokedBy: req.user._id,
        notes: `Replaced by pending appointment for ${trimmedEmail}`,
      }
    );

    // If committee had a previous chairperson, shift them to Core Member and clear references
    if (committee.chairperson) {
      const prevId = committee.chairperson;
      await ClubMembership.findOneAndUpdate(
        { user: prevId, committee: committee._id },
        { isChairperson: false, isCoreMember: true, role: "core_member", status: "active" },
        { upsert: true }
      );
      if (!committee.members.some((m) => String(m) === String(prevId))) {
        committee.members.push(prevId);
      }
      await User.findByIdAndUpdate(prevId, {
        role: "student",
        headOf: null,
      });
      committee.chairperson = null;
      committee.head = null;
      await committee.save();
    }

    // Create pending appointment record. DO NOT create fake user. DO NOT activate yet.
    const pendingAppointment = await AuthorizedEmail.create({
      name: name.trim(),
      email: trimmedEmail,
      phone: phone ? phone.trim() : "",
      year: Number(year) || 1,
      role: "chairperson",
      committee: committee._id,
      authorizedBy: req.user._id,
      user: null,
      status: "pending",
    });

    const populatedPending = await AuthorizedEmail.findById(pendingAppointment._id)
      .populate("committee", "name category")
      .populate("authorizedBy", "name email");

    return res.status(201).json({
      success: true,
      status: "pending",
      message: `Pending Chairperson appointment created for ${name.trim()} (${trimmedEmail}). When the student signs up and completes 6-digit email OTP verification, Chairperson privileges will automatically activate for ${committee.name}.`,
      appointment: populatedPending,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to process appointment", error: err.message });
  }
});

/**
 * @route   DELETE /api/appointments/chairpersons/:committeeId
 * @desc    Admin revokes active or pending Chairperson appointment for a committee
 * @access  Private (Admin only)
 */
router.delete("/chairpersons/:committeeId", protect, authorize("admin"), async (req, res) => {
  try {
    const { committeeId } = req.params;

    const committee = await Committee.findById(committeeId);
    if (!committee) {
      return res.status(404).json({ message: "Committee not found." });
    }

    const previousChairpersonId = committee.chairperson || committee.head;

    // 1. Mark all active and pending appointments for this committee as revoked
    await AuthorizedEmail.updateMany(
      { committee: committee._id, status: { $in: ["active", "pending"] } },
      {
        status: "revoked",
        revokedAt: new Date(),
        revokedBy: req.user._id,
        notes: "Revoked by College Administrator",
      }
    );

    // 2. Automatically shift revoked chairperson to Core Member in this committee
    if (previousChairpersonId) {
      await ClubMembership.findOneAndUpdate(
        { user: previousChairpersonId, committee: committee._id },
        { isChairperson: false, isCoreMember: true, role: "core_member", status: "active" },
        { upsert: true }
      );

      // Ensure user is retained in committee members list
      if (!committee.members.some((m) => String(m) === String(previousChairpersonId))) {
        committee.members.push(previousChairpersonId);
      }

      // Clear chairperson role and headOf on the User document so they shift to student/core_member
      await User.findByIdAndUpdate(previousChairpersonId, {
        role: "student",
        headOf: null,
        $addToSet: { committees: committee._id },
      });
    }

    // 3. Clear committee chairperson and head references
    committee.chairperson = null;
    committee.head = null;
    await committee.save();

    res.json({
      success: true,
      message: `Chairperson appointment for ${committee.name} has been revoked. The member has been automatically shifted to Core Member.`,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to revoke appointment", error: err.message });
  }
});

module.exports = router;
