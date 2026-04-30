import { DownloadSimple } from "@phosphor-icons/react";
import AuthenticatedImage from "./AuthenticatedImage";
import { api } from "../lib/api";
import { toast } from "sonner";

export default function VariantCard({ variant, index }) {
  const handleDownload = async (format = "png") => {
    try {
      const res = await api.get(`/files/${variant.storage_path}`, {
        responseType: "blob",
      });
      let blob = res.data;
      if (format === "jpg") {
        blob = await convertPngBlobToJpeg(blob);
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${variant.key}.${format === "jpg" ? "jpg" : "png"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Téléchargement lancé");
    } catch {
      toast.error("Le téléchargement a échoué.");
    }
  };

  if (variant.status !== "done") {
    return (
      <div
        className="card-sharp overflow-hidden flex flex-col"
        data-testid={`variant-card-${variant.key}`}
      >
        <div className="aspect-square bg-surfacelight flex items-center justify-center p-6 text-center">
          <p className="text-sm text-mutedink">
            Cette déclinaison n'a pas pu être produite. Réessayez plus tard.
          </p>
        </div>
        <div className="p-4 border-t border-surfaceborder">
          <p className="eyebrow">0{index + 1}</p>
          <p className="font-display font-bold text-lg text-anthracite mt-1">
            {variant.label}
          </p>
          <p className="text-xs text-destructive mt-2">Indisponible</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="card-sharp overflow-hidden flex flex-col group"
      data-testid={`variant-card-${variant.key}`}
    >
      <div className="relative aspect-square overflow-hidden bg-surfacelight">
        <AuthenticatedImage
          storagePath={variant.storage_path}
          alt={variant.label}
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          testId={`variant-image-${variant.key}`}
        />
        <div className="absolute inset-0 bg-black/60 backdrop-blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-3">
          <button
            onClick={() => handleDownload("png")}
            className="btn-primary py-2 px-4 text-xs"
            data-testid={`download-png-${variant.key}`}
          >
            <DownloadSimple size={14} weight="bold" /> PNG
          </button>
          <button
            onClick={() => handleDownload("jpg")}
            className="bg-white text-anthracite rounded-md px-4 py-2 text-xs font-medium transition hover:bg-surfacelight"
            data-testid={`download-jpg-${variant.key}`}
          >
            <DownloadSimple size={14} weight="bold" className="inline mr-1" />
            JPG
          </button>
        </div>
      </div>
      <div className="p-4 border-t border-surfaceborder">
        <p className="eyebrow">0{index + 1}</p>
        <p className="font-display font-bold text-lg text-anthracite mt-1">
          {variant.label}
        </p>
      </div>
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
