import { useEffect, useState } from "react";
import { api } from "../lib/api";

/**
 * Loads an authenticated image from the backend as a blob URL.
 * Falls back to a subtle shimmer while loading.
 */
export default function AuthenticatedImage({ storagePath, alt, className, testId }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let revoke = null;
    let cancelled = false;

    if (!storagePath) {
      setSrc(null);
      return;
    }

    (async () => {
      try {
        setError(false);
        setSrc(null);
        const res = await api.get(`/files/${storagePath}`, {
          responseType: "blob",
        });
        if (cancelled) return;
        const url = URL.createObjectURL(res.data);
        revoke = url;
        setSrc(url);
      } catch {
        if (!cancelled) setError(true);
      }
    })();

    return () => {
      cancelled = true;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [storagePath]);

  if (error) {
    return (
      <div
        className={`flex items-center justify-center bg-surfacelight text-mutedink text-sm ${className || ""}`}
        data-testid={testId ? `${testId}-error` : undefined}
      >
        Aperçu indisponible
      </div>
    );
  }
  if (!src) {
    return (
      <div
        className={`shimmer-bg ${className || ""}`}
        data-testid={testId ? `${testId}-loading` : undefined}
      />
    );
  }
  return (
    <img
      src={src}
      alt={alt || ""}
      className={className}
      data-testid={testId}
    />
  );
}
