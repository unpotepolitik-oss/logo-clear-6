import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "@phosphor-icons/react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { useAuth } from "../contexts/AuthContext";

/**
 * Each module has its own dedicated illustration shipped under
 * /public/assets/modules. The image MUST never be reused across modules.
 */
const SERVICES = [
  {
    key: "realistic_mannequin",
    title: "Mannequin réaliste",
    subtitle: "Présentation portée",
    description:
      "Visualisez votre produit sur un mannequin réaliste et voyez-le prendre vie.",
    image: "/assets/modules/mannequin-realite.jpg?v=3",
    featured: true,
  },
  {
    key: "ghost_mannequin",
    title: "Mannequin fantôme",
    subtitle: "Mannequin invisible 3D",
    description:
      "Présentez vos vêtements avec un effet 3D invisible, idéal pour vos catalogues.",
    image: "/assets/modules/mannequin-fantome.jpg?v=3",
  },
  {
    key: "lifestyle",
    title: "Mise en scène lifestyle",
    subtitle: "Décor narratif",
    description:
      "Créez des images lifestyle saisissantes qui racontent une histoire.",
    image: "/assets/modules/lifestyle.jpg?v=3",
  },
  {
    key: "recolor",
    title: "Recolorisation",
    subtitle: "Changement de teinte",
    description:
      "Changez la couleur de votre produit, totalement ou partiellement.",
    image: "/assets/modules/recolorisation.jpg?v=3",
  },
  {
    key: "enhancement",
    title: "Embellissement produit",
    subtitle: "Qualité studio",
    description:
      "Obtenez une image de votre produit soignée et professionnelle.",
    image: "/assets/modules/embellissement.jpg?v=3",
  },
];

