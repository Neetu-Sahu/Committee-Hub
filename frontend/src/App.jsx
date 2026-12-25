import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";

import Login from "./pages/Login";
import Register from "./pages/Register";
import Onboarding from "./pages/Onboarding";
import Dashboard from "./pages/Dashboard";
import Committees from "./pages/Committees";
import CommitteeProfile from "./pages/CommitteeProfile";
import Winners from "./pages/Winners";
import CreateNotice from "./pages/CreateNotice";
import CreateEvent from "./pages/CreateEvent";
import AdminDashboard from "./pages/AdminDashboard";
import TasksPage from "./pages/TasksPage";
import MyApplications from "./pages/MyApplications";

function Shell({ children }) {
  return (
    <>
      <Navbar />
      <main>{children}</main>
    </>
  );
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">Loading...</div>;
  return <Navigate to={user ? "/dashboard" : "/login"} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute>
                <Shell>
                  <Onboarding />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Shell>
                  <Dashboard />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/committees"
            element={
              <ProtectedRoute>
                <Shell>
                  <Committees />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/committees/:id"
            element={
              <ProtectedRoute>
                <Shell>
                  <CommitteeProfile />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks"
            element={
              <ProtectedRoute>
                <Shell>
                  <TasksPage />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-applications"
            element={
              <ProtectedRoute>
                <Shell>
                  <MyApplications />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/winners"
            element={
              <ProtectedRoute>
                <Shell>
                  <Winners />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage/notice"
            element={
              <ProtectedRoute roles={["chairperson", "coordinator", "committee_head"]}>
                <Shell>
                  <CreateNotice />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage/event"
            element={
              <ProtectedRoute roles={["chairperson", "committee_head"]}>
                <Shell>
                  <CreateEvent />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={["admin", "faculty_advisor"]}>
                <Shell>
                  <AdminDashboard />
                </Shell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/analytics"
            element={<Navigate to="/admin" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
