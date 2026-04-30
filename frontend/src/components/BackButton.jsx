import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "@phosphor-icons/react";

/**
 * Lightweight back-navigation button used on every workflow page.
 * Falls back to a sensible route when there is no browser history
 * (e.g. user opened the page directly in a new tab).
 */
export default function BackButton({ fallback = "/", label = "Retour", testId = "back-btn" }) {
  const navigate = useNavigate();

  const handleClick = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallback);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center gap-2 text-sm text-mutedink hover:text-anthracite transition-colors group"
      data-testid={testId}
    >
      <ArrowLeft
        size={14}
        weight="bold"
        className="transition-transform duration-300 group-hover:-translate-x-0.5"
      />
      {label}
    </button>
  );
}
