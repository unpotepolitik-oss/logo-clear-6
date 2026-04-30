import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import AuthenticatedImage from "../components/AuthenticatedImage";
import BackButton from "../components/BackButton";
import { api, formatApiError } from "../lib/api";
import { ArrowRight, Plus } from "@phosphor-icons/react";

export default function Dashboard() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/generations");
        setItems(data);
      } catch (err) {
        setError(formatApiError(err));
      }
    })();
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-12 py-10">
        <div className="mb-6">
          <BackButton fallback="/" testId="dashboard-back-btn" />
        </div>
        <div className="flex items-end justify-between mb-10">
          <div>
            <p className="eyebrow">Historique</p>
            <h1 className="font-display text-4xl sm:text-5xl text-anthracite mt-3">
              Mes déclinaisons
            </h1>
            <p className="text-sm text-mutedink mt-3">
              Toutes vos séries, classées par date.
            </p>
          </div>
          <Link
            to="/studio"
            className="btn-primary"
            data-testid="dashboard-new-series-btn"
          >
            <Plus size={14} weight="bold" />
            Nouvelle série
          </Link>
        </div>

        {error && (
          <p className="text-sm text-destructive mb-6" data-testid="dashboard-error">
            {error}
          </p>
        )}

        {items === null && (
          <div className="py-20 flex justify-center">
            <div className="h-8 w-8 border-2 border-surfaceborder border-t-accentblue rounded-full animate-spin" />
          </div>
        )}

        {items && items.length === 0 && (
          <div className="card-sharp p-12 text-center" data-testid="dashboard-empty">
            <p className="font-display text-2xl text-anthracite">Aucune série pour le moment.</p>
            <p className="text-mutedink mt-3 text-sm max-w-md mx-auto">
              Lancez votre première production en quelques secondes. Vos rendus apparaîtront ici.
            </p>
            <Link
              to="/studio"
              className="btn-primary mt-8 inline-flex"
              data-testid="dashboard-cta-first"
            >
              Produire maintenant
              <ArrowRight size={14} weight="bold" />
            </Link>
          </div>
        )}

        {items && items.length > 0 && (
          <div className="card-sharp divide-y divide-surfaceborder" data-testid="dashboard-list">
            {items.map((g) => {
              const doneCount = g.variants.filter((v) => v.status === "done").length;
              const totalCount = g.variants.length || 5;
              return (
                <Link
                  key={g.id}
                  to={`/resultats/${g.id}`}
                  className="flex items-center gap-6 p-5 hover:bg-surfacelight/60 transition-colors group"
                  data-testid={`dashboard-item-${g.id}`}
                >
                  <div className="h-16 w-16 rounded-md overflow-hidden bg-surfacelight flex-shrink-0">
                    <AuthenticatedImage
                      storagePath={g.original_path}
                      alt={g.original_filename}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-anthracite truncate">
                      {g.original_filename}
                    </p>
                    <p className="text-xs text-mutedink mt-1">
                      {new Date(g.created_at).toLocaleString("fr-FR")}
                    </p>
                  </div>
                  <div className="hidden sm:block text-xs">
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full ${
                        doneCount === totalCount
                          ? "bg-accentblue/10 text-accentblue"
                          : doneCount > 0
                          ? "bg-amber-50 text-amber-700"
                          : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      {doneCount}/{totalCount} rendus
                    </span>
                  </div>
                  <ArrowRight
                    size={16}
                    weight="bold"
                    className="text-mutedink group-hover:text-anthracite group-hover:translate-x-1 transition-all"
                  />
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
