import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import BackButton from "../components/BackButton";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import {
  CheckCircle,
  ArrowRight,
  Phone,
  CreditCard,
  AppleLogo,
  GoogleLogo,
  Lock,
  ShoppingCart,
} from "@phosphor-icons/react";

const PROVIDER_META = {
  "orange-money": { label: "Orange Money", Icon: Phone },
  "mtn-money": { label: "MTN Money", Icon: Phone },
  "card": { label: "Carte bancaire", Icon: CreditCard },
  "apple-pay": { label: "Apple Pay", Icon: AppleLogo },
  "google-pay": { label: "Google Pay", Icon: GoogleLogo },
};

function PaymentButton({ provider, plan, disabled, onPaymentStart }) {
  const { Icon, label } = PROVIDER_META[provider] || {};
  const [loading, setLoading] = useState(false);

  const handle = async () => {
    setLoading(true);
    try {
      const { data } = await api.post(`/payments/${provider}/initiate`, {
        plan: plan.key,
      });
      if (data.configured) {
        if (data.checkout_url) {
          // GeniusPay refuses to load inside an iframe (X-Frame-Options:
          // SAMEORIGIN + CSP frame-ancestors 'self'). Try to break out of
          // any parent frame first (dev preview). If that is blocked by
          // cross-origin policy, fall back to a new tab so the browser
          // does not refuse the connection.
          try {
            if (window.top && window.top !== window.self) {
              window.top.location.href = data.checkout_url;
              return;
            }
          } catch (_) {
            /* cross-origin: cannot touch top, fall through */
          }
          const popup = window.open(data.checkout_url, "_blank", "noopener,noreferrer");
          if (!popup) {
            // Popup blocked → last resort same-window
            window.location.href = data.checkout_url;
            return;
          }
          // Notify parent so it starts polling the payment status. The
          // GeniusPay tab will eventually redirect itself to success_url,
          // but the original tab needs its own confirmation path. Also
          // remember the reference in localStorage so the GeniusPay tab
          // (after redirect to /pro?payment=success) can confirm the
          // payment from its own context.
          try {
            localStorage.setItem(
              "atelier_pending_payment",
              JSON.stringify({ reference: data.reference, started_at: Date.now() })
            );
          } catch (_) { /* storage disabled */ }
          if (onPaymentStart) onPaymentStart(data.reference);
        } else {
          toast.success(data.message || "Paiement initié.");
        }
      } else {
        toast.message(data.message || "Configuration en cours.");
      }
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handle}
      disabled={disabled || loading}
      className="w-full inline-flex items-center justify-between gap-2 border border-surfaceborder bg-white text-anthracite rounded-md px-4 py-2.5 text-xs font-medium transition-all hover:border-anthracite hover:-translate-y-0.5 disabled:opacity-60 disabled:cursor-not-allowed"
      data-testid={`pay-${provider}-${plan.key}`}
    >
      <span className="inline-flex items-center gap-2">
        {Icon && <Icon size={14} weight="bold" />}
        {label || provider}
      </span>
      <ArrowRight size={12} weight="bold" />
    </button>
  );
}

function PlanCard({ plan, providers, currentUser, onTrial, onPaymentStart }) {
  const isTrial = plan.key === "trial";
  const featured = plan.key === "standard";

  return (
    <div
      className={`card-sharp p-8 flex flex-col transition-transform duration-300 hover:-translate-y-1 ${
        featured ? "border-anthracite border-2 relative" : ""
      }`}
      data-testid={`plan-card-${plan.key}`}
    >
      {featured && (
        <span className="absolute -top-3 left-8 bg-accentblue text-white text-xs px-3 py-1 rounded-full">
          Recommandé
        </span>
      )}

      <p className="font-display font-bold text-2xl text-anthracite">{plan.name}</p>
      <div className="mt-6 flex items-end gap-2">
        <span className="font-display text-5xl text-anthracite">
          {plan.price_fcfa.toLocaleString("fr-FR")}
        </span>
        <span className="text-mutedink mb-2 text-sm">FCFA</span>
      </div>
      <p className="text-xs text-mutedink">
        {isTrial ? `gratuit pendant ${plan.duration_days} jours` : "par mois"}
      </p>

      <p className="mt-4 text-sm text-anthracite font-medium">{plan.modules}</p>

      <ul className="mt-6 space-y-3 text-sm text-anthracite/80 flex-1">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <CheckCircle size={16} weight="duotone" className="text-accentblue mt-0.5" />
            {f}
          </li>
        ))}
      </ul>

      <div className="mt-8 space-y-2">
        {isTrial ? (
          <button
            type="button"
            onClick={onTrial}
            disabled={!currentUser}
            className="btn-primary w-full disabled:opacity-60"
            data-testid="plan-trial-btn"
          >
            {currentUser ? "Activer l'essai gratuit" : "Connectez-vous pour activer"}
          </button>
        ) : (
          (plan.payments && plan.payments.length
            ? plan.payments
            : Object.keys(providers)
          ).map((p) => (
            <PaymentButton
              key={p}
              provider={p}
              plan={plan}
              disabled={!currentUser || !providers[p]}
              onPaymentStart={onPaymentStart}
            />
          ))
        )}
        {!isTrial && !currentUser && (
          <p className="text-[11px] text-mutedink text-center pt-2 inline-flex items-center justify-center gap-1 w-full">
            <Lock size={11} weight="bold" /> Connectez-vous pour souscrire
          </p>
        )}
      </div>
    </div>
  );
}

