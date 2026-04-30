import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = params.get("next") || "/studio";

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    const res = await register(name, email, password);
    setSubmitting(false);
    if (res.ok) {
      toast.success("Compte créé. Bienvenue.");
      navigate(nextPath);
    } else {
      setError(res.error);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      <div className="hidden lg:flex lg:w-1/2 bg-anthracite text-white p-16 flex-col justify-between relative overflow-hidden">
        <Link to="/" className="flex items-center gap-2 group" data-testid="register-logo-link">
          <div className="h-7 w-7 bg-white rounded-sm flex items-center justify-center">
            <div className="h-2.5 w-2.5 bg-accentblue rounded-[2px] transition-transform duration-300 group-hover:rotate-45" />
          </div>
          <span className="font-display font-bold">Atelier Visuel</span>
        </Link>
        <div>
          <p className="eyebrow text-white/50">Inscription</p>
          <h2 className="font-display text-4xl leading-tight mt-4">
            Trois productions offertes.
          </h2>
          <p className="mt-6 text-white/60 max-w-md text-sm leading-relaxed">
            Créez votre compte, déposez une première image et recevez vos déclinaisons en quelques instants.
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
          <p className="eyebrow">Créer un compte</p>
          <h1 className="font-display text-4xl mt-3 text-anthracite">
            Votre studio démarre ici.
          </h1>
          <p className="text-sm text-mutedink mt-3">
            Aucune carte requise. Vous pouvez publier dès votre première série.
          </p>

          <form onSubmit={onSubmit} className="mt-10 flex flex-col gap-5" data-testid="register-form">
            <div>
              <label className="text-xs uppercase tracking-wide text-mutedink font-medium">
                Nom
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full rounded-md border border-surfaceborder px-4 py-3 text-sm outline-none focus:border-accentblue transition-colors"
                placeholder="Votre nom"
                data-testid="register-name-input"
              />
            </div>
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
                data-testid="register-email-input"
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
                data-testid="register-password-input"
              />
            </div>
            {error && (
              <p className="text-sm text-destructive" data-testid="register-error">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary disabled:opacity-60 mt-2"
              data-testid="register-submit-btn"
            >
              {submitting ? "Création en cours…" : "Créer mon compte"}
            </button>
          </form>

          <p className="mt-8 text-sm text-mutedink">
            Déjà inscrit ?{" "}
            <Link
              to="/connexion"
              className="text-anthracite font-medium underline-offset-4 hover:underline"
              data-testid="register-to-login"
            >
              Se connecter
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
