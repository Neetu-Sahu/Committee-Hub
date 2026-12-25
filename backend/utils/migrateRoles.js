require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Committee = require("../models/Committee");
const Event = require("../models/Event");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");

/**
 * Non-destructive migration script:
 * Migrates existing legacy users, committee assignments, and event coordinators
 * into the new multi-club architecture (ClubMembership & EventCoordinatorAssignment).
 * Preserves all users, passwords, and assignments.
 */
async function migrate() {
  await connectDB();
  console.log("Starting Non-Destructive Multi-Club & Role Architecture Migration...");

  // 1. Process all existing committees
  const committees = await Committee.find({});
  console.log(`Found ${committees.length} committees to audit.`);

  for (const comm of committees) {
    // 1.1 Chairperson Migration
    const chairId = comm.chairperson || comm.head;
    if (chairId) {
      const chairUser = await User.findById(chairId);
      if (chairUser) {
        await ClubMembership.findOneAndUpdate(
          { user: chairUser._id, committee: comm._id },
          {
            user: chairUser._id,
            committee: comm._id,
            role: "chairperson",
            isChairperson: true,
            isCoreMember: true,
            status: "active",
          },
          { upsert: true, new: true }
        );
        console.log(`[Chairperson] Created/Verified membership for ${chairUser.email} in ${comm.name}`);
      }
    }

    // 1.2 Coordinators Migration
    for (const coordId of comm.coordinators || []) {
      const coordUser = await User.findById(coordId);
      if (coordUser) {
        await ClubMembership.findOneAndUpdate(
          { user: coordUser._id, committee: comm._id },
          {
            user: coordUser._id,
            committee: comm._id,
            role: "core_member",
            isCoreMember: true,
            status: "active",
          },
          { upsert: true, new: true }
        );
        console.log(`[Coordinator -> Core Member] Created/Verified membership for ${coordUser.email} in ${comm.name}`);
      }
    }

    // 1.3 General Members Migration
    for (const memberId of comm.members || []) {
      const isChair = String(memberId) === String(comm.chairperson) || String(memberId) === String(comm.head);
      const isCoord = (comm.coordinators || []).some((c) => String(c) === String(memberId));
      if (!isChair && !isCoord) {
        const memberUser = await User.findById(memberId);
        if (memberUser) {
          await ClubMembership.findOneAndUpdate(
            { user: memberUser._id, committee: comm._id },
            {
              user: memberUser._id,
              committee: comm._id,
              role: "member",
              isCoreMember: false,
              status: "active",
            },
            { upsert: true, new: true }
          );
          console.log(`[Member] Created/Verified membership for ${memberUser.email} in ${comm.name}`);
        }
      }
    }
  }

  // 2. Process all existing events to create EventCoordinatorAssignments
  const events = await Event.find({});
  console.log(`Found ${events.length} events to audit for coordinator assignments.`);

  for (const ev of events) {
    if (ev.assignedCoordinator) {
      const coordUser = await User.findById(ev.assignedCoordinator);
      if (coordUser) {
        await EventCoordinatorAssignment.findOneAndUpdate(
          { event: ev._id, user: coordUser._id },
          {
            event: ev._id,
            user: coordUser._id,
            committee: ev.committee,
            assignedBy: ev.createdBy || coordUser._id,
            status: "active",
          },
          { upsert: true, new: true }
        );
        console.log(`[Event Coordinator] Verified assignment of ${coordUser.email} for event "${ev.title}"`);
      }
    }
  }

  // 3. Update User status & ensure valid global roles
  const users = await User.find({});
  for (const u of users) {
    let updated = false;
    if (!u.status) {
      u.status = "active";
      updated = true;
    }
    if (u.isVerified === undefined) {
      u.isVerified = true;
      updated = true;
    }
    // Clear invalid headOf on non-chairperson users
    if (u.headOf) {
      const isActuallyHead = await Committee.exists({
        _id: u.headOf,
        $or: [{ chairperson: u._id }, { head: u._id }],
      });
      if (!isActuallyHead) {
        console.log(`[Sanitize] Clearing invalid headOf on non-chairperson user: ${u.email}`);
        u.headOf = null;
        updated = true;
      }
    }
    if (updated) await u.save();
  }

  console.log("\n✅ Migration finished successfully! All legacy records converted non-destructively.\n");
}

if (require.main === module) {
  migrate()
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Migration error:", err);
      await mongoose.disconnect();
      process.exit(1);
    });
}

module.exports = migrate;
