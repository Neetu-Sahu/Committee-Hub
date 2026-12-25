import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="page-loading">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;

  const isStudentRole = user.role === "student" || user.role === "fresher";

  // Freshers/Students who haven't completed onboarding get routed there first
  if (
    isStudentRole &&
    !user.onboardingComplete &&
    location.pathname !== "/onboarding"
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  // Any non-student (Admin, Chairperson, Coordinator) or student who ALREADY completed onboarding
  // must NEVER see /onboarding:
  if (location.pathname === "/onboarding") {
    if (!isStudentRole || user.onboardingComplete) {
      return <Navigate to={user.role === "admin" || user.role === "faculty_advisor" ? "/admin" : "/dashboard"} replace />;
    }
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