export default function Pro() {
  const { user, refreshUser } = useAuth();
  const [data, setData] = useState({ plans: [], providers: {} });
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingPayment, setPendingPayment] = useState(null); // { reference }
  const pollRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/plans");
        setData(data);
      } catch (err) {
        // silent — display defaults
      }
    })();
  }, []);

  // Stop the poller on unmount
  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    []
  );

  // Handle GeniusPay return redirect (?payment=success | ?payment=error)
  useEffect(() => {
    const status = searchParams.get("payment");
    if (!status) return;
    if (status === "success") {
      // Try to find the pending payment reference saved before redirect
      let ref = null;
      try {
        const raw = localStorage.getItem("atelier_pending_payment");
        if (raw) ref = JSON.parse(raw)?.reference;
      } catch (_) { /* ignore */ }

      (async () => {
        if (ref) {
          try {
            // In sandbox, this activates the plan locally. In production
            // it returns 403 (handled by the webhook instead) — that's OK.
            await api.post(`/payments/${ref}/confirm-sandbox`);
          } catch (_) { /* live env: webhook will handle it */ }
          try { localStorage.removeItem("atelier_pending_payment"); } catch (_) {}
        }
        toast.success("Paiement confirmé, votre abonnement est activé.");
        await refreshUser();
      })();
    } else if (status === "error") {
      try { localStorage.removeItem("atelier_pending_payment"); } catch (_) {}
      toast.error("Le paiement a échoué ou a été annulé. Vous pouvez réessayer.");
    }
    searchParams.delete("payment");
    setSearchParams(searchParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When the user clicks "Pay" we open GeniusPay in a new tab. The new tab
  // gets redirected to /pro?payment=success on its own, but THIS tab won't
  // know about it. We poll the payment status here so the original tab can
  // confirm + activate the plan even if the user closes the GeniusPay tab.
  const startPolling = (reference) => {
    setPendingPayment({ reference });
    if (pollRef.current) clearInterval(pollRef.current);
    const startedAt = Date.now();
    pollRef.current = setInterval(async () => {
      try {
        const { data: p } = await api.get(`/payments/${reference}/status`);
        if (p.status === "completed") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPendingPayment(null);
          toast.success("Paiement reçu, abonnement activé.");
          await refreshUser();
        } else if (["failed", "cancelled", "expired"].includes(p.status)) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPendingPayment(null);
          toast.error("Le paiement n'a pas abouti. Vous pouvez réessayer.");
        }
      } catch (_) {
        /* keep polling */
      }
      // Safety stop after 15 minutes
      if (Date.now() - startedAt > 15 * 60 * 1000) {
        clearInterval(pollRef.current);
        pollRef.current = null;
        setPendingPayment(null);
      }
    }, 4000);
  };

  const cancelPending = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    setPendingPayment(null);
  };

  const startTrial = async () => {
    try {
      await api.post("/subscriptions/start-trial");
      toast.success("Essai gratuit activé pendant 7 jours.");
      await refreshUser();
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const scrollToPlans = () => {
    document.getElementById("plans-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const trialPlan = data.plans.find((p) => p.key === "trial");
  const paidPlans = data.plans.filter((p) => p.key !== "trial");

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      <section className="relative bg-anthracite text-white overflow-hidden">
        <div className="grain" />
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20 relative">
          {user && (
            <div className="mb-6">
              <BackButton fallback="/" testId="pro-back-btn" label="Retour" />
            </div>
          )}
          <p className="eyebrow text-white/50">Abonnements</p>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl mt-4 max-w-3xl leading-tight">
            Choisissez votre formule.
            <span className="block text-accentblue italic">Paiement adapté à l'Afrique.</span>
          </h1>
          <p className="mt-6 max-w-xl text-white/60 text-sm leading-relaxed">
            Mobile Money, cartes bancaires, wallets digitaux : Genius Pay réunit tous les moyens de paiement compatibles. Démarrez aujourd'hui avec un essai gratuit.
          </p>

          <button
            type="button"
            onClick={scrollToPlans}
            className="mt-10 inline-flex items-center gap-3 bg-accentblue hover:bg-accentblue/90 text-white font-semibold text-base px-7 py-4 rounded-md shadow-xl transition-all hover:-translate-y-0.5"
            data-testid="hero-buy-subscription"
          >
            <ShoppingCart size={20} weight="bold" />
            Acheter un abonnement
            <ArrowRight size={16} weight="bold" />
          </button>
        </div>
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-accentblue/20 rounded-full blur-3xl" />
      </section>

      {/* Free trial banner */}
      {trialPlan && (
        <section className="bg-accentblue/5 border-b border-accentblue/20">
          <div className="max-w-7xl mx-auto px-6 lg:px-12 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <p className="font-display text-xl text-anthracite">
                Essai gratuit 7 jours
              </p>
              <p className="text-sm text-mutedink mt-1">
                Accès complet, limité à {trialPlan.image_limit} images générées. Aucune carte requise.
              </p>
            </div>
            <button
              type="button"
              onClick={startTrial}
              disabled={!user}
              className="btn-primary disabled:opacity-60"
              data-testid="trial-banner-btn"
            >
              {user ? "Activer maintenant" : "Connectez-vous pour activer"}
              <ArrowRight size={14} weight="bold" />
            </button>
          </div>
        </section>
      )}

      <section className="max-w-7xl mx-auto px-6 lg:px-12 py-16 w-full" id="plans-grid">
        <div className="grid md:grid-cols-3 gap-6">
          {paidPlans.map((p) => (
            <PlanCard
              key={p.key}
              plan={p}
              providers={data.providers}
              currentUser={user}
              onTrial={startTrial}
              onPaymentStart={startPolling}
            />
          ))}
        </div>

        <div className="mt-16 border-t border-surfaceborder pt-10">
          <p className="eyebrow text-center mb-4">Genius Pay — moyens de paiement</p>
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-mutedink">
            {Object.entries(data.providers).map(([k, label]) => {
              const Icon = PROVIDER_META[k]?.Icon;
              return (
                <span
                  key={k}
                  className="inline-flex items-center gap-2 border border-surfaceborder bg-white rounded-full px-4 py-2"
                >
                  {Icon && <Icon size={14} weight="bold" />}
                  {label}
                </span>
              );
            })}
          </div>
          <p className="text-center text-xs text-mutedink mt-6 max-w-2xl mx-auto">
            Tous les moyens de paiement sont disponibles immédiatement. Vous serez redirigé vers la page sécurisée Genius Pay pour finaliser l'abonnement.
          </p>
        </div>
      </section>

      <Footer />

      {/* Pending payment overlay — shown while we poll GeniusPay */}
      {pendingPayment && (
        <div
          className="fixed inset-0 z-50 bg-anthracite/60 backdrop-blur-sm flex items-center justify-center px-6"
          data-testid="payment-pending-overlay"
        >
          <div className="bg-white rounded-lg max-w-md w-full p-8 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-full bg-accentblue/10 flex items-center justify-center">
                <span className="block h-3 w-3 rounded-full bg-accentblue animate-pulse" />
              </div>
              <p className="font-display text-xl text-anthracite">
                Paiement en cours…
              </p>
            </div>
            <p className="text-sm text-mutedink leading-relaxed">
              Finalisez votre paiement dans l'onglet Genius Pay. Cette page
              détectera automatiquement la confirmation et activera votre
              abonnement.
            </p>
            <p className="mt-4 text-xs text-mutedink">
              Référence&nbsp;: <code className="text-anthracite">{pendingPayment.reference}</code>
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={cancelPending}
                className="btn-outline py-2 px-4 text-xs"
                data-testid="payment-pending-cancel"
              >
                Annuler le suivi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
