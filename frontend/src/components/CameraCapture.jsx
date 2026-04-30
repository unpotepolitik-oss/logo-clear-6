import { useEffect, useRef, useState } from "react";
import { Camera, X, ArrowsClockwise, Aperture } from "@phosphor-icons/react";

/**
 * Live camera capture using MediaDevices.getUserMedia().
 * - Prefers the back/environment camera on phones, falls back to the front camera.
 * - User can flip cameras with a button.
 * - Captures a frame to a canvas and converts it to a JPG File object,
 *   which the parent treats exactly like an uploaded image.
 */
export default function CameraCapture({ onFile, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState("environment"); // "environment" or "user"
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  // Start (or restart) the video stream on mount and when the camera is flipped.
  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      stop();
      setReady(false);
      setError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch (e) {
        setError(
          "Impossible d'accéder à la caméra. Vérifiez que vous avez autorisé l'accès dans votre navigateur."
        );
      }
    };

    start();

    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  const stop = () => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const flip = () => {
    setFacing((f) => (f === "environment" ? "user" : "environment"));
  };

  const capture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Draw the current video frame into a canvas matching its native resolution.
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, w, h);

    // Convert to a JPG blob and wrap it in a File for the parent component.
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `capture-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stop();
        onFile(file);
      },
      "image/jpeg",
      0.92
    );
  };

  const handleClose = () => {
    stop();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex flex-col"
      data-testid="camera-capture-overlay"
    >
      <div className="flex items-center justify-between p-4 text-white">
        <div className="flex items-center gap-2">
          <Camera size={18} weight="bold" />
          <span className="text-sm font-medium">Prendre une photo</span>
        </div>
        <button
          onClick={handleClose}
          className="h-9 w-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          data-testid="camera-close-btn"
          aria-label="Fermer"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center relative overflow-hidden">
        {error ? (
          <div className="text-center px-8 max-w-md text-white" data-testid="camera-error">
            <p className="text-base">{error}</p>
            <button
              onClick={handleClose}
              className="mt-6 bg-white text-anthracite px-5 py-2 rounded-md text-sm font-medium"
            >
              Fermer
            </button>
          </div>
        ) : (
          <video
            ref={videoRef}
            playsInline
            muted
            className="max-h-full max-w-full object-contain"
            data-testid="camera-video"
          />
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {!error && (
        <div className="p-6 pb-10 flex items-center justify-center gap-8 text-white">
          <button
            onClick={flip}
            className="h-12 w-12 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            aria-label="Changer de caméra"
            data-testid="camera-flip-btn"
          >
            <ArrowsClockwise size={18} weight="bold" />
          </button>
          <button
            onClick={capture}
            disabled={!ready}
            className="h-16 w-16 flex items-center justify-center rounded-full bg-white text-anthracite hover:scale-105 disabled:opacity-50 transition-transform"
            aria-label="Capturer"
            data-testid="camera-capture-btn"
          >
            <Aperture size={26} weight="duotone" />
          </button>
          <div className="h-12 w-12" />
        </div>
      )}
    </div>
  );
}
