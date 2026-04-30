import { useRef, useState } from "react";
import { UploadSimple, ImageSquare } from "@phosphor-icons/react";

// Browser-supported product image formats only.
// HEIC/HEIF are explicitly rejected (Apple format that browsers cannot decode).
const ALLOWED_MIME = ["image/jpeg", "image/png"];
const ALLOWED_EXT = ["jpg", "jpeg", "png"];
const MAX_BYTES = 5 * 1024 * 1024;
const FORMAT_ERROR = "Format non supporté, veuillez utiliser JPG ou PNG.";

export default function UploadDropzone({ onFile, disabled }) {
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  /**
   * Validate a file before handing it to the parent.
   * - Type must be JPEG or PNG (HEIC/HEIF/WebP/etc rejected)
   * - Size must be < 5 MB
   */
  const handle = (file) => {
    setError("");
    if (!file) return;

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const typeOk = ALLOWED_MIME.includes(file.type);
    const extOk = ALLOWED_EXT.includes(ext);

    if (!typeOk && !extOk) {
      setError(FORMAT_ERROR);
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(FORMAT_ERROR);
      return;
    }
    onFile(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    handle(e.dataTransfer.files?.[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      className={`group relative border-2 border-dashed rounded-lg px-8 py-16 sm:py-24 text-center cursor-pointer transition-all duration-300 ${
        dragOver
          ? "border-accentblue bg-accentblue/5 scale-[1.01]"
          : "border-anthracite/15 bg-surfacelight hover:bg-white hover:border-accentblue"
      } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      data-testid="upload-dropzone"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
        disabled={disabled}
        data-testid="upload-input"
      />
      <div className="flex flex-col items-center gap-5">
        <div className="h-14 w-14 rounded-full bg-white border border-surfaceborder flex items-center justify-center transition-transform duration-300 group-hover:-translate-y-1">
          {dragOver ? (
            <UploadSimple size={24} weight="bold" className="text-accentblue" />
          ) : (
            <ImageSquare size={24} weight="thin" className="text-anthracite" />
          )}
        </div>
        <div>
          <p className="text-anthracite text-base font-medium">
            Déposez votre image ici
          </p>
          <p className="text-mutedink text-sm mt-1">
            ou cliquez pour sélectionner — JPG ou PNG — 5 Mo max.
          </p>
        </div>
      </div>

      {error && (
        <p
          className="mt-6 text-sm text-destructive"
          data-testid="upload-error"
        >
          {error}
        </p>
      )}
    </div>
  );
}
