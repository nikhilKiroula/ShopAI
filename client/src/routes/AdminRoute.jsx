import { Navigate } from "react-router-dom";

import { useAuth } from "@/context";
import ROUTES from "@/constants/routes";

const AdminRoute = ({ children }) => {
  const { user, isLoading } = useAuth();

  // Wait for the server to confirm the session. Without this, a stale user
  // from localStorage could flash the admin UI before the check finishes.
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-600">Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }

  if (user.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default AdminRoute;
