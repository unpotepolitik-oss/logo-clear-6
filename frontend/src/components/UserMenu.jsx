import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { UserCircle, SignOut, Gear, IdentificationBadge } from "@phosphor-icons/react";
import { useAuth } from "../contexts/AuthContext";

/**
 * User avatar button with a dropdown showing the user's name, email,
 * plan status, and a logout action. Replaces the long email chip in the
 * header for a cleaner, premium look.
 */
export default function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  // Close on outside click
  useEffect(() => {
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const initials = (user?.name || user?.email || "?")
    .split(/\s|@/)[0]
    .slice(0, 2)
    .toUpperCase();

  const planLabel =
    user?.plan === "trial"
      ? "Essai gratuit"
      : user?.plan
      ? user.plan.charAt(0).toUpperCase() + user.plan.slice(1)
      : "Gratuit";

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate("/");
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="h-9 w-9 rounded-full bg-anthracite text-white text-xs font-medium flex items-center justify-center hover:bg-ink transition-colors"
        data-testid="user-menu-trigger"
        aria-label="Compte"
      >
        {initials}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-64 rounded-lg border border-surfaceborder bg-white shadow-xl overflow-hidden z-50 animate-fade-up"
          data-testid="user-menu-panel"
        >
          <div className="p-4 border-b border-surfaceborder">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-anthracite text-white flex items-center justify-center text-sm">
                <UserCircle size={20} weight="duotone" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-anthracite truncate">
                  {user?.name || "Utilisateur"}
                </p>
                <p className="text-xs text-mutedink truncate">{user?.email}</p>
              </div>
            </div>
            <div className="mt-3 inline-flex items-center gap-2 bg-accentblue/10 text-accentblue text-[10px] uppercase tracking-[0.18em] px-2 py-1 rounded-full">
              <IdentificationBadge size={12} weight="bold" />
              {planLabel}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate("/tableau-de-bord");
            }}
            className="w-full text-left px-4 py-3 text-sm text-anthracite hover:bg-surfacelight transition-colors flex items-center gap-3"
            data-testid="user-menu-dashboard"
          >
            <Gear size={14} weight="bold" />
            Mes déclinaisons
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full text-left px-4 py-3 text-sm text-destructive hover:bg-surfacelight transition-colors flex items-center gap-3 border-t border-surfaceborder"
            data-testid="user-menu-logout"
          >
            <SignOut size={14} weight="bold" />
            Déconnexion
          </button>
        </div>
      )}
    </div>
  );
}
