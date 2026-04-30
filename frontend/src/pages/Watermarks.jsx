import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import BackButton from "../components/BackButton";
import AuthenticatedImage from "../components/AuthenticatedImage";
import { api, formatApiError } from "../lib/api";
import { downloadImage } from "../lib/download";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import {
  ArrowRight,
  CloudArrowUp,
  X,
  DownloadSimple,
  ShieldCheck,
} from "@phosphor-icons/react";

const MAX_FILES = 10;
const MAX_BYTES = 5 * 1024 * 1024;
const FORMAT_ERROR = "Format non supporté, veuillez utiliser JPG ou PNG.";
const AI_FAILURE_MSG = "Service en cours de configuration, réessayez plus tard.";
const ALLOWED = ["image/jpeg", "image/png"];

export default function Watermarks() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [files, setFiles] = useState([]);
  const [batch, setBatch] = useState(null);
  const [running, setRunning] = useState(false);
  const inputRef = useRef(null);
  const pollRef = useRef(null);

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    []
  );

  // Validate the entire selection at once.
  const addFiles = (selected) => {
    const arr = Array.from(selected || []);
    if (!arr.length) return;

    const valid = arr.filter((f) => ALLOWED.includes(f.type) && f.size <= MAX_BYTES);
    if (valid.length !== arr.length) {
      toast.error(FORMAT_ERROR);
    }

    const merged = [...files, ...valid].slice(0, MAX_FILES);
    if (files.length + valid.length > MAX_FILES) {
      toast.message(`Maximum ${MAX_FILES} images par lot.`);
    }
    setFiles(merged);
  };

  const removeFile = (idx) => {
    setFiles((arr) => arr.filter((_, i) => i !== idx));
  };

  const previews = files.map((f) => URL.createObjectURL(f));

  const pollBatch = (batchId) => {
    pollRef.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/watermarks/${batchId}`);
        setBatch(data);
        if (data.status !== "processing") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setRunning(false);
          if (data.status === "done") toast.success("Lot prêt.");
          else toast.error(AI_FAILURE_MSG);
        }
      } catch (err) {
        // keep polling unless many failures
      }
    }, 4000);
  };

  const start = async () => {
    if (!files.length) return;
    setRunning(true);
    toast.message("Traitement en cours…");
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append("files", f));
      const { data } = await api.post("/watermarks/batch", fd, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 60000,
      });
      setBatch(data);
      pollBatch(data.id);
    } catch (err) {
      toast.error(formatApiError(err) || AI_FAILURE_MSG);
      setRunning(false);
    }
  };

  const downloadOne = async (item, format) => {
    try {
      await downloadImage(
        item.result_path,
        `sans-filigrane-${item.key}`,
        format
      );
      toast.success(`Téléchargement ${format.toUpperCase()} lancé`);
    } catch {
      toast.error("Le téléchargement a échoué.");
    }
  };

  const downloadAll = async (format) => {
    if (!batch) return;
    const ready = batch.items.filter(
      (i) => i.status === "done" && i.result_path
    );
    if (!ready.length) return;
    toast.message(
      `Téléchargement de ${ready.length} image(s) en ${format.toUpperCase()}…`
    );
    // Trigger sequentially with a tiny delay so browsers don't block
    // the burst of downloads.
    for (let i = 0; i < ready.length; i++) {
      try {
        await downloadImage(
          ready[i].result_path,
          `sans-filigrane-${ready[i].key}`,
          format
        );
        await new Promise((r) => setTimeout(r, 350));
      } catch {
        /* continue with the next */
      }
    }
  };

  const reset = () => {
    setFiles([]);
    setBatch(null);
    setRunning(false);
  };

  const stats = {
    selected: files.length,
    done: batch?.items.filter((i) => i.status === "done").length || 0,
    total: batch?.items.length || 0,
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-12 py-10">
        <div className="mb-6">
          <BackButton fallback="/" testId="watermarks-back-btn" />
        </div>

        <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-10 gap-4">
          <div>
            <p className="eyebrow">Outil</p>
            <h1 className="font-display text-4xl sm:text-5xl text-anthracite mt-3">
              Suppression de filigranes
            </h1>
            <p className="text-sm text-mutedink mt-3 max-w-lg">
              Nettoyez en un clic les filigranes, logos et marques superflus de vos visuels — jusqu'à {MAX_FILES} images par lot.
            </p>
          </div>
          <div className="flex items-center gap-3 bg-surfacelight border border-surfaceborder rounded-md px-4 py-3 text-xs text-mutedink">
            <ShieldCheck size={16} weight="duotone" className="text-accentblue" />
            Produit, couleurs et proportions strictement préservés.
          </div>
        </div>

        {!batch && (
          <div className="space-y-6">
            <div
              onClick={() => !running && inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!running) addFiles(e.dataTransfer.files);
              }}
              className={`border-2 border-dashed rounded-lg px-8 py-16 sm:py-20 text-center cursor-pointer transition-all duration-300 ${
                running
                  ? "opacity-60 cursor-not-allowed border-anthracite/15"
                  : "border-anthracite/15 bg-surfacelight hover:bg-white hover:border-accentblue"
              }`}
              data-testid="watermarks-dropzone"
            >
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => addFiles(e.target.files)}
                data-testid="watermarks-input"
              />
              <div className="flex flex-col items-center gap-4">
                <div className="h-14 w-14 rounded-full bg-white border border-surfaceborder flex items-center justify-center">
                  <CloudArrowUp size={24} weight="thin" className="text-anthracite" />
                </div>
                <div>
                  <p className="text-anthracite text-base font-medium">
                    Déposez plusieurs images
                  </p>
                  <p className="text-mutedink text-sm mt-1">
                    JPG ou PNG — 5 Mo max. par image — {MAX_FILES} images max. par lot.
                  </p>
                </div>
              </div>
            </div>

            {files.length > 0 && (
              <>
                <div
                  className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3"
                  data-testid="watermarks-selected-grid"
                >
                  {files.map((f, i) => (
                    <div key={i} className="relative card-sharp overflow-hidden">
                      <img
                        src={previews[i]}
                        alt={f.name}
                        className="w-full aspect-square object-cover"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFile(i);
                        }}
                        className="absolute top-2 right-2 h-7 w-7 rounded-full bg-white/90 flex items-center justify-center text-anthracite hover:bg-white"
                        aria-label="Retirer"
                        data-testid={`watermarks-remove-${i}`}
                      >
                        <X size={12} weight="bold" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-mutedink">
                    {stats.selected} / {MAX_FILES} images sélectionnées
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={reset}
                      className="btn-outline py-2 px-4 text-xs"
                      disabled={running}
                      data-testid="watermarks-clear-btn"
                    >
                      Tout effacer
                    </button>
                    <button
                      onClick={start}
                      disabled={running || !files.length}
                      className="btn-primary disabled:opacity-60"
                      data-testid="watermarks-start-btn"
                    >
                      {running ? "Traitement en cours…" : "Lancer le nettoyage"}
                      <ArrowRight size={14} weight="bold" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {batch && (
          <div className="space-y-8">
            <div className="card-sharp p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="eyebrow">Lot</p>
                <p className="font-display text-xl text-anthracite mt-1">
                  {stats.done} / {stats.total} images nettoyées
                </p>
                <p className="text-xs text-mutedink mt-1">
                  Statut :{" "}
                  <span className="text-anthracite" data-testid="watermarks-batch-status">
                    {batch.status === "processing"
                      ? "Traitement en cours…"
                      : batch.status === "done"
                      ? "Terminé"
                      : "Échec partiel"}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={reset}
                  className="btn-outline py-2 px-4 text-xs"
                  data-testid="watermarks-new-batch-btn"
                >
                  Nouveau lot
                </button>
                <button
                  onClick={() => downloadAll("png")}
                  disabled={stats.done === 0}
                  className="btn-primary disabled:opacity-60"
                  data-testid="watermarks-download-all-png-btn"
                >
                  <DownloadSimple size={14} weight="bold" />
                  Tout télécharger en PNG
                </button>
                <button
                  onClick={() => downloadAll("jpg")}
                  disabled={stats.done === 0}
                  className="btn-outline py-2 px-4 text-xs disabled:opacity-60"
                  data-testid="watermarks-download-all-jpg-btn"
                >
                  <DownloadSimple size={14} weight="bold" />
                  JPG
                </button>
              </div>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              data-testid="watermarks-results-grid"
            >
              {batch.items.map((it) => (
                <div
                  key={it.key}
                  className="card-sharp overflow-hidden"
                  data-testid={`watermarks-item-${it.key}`}
                >
                  <div className="grid grid-cols-2 gap-px bg-surfaceborder">
                    <figure className="bg-surfacelight relative">
                      <AuthenticatedImage
                        storagePath={it.original_path}
                        alt="Original"
                        className="w-full aspect-square object-cover"
                      />
                      <figcaption className="absolute top-2 left-2 bg-white/90 text-anthracite text-[10px] uppercase tracking-[0.18em] px-2 py-1 rounded-sm">
                        Avant
                      </figcaption>
                    </figure>
                    <figure className="bg-surfacelight relative">
                      {it.status === "done" ? (
                        <AuthenticatedImage
                          storagePath={it.result_path}
                          alt="Sans filigrane"
                          className="w-full aspect-square object-cover"
                        />
                      ) : it.status === "failed" ? (
                        <div className="w-full aspect-square flex items-center justify-center text-xs text-destructive p-3 text-center">
                          Échec
                        </div>
                      ) : (
                        <div className="w-full aspect-square shimmer-bg" />
                      )}
                      <figcaption className="absolute top-2 right-2 bg-anthracite text-white text-[10px] uppercase tracking-[0.18em] px-2 py-1 rounded-sm">
                        Après
                      </figcaption>
                    </figure>
                  </div>

                  {it.status === "done" && (
                    <div className="flex items-center justify-end gap-2 px-3 py-3 border-t border-surfaceborder bg-white">
                      <button
                        onClick={() => downloadOne(it, "png")}
                        className="btn-primary py-1.5 px-3 text-[11px]"
                        data-testid={`watermarks-download-png-${it.key}`}
                      >
                        <DownloadSimple size={12} weight="bold" />
                        PNG
                      </button>
                      <button
                        onClick={() => downloadOne(it, "jpg")}
                        className="btn-outline py-1.5 px-3 text-[11px]"
                        data-testid={`watermarks-download-jpg-${it.key}`}
                      >
                        <DownloadSimple size={12} weight="bold" />
                        JPG
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
