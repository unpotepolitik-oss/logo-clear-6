import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = params.get("next") || "/studio";

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    const res = await login(email, password);
    setSubmitting(false);
    if (res.ok) {
      toast.success("Connexion réussie");
      navigate(nextPath);
    } else {
      setError(res.error);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      <div className="hidden lg:flex lg:w-1/2 bg-anthracite text-white p-16 flex-col justify-between relative overflow-hidden">
        <Link to="/" className="flex items-center gap-2 group" data-testid="login-logo-link">
          <div className="h-7 w-7 bg-white rounded-sm flex items-center justify-center">
            <div className="h-2.5 w-2.5 bg-accentblue rounded-[2px] transition-transform duration-300 group-hover:rotate-45" />
          </div>
          <span className="font-display font-bold">Atelier Visuel</span>
        </Link>
        <div>
          <h2 className="font-display text-4xl leading-tight">
            Votre studio<br />photo, en ligne.
          </h2>
          <p className="mt-6 text-white/60 max-w-md text-sm leading-relaxed">
            Reprenez le contrôle de votre catalogue. Une image en entrée, quatre déclinaisons prêtes à publier.
          </p>
        </div>
        <p className="text-xs text-white/40">
          &copy; {new Date().getFullYear()} Atelier Visuel. Tous droits réservés.
        </p>
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-accentblue/30 rounded-full blur-3xl" />
      </div>

      <div className="flex-1 flex items-center justify-center px-6 lg:px-16 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" className="lg:hidden flex items-center gap-2 mb-12">
            <div className="h-7 w-7 bg-anthracite rounded-sm flex items-center justify-center">
              <div className="h-2.5 w-2.5 bg-accentblue rounded-[2px]" />
            </div>
            <span className="font-display font-bold">Atelier Visuel</span>
          </Link>
          <p className="eyebrow">Connexion</p>
          <h1 className="font-display text-4xl mt-3 text-anthracite">
            Heureux de vous revoir.
          </h1>
          <p className="text-sm text-mutedink mt-3">
            Accédez à vos productions et lancez vos nouvelles séries.
          </p>

          <form onSubmit={onSubmit} className="mt-10 flex flex-col gap-5" data-testid="login-form">
            <div>
              <label className="text-xs uppercase tracking-wide text-mutedink font-medium">
                Adresse email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2 w-full rounded-md border border-surfaceborder px-4 py-3 text-sm outline-none focus:border-accentblue transition-colors"
                placeholder="vous@exemple.com"
                data-testid="login-email-input"
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wide text-mutedink font-medium">
                Mot de passe
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 w-full rounded-md border border-surfaceborder px-4 py-3 text-sm outline-none focus:border-accentblue transition-colors"
                placeholder="Au moins 6 caractères"
                data-testid="login-password-input"
              />
            </div>
            {error && (
              <p className="text-sm text-destructive" data-testid="login-error">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary disabled:opacity-60 mt-2"
              data-testid="login-submit-btn"
            >
              {submitting ? "Connexion en cours…" : "Se connecter"}
            </button>
          </form>

          <p className="mt-8 text-sm text-mutedink">
            Pas encore de compte ?{" "}
            <Link
              to="/inscription"
              className="text-anthracite font-medium underline-offset-4 hover:underline"
              data-testid="login-to-register"
            >
              Créer mon accès
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
