// QR scanner UI: full-screen camera overlay (getUserMedia + jsQR frame loop) and decoding of an
// uploaded image file via canvas. Camera tracks are always stopped when scanning ends or closes.

import { el } from "./dom.js";
import JSQR from "jsqr";

const MAX_IMAGE_SIDE = 2048; // cap the decode size for large photos
const MAX_CAMERA_SIDE = 640; // cap camera-frame decode size to reduce device load

/** Draw `source` at `width` x `height` onto a scratch canvas, run jsQR on it. @returns {string|null} */
function decodeSource(source, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, width, height);
  const found = JSQR(ctx.getImageData(0, 0, width, height).data, width, height);
  return found ? found.data : null;
}

/** Fit `width` x `height` so the longest side is at most `maxSide`, keeping aspect ratio. @returns {number[]} */
function scaledSize(width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return [Math.round(width * scale), Math.round(height * scale)];
}

/** Build the overlay shell: title, body slot, status line and close button. */
function createOverlay(title) {
  const body = el("div");
  const status = el("p", "muted");
  const closeBtn = el("button", "", "Закрыть");
  const overlay = el("div", "qr-overlay");
  overlay.append(el("h2", "", title), body, status, closeBtn);
  return { overlay, body, status, closeBtn };
}

/** Open the full-screen camera scanner; on success calls `onText(data)` and closes. */
export function openCameraScanner(onText) {
  const { overlay, body, status, closeBtn } = createOverlay("Сканирование QR");
  document.body.append(overlay);
  let stream = null;
  let frameId = 0;

  /** Stop the decode loop and all camera tracks, then remove the overlay. */
  function close() {
    cancelAnimationFrame(frameId);
    if (stream) for (const track of stream.getTracks()) track.stop();
    overlay.remove();
  }
  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });

  /** Attach the stream to a <video> element and run the jsQR frame loop until a code is found. */
  function startVideo(mediaStream) {
    // The user may have closed the overlay while getUserMedia was pending: drop the stream then.
    if (!document.body.contains(overlay)) { mediaStream.getTracks().forEach((track) => track.stop()); return; }
    stream = mediaStream;
    const video = el("video");
    video.muted = true;
    video.playsInline = true;
    body.append(video);
    video.srcObject = mediaStream;
    status.textContent = "Наведите камеру на QR-код…";
    return video.play().then(() => {
      const tick = () => {
        if (!document.body.contains(overlay)) return; // closed while the video was starting up
        if (video.videoWidth > 0) {
          const [width, height] = scaledSize(video.videoWidth, video.videoHeight, MAX_CAMERA_SIDE);
          const text = decodeSource(video, width, height);
          if (text) { close(); onText(text); return; }
        }
        frameId = requestAnimationFrame(tick);
      };
      frameId = requestAnimationFrame(tick);
    }).catch(() => { status.textContent = "Не удалось запустить видео."; });
  }

  const getUserMedia = navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
  if (!getUserMedia) { status.textContent = "Камера недоступна: нужен HTTPS или localhost."; return; }
  status.textContent = "Запрашиваем доступ к камере…";
  getUserMedia({ video: { facingMode: "environment" } })
    .then(startVideo)
    .catch(() => { status.textContent = "Не удалось включить камеру (нет доступа или нет камеры)."; });
}

/** Decode an uploaded image file via canvas; calls `onResult(text | null)` when done. */
export function scanImageFile(file, onResult) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  /** Revoke the object URL and forward the decode result (null means no QR found or load failed). */
  function finish(text) {
    URL.revokeObjectURL(url);
    onResult(text);
  }
  image.onload = () => {
    const [width, height] = scaledSize(image.naturalWidth, image.naturalHeight, MAX_IMAGE_SIDE);
    finish(decodeSource(image, width, height));
  };
  image.onerror = () => finish(null);
  image.src = url;
}
