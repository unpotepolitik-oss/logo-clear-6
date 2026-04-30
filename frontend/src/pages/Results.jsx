import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import VariantCard from "../components/VariantCard";
import AuthenticatedImage from "../components/AuthenticatedImage";
import BackButton from "../components/BackButton";
import { api, formatApiError } from "../lib/api";
import { ArrowCounterClockwise, DownloadSimple } from "@phosphor-icons/react";
import { toast } from "sonner";

export default function Results() {
  const { id } = useParams();
  const [gen, setGen] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get(`/generations/${id}`);
        if (!cancelled) setGen(data);
      } catch (err) {
        if (!cancelled) setError(formatApiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const downloadVariant = async (variant, format = "png") => {
    try {
      const res = await api.get(`/files/${variant.storage_path}`, {
        responseType: "blob",
      });
      const blob =
        format === "jpg" ? await convertPngBlobToJpeg(res.data) : res.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${variant.key}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Téléchargement lancé");
    } catch {
      toast.error("Le téléchargement a échoué.");
    }
  };

  if (error) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-12 text-center">
          <div>
            <p className="font-display text-3xl text-anthracite">
              Série introuvable
            </p>
            <p className="text-mutedink mt-3 text-sm">{error}</p>
            <Link
              to="/"
              className="btn-primary mt-8 inline-flex"
              data-testid="results-back-btn"
            >
              Retour à l'accueil
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!gen) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <div className="h-8 w-8 border-2 border-surfaceborder border-t-accentblue rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  const isSingle = gen.variants.length === 1;

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-12 py-10">
        <div className="mb-6">
          <BackButton fallback="/" testId="results-back-btn" />
        </div>

        <div className="flex items-center justify-between mb-10">
          <div>
            <p className="eyebrow">Rendu produit</p>
            <h1 className="font-display text-4xl sm:text-5xl text-anthracite mt-3">
              {isSingle ? gen.variants[0].label : "Votre série est prête."}
            </h1>
            <p className="text-sm text-mutedink mt-3">
              {isSingle
                ? "Comparez le rendu avec l'image source et téléchargez au format souhaité."
                : "Survolez une vignette pour télécharger le rendu en PNG ou JPG."}
            </p>
          </div>
          <Link
            to="/"
            className="btn-dark py-2 px-4 text-xs"
            data-testid="results-new-series-btn"
          >
            <ArrowCounterClockwise size={14} weight="bold" />
            Nouveau rendu
          </Link>
        </div>

        {/* Single-module view = big Avant / Après comparison */}
        {isSingle ? (
          <SingleVariantView
            gen={gen}
            variant={gen.variants[0]}
            onDownload={downloadVariant}
          />
        ) : (
          <MultiVariantView gen={gen} />
        )}
      </main>
    </div>
  );
}

function SingleVariantView({ gen, variant, onDownload }) {
  return (
    <div className="space-y-10">
      <div className="grid md:grid-cols-2 gap-4 lg:gap-6" data-testid="results-compare">
        <figure className="card-sharp overflow-hidden relative">
          <AuthenticatedImage
            storagePath={gen.original_path}
            alt="Image source"
            className="w-full aspect-square object-cover"
            testId="results-before-img"
          />
          <figcaption className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm text-anthracite text-[11px] uppercase tracking-[0.18em] font-medium px-3 py-1.5 rounded-sm">
            Avant
          </figcaption>
        </figure>
        <figure className="card-sharp overflow-hidden relative">
          {variant.status === "done" ? (
            <AuthenticatedImage
              storagePath={variant.storage_path}
              alt={variant.label}
              className="w-full aspect-square object-cover"
              testId="results-after-img"
            />
          ) : (
            <div className="w-full aspect-square bg-surfacelight flex items-center justify-center text-sm text-mutedink p-8 text-center">
              Ce rendu n'a pas pu être produit. Réessayez plus tard.
            </div>
          )}
          <figcaption className="absolute top-3 left-3 bg-anthracite text-white text-[11px] uppercase tracking-[0.18em] font-medium px-3 py-1.5 rounded-sm">
            Après
          </figcaption>
        </figure>
      </div>

      {variant.status === "done" && (
        <div className="card-sharp p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="eyebrow">Fichier d'origine</p>
            <p className="text-sm text-anthracite mt-1">{gen.original_filename}</p>
            <p className="text-xs text-mutedink mt-1">
              {new Date(gen.created_at).toLocaleString("fr-FR")}
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => onDownload(variant, "png")}
              className="btn-primary py-2.5 px-5 text-xs"
              data-testid="results-download-png"
            >
              <DownloadSimple size={14} weight="bold" />
              Télécharger en PNG
            </button>
            <button
              onClick={() => onDownload(variant, "jpg")}
              className="btn-outline py-2.5 px-5 text-xs"
              data-testid="results-download-jpg"
            >
              <DownloadSimple size={14} weight="bold" />
              JPG
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MultiVariantView({ gen }) {
  return (
    <div className="grid lg:grid-cols-12 gap-8">
      <aside className="lg:col-span-3">
        <p className="eyebrow mb-3">Image source</p>
        <div className="card-sharp overflow-hidden">
          <AuthenticatedImage
            storagePath={gen.original_path}
            alt="Image source"
            className="w-full aspect-square object-cover"
            testId="results-source-img"
          />
        </div>
        <div className="mt-4 text-xs text-mutedink space-y-1">
          <p>
            <span className="text-anthracite">Fichier d'origine</span>
            <br />
            {gen.original_filename}
          </p>
          <p>
            <span className="text-anthracite">Créée le</span>
            <br />
            {new Date(gen.created_at).toLocaleString("fr-FR")}
          </p>
        </div>
      </aside>

      <section className="lg:col-span-9">
        <div className="grid sm:grid-cols-2 gap-5" data-testid="results-grid">
          {gen.variants.map((v, i) => (
            <VariantCard key={v.key} variant={v} index={i} />
          ))}
        </div>
      </section>
    </div>
  );
}

async function convertPngBlobToJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0);
  return await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
  );
}
