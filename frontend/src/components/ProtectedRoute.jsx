import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

/**
 * Guards routes that require an authenticated user.
 * - While auth state is loading → spinner.
 * - When the user is anonymous → redirect to /connexion with `?next=` so the
 *   user lands back on the original page after login.
 */
export default function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();

  if (user === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="h-8 w-8 border-2 border-surfaceborder border-t-accentblue rounded-full animate-spin" />
      </div>
    );
  }

  if (user === null) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/connexion?next=${next}`} replace />;
  }

  return children;
}
