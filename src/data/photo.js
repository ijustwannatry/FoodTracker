// Client-side recipe photo handling: resize a picked file via canvas into JPEG
// dataURLs (full <= 640 px, thumb <= 96 px). Pixels are stored in the IndexedDB
// database "ft-photos" keyed by photoId; recipe records hold only the id.

const FULL_MAX_EDGE = 640; // px, long side of the full-size photo
const THUMB_MAX_EDGE = 96; // px, long side of the thumbnail
const JPEG_QUALITY = 0.75;

/** @typedef {{full: string, thumb: string}} PhotoData both values are JPEG dataURLs */

/** Generate a unique photo id with the `ph_` prefix (same scheme as recipe ids). */
export function generatePhotoId() {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2, 10);
  return `ph_${rand}`;
}

/** Load a File into an HTMLImageElement (object URL revoked on completion). */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("photo: file cannot be read as an image"));
    };
    image.src = url;
  });
}

/** @returns {string} JPEG dataURL scaled so the long side is <= maxEdge (never upscaled) */
function toDataUrl(image, maxEdge) {
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("photo: image has no dimensions");

  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

/**
 * Read an image file and produce the recipe photo payload: a full-size JPEG dataURL
 * (long side <= 640 px) plus a thumbnail (long side <= 96 px), both at quality ~0.75.
 * @param {File} file image picked via <input type="file">
 * @returns {Promise<PhotoData>}
 */
export function processPhotoFile(file) {
  return loadImage(file).then((image) => ({
    full: toDataUrl(image, FULL_MAX_EDGE),
    thumb: toDataUrl(image, THUMB_MAX_EDGE),
  }));
}
