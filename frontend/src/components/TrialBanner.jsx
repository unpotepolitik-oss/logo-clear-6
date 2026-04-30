import { Link } from "react-router-dom";
import { Clock, ArrowRight, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";

const DISMISS_KEY = "atelier_trial_banner_dismissed_at";
const DISMISS_WINDOW_MS = 12 * 60 * 60 * 1000; // 12h

/**
 * Thin banner reminding the user that their free trial ends soon (< 48h).
 * - Only shows for logged-in users whose `trial_ends_at` is within 48h.
 * - Hides itself once the user dismissed it within the last 12h.
 * - Clicking the CTA deep-links to /pro#plans-grid.
 */
export default function TrialBanner() {
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const t = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (t && Date.now() - t < DISMISS_WINDOW_MS) setDismissed(true);
  }, []);

  if (!user || !user.trial_ends_at || dismissed) return null;

  const endsAt = new Date(user.trial_ends_at).getTime();
  const msLeft = endsAt - Date.now();
  if (msLeft <= 0 || msLeft > 48 * 60 * 60 * 1000) return null;

  const hoursLeft = Math.max(1, Math.round(msLeft / (60 * 60 * 1000)));

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setDismissed(true);
  };

  return (
    <div
      className="relative bg-accentblue text-white"
      data-testid="trial-banner"
      role="status"
    >
      <div className="max-w-7xl mx-auto px-5 lg:px-10 py-3 flex items-center gap-4">
        <Clock size={18} weight="bold" className="shrink-0" />
        <p className="text-sm flex-1">
          <span className="font-semibold">
            Votre essai gratuit se termine dans {hoursLeft}h.
          </span>{" "}
          <span className="hidden sm:inline opacity-90">
            Souscrivez dès maintenant pour conserver tous les modules.
          </span>
        </p>
        <Link
          to="/pro"
          className="inline-flex items-center gap-1.5 bg-white text-accentblue font-semibold text-xs px-3 py-2 rounded-md hover:bg-white/90 transition-colors"
          data-testid="trial-banner-cta"
        >
          Acheter
          <ArrowRight size={12} weight="bold" />
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Fermer"
          className="opacity-80 hover:opacity-100 transition-opacity"
          data-testid="trial-banner-dismiss"
        >
          <X size={16} weight="bold" />
        </button>
      </div>
    </div>
  );
}
