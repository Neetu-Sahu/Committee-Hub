/**
 * Clean & Minimal Demo Seed Script for CampusHub:
 * Loads concise, high-impact sample data without database clutter:
 * - 3 Official Clubs: Equinox Club (Technical), Tyro Club (Cultural), Robotrox Club (Robotics)
 * - 1 Distinct User per Role for easy presentation testing
 * - 2 Sample Notices, 2 Sample Events, 1 Winner, 1 Task, 1 Meeting, 1 Facility Issue, 1 Suggestion
 */
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Committee = require("../models/Committee");
const Notice = require("../models/Notice");
const Event = require("../models/Event");
const Winner = require("../models/Winner");
const Task = require("../models/Task");
const JoinRequest = require("../models/JoinRequest");
const Meeting = require("../models/Meeting");
const FacilityIssue = require("../models/FacilityIssue");
const Suggestion = require("../models/Suggestion");
const ClubMembership = require("../models/ClubMembership");
const EventCoordinatorAssignment = require("../models/EventCoordinatorAssignment");

async function seed() {
  await connectDB();
  console.log("Clearing previous data from database...");
  await Promise.all([
    User.deleteMany({}),
    Committee.deleteMany({}),
    Notice.deleteMany({}),
    Event.deleteMany({}),
    Winner.deleteMany({}),
    Task.deleteMany({}),
    JoinRequest.deleteMany({}),
    Meeting.deleteMany({}),
    FacilityIssue.deleteMany({}),
    Suggestion.deleteMany({}),
    ClubMembership.deleteMany({}),
    EventCoordinatorAssignment.deleteMany({}),
  ]);

  console.log("Creating concise sample users...");

  // 1. System Admin
  const admin = await User.create({
    name: "System Admin",
    email: "admin@srmscet.ac.in",
    password: "admin123",
    role: "admin",
  });

  // 2. Committee Chairperson (Equinox Club)
  const chair = await User.create({
    name: "Neetu Sahu",
    email: "neetu@srmscet.ac.in",
    password: "chair123",
    role: "chairperson",
    branch: "CSE",
    year: 4,
  });

  // 3. Committee Coordinator (Equinox Club)
  const coord = await User.create({
    name: "Sania Khan",
    email: "sania@srmscet.ac.in",
    password: "coord123",
    role: "coordinator",
    branch: "CSE",
    year: 3,
  });

  // 4. Committee Member (Equinox Club)
  const member = await User.create({
    name: "Rahul Verma",
    email: "rahul@srmscet.ac.in",
    password: "member123",
    role: "member",
    branch: "CSE",
    year: 2,
  });

  // 5. Student / Fresher (Testing recommendations & applications)
  const student = await User.create({
    name: "Ishika Jain",
    email: "ishika@srmscet.ac.in",
    password: "student123",
    role: "student",
    branch: "CSE",
    year: 1,
    interests: ["coding", "ai", "hackathon", "robotics"],
    skills: ["python", "react"],
    onboardingComplete: true,
  });

  // 6. Hall of Fame Achiever
  const achiever = await User.create({
    name: "Tom Charles",
    email: "tom.charles@srmscet.ac.in",
    password: "student123",
    role: "student",
    branch: "CSE",
    year: 3,
    onboardingComplete: true,
  });

  console.log("Creating 3 focused college committees...");

  // CLUB 1: Equinox Club (Technical)
  const equinoxClub = await Committee.create({
    name: "Equinox Club",
    category: "technical",
    description: "Premier Computer Science society organizing hackathons, open-source workshops, AI/ML masterclasses, and programming competitions.",
    tags: ["coding", "ai", "hackathon", "web development", "technical"],
    chairperson: chair._id,
    head: chair._id,
    coordinators: [coord._id],
    members: [chair._id, coord._id, member._id],
  });

  // Link committee back to users
  await User.updateMany(
    { _id: { $in: [chair._id, coord._id, member._id] } },
    { assignedCommittee: equinoxClub._id, headOf: equinoxClub._id, committees: [equinoxClub._id] }
  );

  // Multi-Club Architecture: Create official ClubMembership records
  await ClubMembership.create([
    {
      user: chair._id,
      committee: equinoxClub._id,
      role: "chairperson",
      isChairperson: true,
      isCoreMember: true,
      status: "active",
    },
    {
      user: coord._id,
      committee: equinoxClub._id,
      role: "core_member",
      isCoreMember: true,
      status: "active",
    },
    {
      user: member._id,
      committee: equinoxClub._id,
      role: "member",
      isCoreMember: false,
      status: "active",
    },
  ]);

  // CLUB 2: Tyro Club (Cultural & Apex Fest)
  const tyroClub = await Committee.create({
    name: "Tyro Club",
    category: "cultural",
    description: "The apex fest and cultural committee managing college mega fests, celebrity concerts, stage arts, music, and annual celebrations.",
    tags: ["fest", "cultural", "event management", "dance", "music", "leadership"],
    chairperson: null,
    coordinators: [],
    members: [],
  });

  // CLUB 3: Robotrox Club (Robotics & Hardware)
  const robotroxClub = await Committee.create({
    name: "Robotrox Club",
    category: "technical",
    description: "The robotics and embedded engineering club focusing on autonomous bot navigation, RoboWars, IoT sensors, and Arduino hardware.",
    tags: ["robotics", "arduino", "hardware", "iot", "robowars"],
    chairperson: null,
    coordinators: [],
    members: [],
  });

  console.log("Creating sample notices, events, and records...");

  // Notice 1: Equinox Club (Pinned)
  await Notice.create({
    committee: equinoxClub._id,
    title: "HackEquinox 2026: Problem Statements & API Keys Released",
    content: "All registered 24-hour hackathon teams can now access challenge themes and API endpoints in Lab 2.",
    createdBy: chair._id,
    pinned: true,
  });

  // Notice 2: Tyro Club
  await Notice.create({
    committee: tyroClub._id,
    title: "Zest 2026 Cultural Fest: Core Committee Registrations",
    content: "Registrations are open for sound management, stage decor, and guest artist coordination teams.",
    createdBy: admin._id,
  });

  // Event 1: Equinox Hackathon
  const hackEquinoxEvent = await Event.create({
    committee: equinoxClub._id,
    title: "HackEquinox: 24-Hour National Hackathon",
    description: "Compete in AI, web engineering, and smart hardware tracks to build innovative solutions for campus and society.",
    date: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    venue: "CSE Department Seminar Hall & Lab 2",
    assignedCoordinator: coord._id,
    createdBy: chair._id,
  });

  // Multi-Club Architecture: Create official EventCoordinatorAssignment record
  await EventCoordinatorAssignment.create({
    event: hackEquinoxEvent._id,
    user: coord._id,
    committee: equinoxClub._id,
    assignedBy: chair._id,
    status: "active",
  });

  // Event 2: Robotrox RoboWars
  await Event.create({
    committee: robotroxClub._id,
    title: "RoboClash: Combat Robot Challenge",
    description: "Custom combat battle bots compete in an enclosed steel arena with autonomous obstacle rounds.",
    date: new Date(Date.now() + 18 * 24 * 60 * 60 * 1000),
    venue: "Indoor Sports Complex Arena",
    createdBy: admin._id,
  });

  // Hall of Fame Winner
  await Winner.create({
    committee: equinoxClub._id,
    student: achiever._id,
    studentName: "Tom Charles",
    achievement: "1st Prize - Smart India Hackathon (SIH) 2026",
    year: 2026,
    createdBy: chair._id,
  });

  // Task raised by Chairperson to Admin
  await Task.create({
    committee: equinoxClub._id,
    title: "Configure Android SDK & Virtualization on Lab 2 Workstations",
    description: "Equinox Club requires Android SDK and hardware virtualization (VT-x) enabled on 60 systems for the hackathon.",
    urgency: "high",
    assignedBy: chair._id,
    dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    status: "in_progress",
    resolutionNotes: "IT network administrators assigned to apply configuration image to Lab 2.",
    resolvedBy: admin._id,
  });

  // Meeting scheduled by Admin
  await Meeting.create({
    title: "Annual Fest & Technical Societies Scheduling Alignment",
    agenda: "Review calendar to ensure zero date clashes between HackEquinox and Zest 2026 cultural celebrations.",
    date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    time: "03:30 PM",
    venue: "Main Administrative Board Room",
    meetingLink: "https://meet.google.com/srm-fest-align",
    targetCommittee: null, // Institute-wide
    createdBy: admin._id,
    status: "scheduled",
  });

  // Facility Issue reported by student / chairperson
  await FacilityIssue.create({
    title: "Lab 2 Overhead Projector HDMI input flickering",
    facility: "Computer Labs",
    location: "CS Block, Lab 2, Main Screen",
    description: "HDMI signal drops intermittently when connecting participant laptops.",
    urgency: "high",
    committee: techComm._id,
    reportedBy: student._id,
    status: "open",
  });

  // Suggestion proposed by student
  await Suggestion.create({
    student: student._id,
    title: "Campus Photography & Media Production Society",
    category: "new_committee",
    description: "A student-run creative society for event photography, video editing, drone cinematography, and social media coverage.",
    status: "pending",
  });

  console.log("\n==========================================================================");
  console.log("SEED COMPLETED: Clean & Compact Sample Data Loaded Successfully");
  console.log("==========================================================================");
  console.log("1. System Admin:      admin@srmscet.ac.in      / admin123");
  console.log("2. Equinox Chair:     neetu@srmscet.ac.in      / chair123  (Chairperson)");
  console.log("3. Equinox Coord:     sania@srmscet.ac.in      / coord123  (Coordinator)");
  console.log("4. Equinox Member:    rahul@srmscet.ac.in      / member123 (Member)");
  console.log("5. Student / Fresher: ishika@srmscet.ac.in     / student123 (Student)");
  console.log("6. Top Achiever:      tom.charles@srmscet.ac.in/ student123 (Hall of Fame)");
  console.log("==========================================================================\n");

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed error:", err.message);
  process.exit(1);
});