function ServiceCard({ service, onSelect, index, featured }) {
  return (
    <article
      className={`card-sharp overflow-hidden flex flex-col group cursor-pointer transition-transform duration-300 hover:-translate-y-1 ${
        featured ? "lg:flex-row" : ""
      }`}
      onClick={() => onSelect(service.key)}
      data-testid={`service-card-${service.key}`}
    >
      <div
        className={`relative bg-surfacelight ${
          featured ? "lg:w-3/5" : ""
        }`}
      >
        <img
          src={service.image}
          alt={service.title}
          className={`w-full object-cover transition-transform duration-700 group-hover:scale-[1.02] ${
            featured
              ? "aspect-[4/3] lg:aspect-auto lg:h-full"
              : "aspect-[4/3]"
          }`}
          loading="lazy"
          data-testid={`service-image-${service.key}`}
        />
        {featured && (
          <span className="absolute top-4 left-4 bg-accentblue text-white text-[10px] uppercase tracking-[0.18em] font-medium px-3 py-1.5 rounded-sm">
            Nouveau module
          </span>
        )}
      </div>

      <div
        className={`p-6 lg:p-8 flex flex-col flex-1 ${
          featured ? "lg:justify-center" : ""
        }`}
      >
        <p className="eyebrow">
          0{index + 1} — {service.subtitle}
        </p>
        <h3
          className={`font-display text-anthracite mt-3 ${
            featured ? "text-3xl lg:text-4xl" : "text-2xl"
          }`}
        >
          {service.title}
        </h3>
        <p className="text-sm text-mutedink mt-3 leading-relaxed flex-1">
          {service.description}
        </p>
        <div className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-accentblue group-hover:gap-3 transition-all">
          Essayer ce service
          <ArrowRight size={14} weight="bold" />
        </div>
      </div>
    </article>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Click on a card: send the user to the studio with the chosen module
  // pre-selected (?module=...). Guests are first sent to registration.
  const handleSelect = (moduleKey) => {
    const target = `/studio?module=${moduleKey}`;
    if (user) navigate(target);
    else navigate(`/inscription?next=${encodeURIComponent(target)}`);
  };

  const featured = SERVICES[0];
  const others = SERVICES.slice(1);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      {/* Compact hero */}
      <section className="relative">
        <div className="grain" />
        <div className="max-w-7xl mx-auto px-6 lg:px-12 pt-16 pb-12 lg:pt-20 lg:pb-16">
          <p className="eyebrow mb-5 animate-fade-up">
            Studio de production visuelle
          </p>
          <h1
            className="font-display text-[40px] leading-[1.05] sm:text-5xl lg:text-6xl text-anthracite tracking-tight max-w-4xl animate-fade-up"
            style={{ animationDelay: "60ms" }}
          >
            Transformez une photo produit
            <span className="block text-accentblue italic font-medium">
              en catalogue complet.
            </span>
          </h1>
          <p
            className="mt-6 max-w-xl text-base leading-relaxed text-anthracite/70 animate-fade-up"
            style={{ animationDelay: "120ms" }}
          >
            Sélectionnez un module ci-dessous, déposez ou capturez votre image, et obtenez une déclinaison prête à publier en moins d'une minute.
          </p>
          <div
            className="mt-8 flex flex-wrap items-center gap-3 animate-fade-up"
            style={{ animationDelay: "180ms" }}
          >
            <Link
              to={user ? "/studio" : "/inscription"}
              className="btn-primary"
              data-testid="hero-cta-start"
            >
              Lancer une production
              <ArrowRight size={16} weight="bold" />
            </Link>
            {!user && (
              <Link
                to="/connexion"
                className="btn-outline"
                data-testid="hero-cta-login"
              >
                J'ai déjà un compte
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Services */}
      <section
        id="services"
        className="bg-surfacelight/40 border-t border-surfaceborder"
      >
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
            <div>
              <p className="eyebrow">Modules</p>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl text-anthracite mt-3 max-w-2xl">
                Cinq transformations, un seul atelier.
              </h2>
            </div>
            <p className="text-sm text-mutedink max-w-sm">
              Chaque module applique un traitement précis à votre image source. Combinez-les pour produire une série cohérente.
            </p>
          </div>

          {/* Featured module */}
          <ServiceCard
            service={featured}
            index={0}
            featured
            onSelect={handleSelect}
          />

          {/* Remaining modules in a 2-col grid */}
          <div className="grid md:grid-cols-2 gap-6 lg:gap-8 mt-6 lg:mt-8">
            {others.map((s, i) => (
              <ServiceCard
                key={s.key}
                service={s}
                index={i + 1}
                onSelect={handleSelect}
              />
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20">
          <div className="max-w-2xl mb-12">
            <p className="eyebrow">Outils complémentaires</p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl text-anthracite mt-3">
              Au-delà des modules, des outils précis.
            </h2>
          </div>

          <div
            className="card-sharp overflow-hidden flex flex-col lg:flex-row group cursor-pointer hover:-translate-y-1 transition-transform duration-300"
            onClick={() => {
              if (user) navigate("/atelier/filigranes");
              else navigate("/inscription?next=/atelier/filigranes");
            }}
            data-testid="tool-card-watermarks"
          >
            <div className="lg:w-2/5 bg-anthracite text-white p-10 flex flex-col justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-md bg-white/10 flex items-center justify-center">
                  <ShieldCheck size={20} weight="duotone" className="text-accentblue" />
                </div>
                <p className="eyebrow text-white/60">Outil — Lot de 10 images</p>
              </div>
              <div>
                <h3 className="font-display text-3xl lg:text-4xl mt-8">
                  Suppression de filigranes & logos
                </h3>
                <p className="text-sm text-white/70 mt-4 leading-relaxed">
                  Téléversez jusqu'à 10 images en une seule fois, récupérez-les nettoyées et téléchargez l'archive ZIP.
                </p>
              </div>
              <div className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-accentblue">
                Lancer un lot
                <ArrowRight size={14} weight="bold" />
              </div>
            </div>
            <div className="lg:w-3/5 bg-surfacelight p-0 flex items-center overflow-hidden">
              <img
                src="/assets/modules/suppression-filigranes.png?v=1"
                alt="Avant / Après : suppression de filigranes"
                className="w-full h-full object-cover aspect-[5/3]"
                loading="lazy"
                data-testid="tool-watermarks-illustration"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Process */}
      <section className="bg-surfacelight/40 border-t border-surfaceborder">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20">
          <div className="max-w-2xl mb-12">
            <p className="eyebrow">Fonctionnement</p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl text-anthracite mt-3">
              Trois étapes, rendus prêts en moins d'une minute.
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                n: "01",
                t: "Déposez ou capturez",
                d: "Glissez un fichier JPG ou PNG (5 Mo max), ou utilisez la caméra de votre appareil.",
              },
              {
                n: "02",
                t: "Personnalisez",
                d: "Choisissez le module, ajustez genre, environnement, couleurs ou prompt selon le cas.",
              },
              {
                n: "03",
                t: "Récupérez vos fichiers",
                d: "Téléchargez en PNG ou JPG depuis votre tableau de bord.",
              },
            ].map((s) => (
              <div
                key={s.n}
                className="card-sharp p-8 transition-transform duration-300 hover:-translate-y-1"
              >
                <p className="text-accentblue font-display text-5xl font-bold">
                  {s.n}
                </p>
                <p className="mt-6 font-display font-bold text-xl text-anthracite">
                  {s.t}
                </p>
                <p className="mt-2 text-sm text-mutedink leading-relaxed">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-anthracite text-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <p className="uppercase text-xs tracking-[0.18em] text-white/50 mb-4">
              Essai gratuit
            </p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl max-w-xl">
              Testez votre première série en moins d'une minute.
            </h2>
          </div>
          <Link
            to={user ? "/studio" : "/inscription"}
            className="btn-primary"
            data-testid="cta-footer-signup"
          >
            {user ? "Aller à l'atelier" : "Créer mon compte"}
            <ArrowRight size={16} weight="bold" />
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}
