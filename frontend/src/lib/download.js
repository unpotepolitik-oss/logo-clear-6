import { api } from "./api";

/**
 * Convert a PNG Blob to a JPEG Blob using a canvas.
 * Adds a white background (JPEG has no alpha channel).
 */
export async function convertPngBlobToJpeg(blob) {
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

/**
 * Download a single image from `/api/files/{path}` as PNG or JPG.
 * Triggers an inline browser download — works on iOS / Android.
 */
export async function downloadImage(storagePath, filename, format = "png") {
  const res = await api.get(`/files/${storagePath}`, { responseType: "blob" });
  const blob = format === "jpg" ? await convertPngBlobToJpeg(res.data) : res.data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(`.${format}`) ? filename : `${filename}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
