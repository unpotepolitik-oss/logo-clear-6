import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import UserMenu from "./UserMenu";
import TrialBanner from "./TrialBanner";

/**
 * Main application header.
 * - Left: branded logo (custom artwork + wordmark).
 * - Center: section navigation.
 * - Right: subscription icon + user avatar menu (replaces old email/logout chips).
 */
export default function Navbar() {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-surfaceborder bg-white/80 backdrop-blur-md">
      <TrialBanner />
      <div className="max-w-7xl mx-auto flex items-center justify-between px-5 lg:px-10 h-16">
        <Link
          to="/"
          className="flex items-center gap-2 group"
          data-testid="nav-logo"
        >
          <img
            src="/assets/brand/logo.png"
            alt="Atelier Visuel"
            className="h-9 w-auto select-none"
            draggable="false"
          />
          <span className="font-display text-lg font-bold tracking-tight text-anthracite hidden sm:inline">
            Atelier Visuel
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm">
          {user ? (
            <>
              <NavLink
                to="/studio"
                className={({ isActive }) =>
                  `transition-colors ${isActive ? "text-anthracite font-medium" : "text-mutedink hover:text-anthracite"}`
                }
                data-testid="nav-studio"
                end
              >
                Modules
              </NavLink>
              <NavLink
                to="/atelier/filigranes"
                className={({ isActive }) =>
                  `transition-colors ${isActive ? "text-anthracite font-medium" : "text-mutedink hover:text-anthracite"}`
                }
                data-testid="nav-watermarks"
              >
                Filigranes
              </NavLink>
              <NavLink
                to="/tableau-de-bord"
                className={({ isActive }) =>
                  `transition-colors ${isActive ? "text-anthracite font-medium" : "text-mutedink hover:text-anthracite"}`
                }
                data-testid="nav-dashboard"
              >
                Mes déclinaisons
              </NavLink>
            </>
          ) : (
            <>
              <Link
                to="/#services"
                className="text-mutedink hover:text-anthracite transition-colors"
                data-testid="nav-modules-public"
              >
                Modules
              </Link>
              <Link
                to="/pro"
                className="text-mutedink hover:text-anthracite transition-colors"
                data-testid="nav-pro-public"
              >
                Abonnement
              </Link>
            </>
          )}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link
                to="/pro"
                className="hidden sm:inline-flex items-center gap-2 bg-accentblue hover:bg-accentblue/90 text-white text-[13px] font-semibold px-4 py-2.5 rounded-md transition-all hover:-translate-y-0.5 shadow-sm"
                data-testid="nav-buy-subscription"
              >
                Acheter un abonnement
              </Link>
              <Link
                to="/pro"
                className="sm:hidden inline-flex items-center justify-center bg-accentblue hover:bg-accentblue/90 text-white text-xs font-semibold px-3 py-2 rounded-md"
                data-testid="nav-buy-subscription-mobile"
                aria-label="Acheter un abonnement"
              >
                Abo.
              </Link>
              <UserMenu />
            </>
          ) : (
            <>
              <Link
                to="/connexion"
                className="text-sm text-mutedink hover:text-anthracite transition-colors"
                data-testid="nav-login-link"
              >
                Connexion
              </Link>
              <Link
                to="/inscription"
                className="btn-dark py-2 px-4 text-xs"
                data-testid="nav-signup-btn"
              >
                Commencer
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
