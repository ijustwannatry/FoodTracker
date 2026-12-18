// QR scanner UI: full-screen camera overlay (getUserMedia + jsQR frame loop) and decoding of an
// uploaded image file via canvas. Camera tracks are always stopped when scanning ends or closes.

import { el } from "./dom.js";
import JSQR from "jsqr";

const MAX_IMAGE_SIDE = 2048; // cap the decode size for large photos
const MAX_CAMERA_SIDE = 640; // cap camera-frame decode size to reduce device load
const SMALL_IMAGE_SIDE = 600; // FT-120: below this side the 2x upscale pass can help a dense QR
const BINARIZE_THRESHOLD = 96; // FT-123: luminance threshold for the binarize pass

let titleSeq = 0; // unique heading ids for aria-labelledby across repeated opens (FP-15)

// FT-125: per-platform guidance for the denied-camera message. In-app browser
// UA markers win over OS detection; other platforms keep the generic text.
const IN_APP_UA = /Telegram|WhatsApp|Instagram|FB_IAB|FBAV|VK|WebView/i;
const CAMERA_GUIDANCE_IN_APP = "Этот браузер не даёт доступ к камере. Откройте сайт в системном браузере — Chrome или Safari.";
const CAMERA_GUIDANCE_ANDROID = "Откройте сайт в обычном Chrome и разрешите камеру (меню адреса → Разрешения сайта → Камера). Затем откройте приложение с домашнего экрана и нажмите «Повторить».";
const CAMERA_GUIDANCE_IOS = "Настройки iPhone → Safari → Камера → Разрешить. Приложение на домашнем экране не наследует это разрешение — открывайте сайт в Safari.";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Cycle Tab/Shift+Tab inside the overlay (FP-15; same pattern as shareModal). @param {HTMLElement} overlay @param {KeyboardEvent} event */
function trapTab(overlay, event) {
  const focusables = [...overlay.querySelectorAll(FOCUSABLE)].filter((node) => !node.disabled);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  const wrapToStart = event.shiftKey && (active === first || !overlay.contains(active));
  const wrapToEnd = !event.shiftKey && (active === last || !overlay.contains(active));
  if (wrapToStart || wrapToEnd) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/** Hide the page behind the open overlay from AT and focus (FP-15). */
function hideApp() {
  const app = document.querySelector("#app");
  if (!app) return;
  app.setAttribute("aria-hidden", "true");
  app.inert = true;
}

/** Undo hideApp() when the overlay closes (FP-15). */
function showApp() {
  const app = document.querySelector("#app");
  if (!app) return;
  app.removeAttribute("aria-hidden");
  app.inert = false;
}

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

/** FT-125: pick the guidance text for the current platform from the user agent.
 * Returns "" for unknown platforms; the caller keeps the generic message. @returns {string} */
function platformGuidance() {
  const ua = navigator.userAgent || "";
  if (IN_APP_UA.test(ua)) return CAMERA_GUIDANCE_IN_APP;
  if (/Android/i.test(ua)) return CAMERA_GUIDANCE_ANDROID;
  if (/iPhone|iPad|iPod/i.test(ua)) return CAMERA_GUIDANCE_IOS;
  return "";
}

/** FT-119: map a getUserMedia failure name to a specific Russian message. @param {{name?: string}|null|undefined} error @returns {string} */
function cameraErrorMessage(error) {
  switch (error && error.name) {
    case "NotAllowedError":
    case "SecurityError": {
      const guidance = platformGuidance();
      return guidance
        ? "Доступ к камере запрещён. " + guidance
        : "Доступ к камере запрещён. Разрешите доступ к камере для сайта (в настройках браузера) и нажмите «Повторить».";
    }
    case "NotFoundError":
      return "Камера не найдена.";
    case "NotReadableError":
      return "Камера занята другим приложением.";
    default:
      return "Не удалось включить камеру (нет доступа или нет камеры).";
  }
}

/** Build the overlay shell: title, body slot, status line and close button. */
function createOverlay(title) {
  const body = el("div");
  const status = el("p", "muted");
  const closeBtn = el("button", "", "Закрыть");
  const overlay = el("div", "qr-overlay");
  // FP-15: modal semantics matching the shareModal pattern.
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  const titleId = `qr-scanner-title-${++titleSeq}`;
  overlay.setAttribute("aria-labelledby", titleId);
  const heading = el("h2", "", title);
  heading.id = titleId;
  overlay.append(heading, body, status, closeBtn);
  return { overlay, body, status, closeBtn };
}

/** Open the full-screen camera scanner; on success calls `onText(data)` and closes. */
export function openCameraScanner(onText) {
  const opener = document.activeElement; // FP-15: focus returns to the opener on close
  const { overlay, body, status, closeBtn } = createOverlay("Сканирование QR");
  document.body.append(overlay);
  let stream = null;
  let frameId = 0;

  /** Stop the decode loop and all camera tracks, then remove the overlay. */
  function close() {
    cancelAnimationFrame(frameId);
    if (stream) for (const track of stream.getTracks()) track.stop();
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("hashchange", close);
    overlay.remove();
    showApp();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  }
  const onKey = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "Tab") trapTab(overlay, event); // FP-15: focus stays inside the overlay
  };
  document.addEventListener("keydown", onKey);
  // FP-15: browser-back navigation closes the scanner; camera tracks stop at once.
  window.addEventListener("hashchange", close);
  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  hideApp();
  overlay.tabIndex = -1; // FP-15: move focus into the dialog on open
  overlay.focus();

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

  // FT-119: «Повторить» re-runs getUserMedia from a user gesture, so the browser prompt can appear again.
  const retryBtn = el("button", "btn-secondary", "Повторить");
  retryBtn.style.display = "none";
  retryBtn.addEventListener("click", () => requestCamera());
  overlay.insertBefore(retryBtn, closeBtn);

  /** Request camera access, then start the video. */
  function requestCamera() {
    status.textContent = "Запрашиваем доступ к камере…";
    retryBtn.style.display = "none";
    getUserMedia({ video: { facingMode: "environment" } })
      .then(startVideo)
      .catch((error) => {
        // FT-119: some cameras reject the facingMode constraint — retry once without it.
        if (error && (error.name === "OverconstrainedError" || error instanceof TypeError)) {
          getUserMedia({ video: true }).then(startVideo).catch(showCameraError);
          return;
        }
        showCameraError(error);
      });
  }

  /** Show the specific error message and the retry button. @param {{name?: string}|null|undefined} error */
  function showCameraError(error) {
    status.textContent = cameraErrorMessage(error);
    retryBtn.style.display = "";
  }

  /** Query the camera permission state; null when the API is unavailable or rejects. @returns {Promise<string|null>} */
  function queryCameraPermission() {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        return navigator.permissions.query({ name: "camera" }).then((permission) => permission.state).catch(() => null);
      }
    } catch { /* the API is not in every browser */ }
    return Promise.resolve(null);
  }

  // FT-119: a denied permission state shows the guidance text and the retry
  // button without waiting for a prompt that never comes.
  queryCameraPermission().then((state) => {
    if (state === "denied") showCameraError({ name: "NotAllowedError" });
    else requestCamera();
  });
}

/** FT-123: global luminance threshold binarization. Dark pixels become 0, light pixels 255.
 * A dense QR screenshot decodes only after this pass. @param {Uint8ClampedArray} data RGBA bytes */
function binarizePixels(data) {
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const value = lum >= BINARIZE_THRESHOLD ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
}

/** FT-123: true when a dark pixel touches a frame edge. A QR that spans the full
 * image width gets clipped by the center crop, so the crop pass is then skipped.
 * @param {CanvasImageSource} source @param {number} width @param {number} height @returns {boolean} */
function touchesFrameEdges(source, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (lum >= BINARIZE_THRESHOLD) continue;
    const px = (i / 4) % width;
    const py = Math.floor(i / 4 / width);
    if (px === 0 || py === 0 || px === width - 1 || py === height - 1) return true;
  }
  return false;
}

/** Draw a source region of `source` at output size, optionally inverted and/or binarized, then run jsQR.
 * FT-120: one image decode pass. FT-123: adds the binarize flag.
 * @param {CanvasImageSource} source @param {number} sx @param {number} sy
 * @param {number} sw @param {number} sh @param {number} width @param {number} height
 * @param {boolean} invert @param {boolean} binarize
 * @returns {string|null} */
function decodeRegion(source, sx, sy, sw, sh, width, height, invert, binarize) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
  const frame = ctx.getImageData(0, 0, width, height);
  if (binarize) binarizePixels(frame.data);
  if (invert) {
    const data = frame.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
  }
  // FT-120: the manual inversion pass decodes as-is; other passes keep the jsQR default.
  const found = JSQR(frame.data, width, height, { inversionAttempts: invert ? "dontInvert" : "attemptBoth" });
  return found ? found.data : null;
}

/** Decode an uploaded image with several passes; stop at the first success.
 * Passes: (1) full frame, (2) inverted pixels, (3) binarized full frame (FT-123),
 * (4) 2x upscale for small images (FT-120), (5) center crop (middle ~75%).
 * FT-123: the center crop is skipped when dark pixels touch the frame edges —
 * a QR that spans the full image width gets clipped by the crop. The work stays
 * synchronous.
 * @param {HTMLImageElement} image
 * @returns {string|null} the decoded text or null when every pass fails */
function decodeImagePasses(image) {
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  const [fw, fh] = scaledSize(w, h, MAX_IMAGE_SIDE); // full-frame output size
  const full = { sx: 0, sy: 0, sw: w, sh: h, invert: false, binarize: false };
  const passes = [
    { ...full, width: fw, height: fh },
    { ...full, width: fw, height: fh, invert: true },
    { ...full, width: fw, height: fh, binarize: true },
  ];
  if (Math.max(w, h) < SMALL_IMAGE_SIDE) {
    const [uw, uh] = scaledSize(w * 2, h * 2, MAX_IMAGE_SIDE);
    passes.push({ ...full, width: uw, height: uh });
  }
  if (!touchesFrameEdges(image, fw, fh)) {
    const cw = Math.max(1, Math.round(w * 0.75));
    const ch = Math.max(1, Math.round(h * 0.75));
    passes.push({ sx: Math.round((w - cw) / 2), sy: Math.round((h - ch) / 2), sw: cw, sh: ch, width: fw, height: fh, invert: false, binarize: false });
  }
  for (const pass of passes) {
    const text = decodeRegion(image, pass.sx, pass.sy, pass.sw, pass.sh, pass.width, pass.height, pass.invert, pass.binarize);
    if (text) return text;
  }
  return null;
}

/** Decode an uploaded image file via canvas; calls `onResult(text | null, loadFailed)` when done. */
export function scanImageFile(file, onResult) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  /** Revoke the object URL and forward the result. FT-120: load failures are a separate kind. */
  function finish(text, loadFailed) {
    URL.revokeObjectURL(url);
    onResult(text, loadFailed);
  }
  image.onload = () => {
    finish(decodeImagePasses(image), false);
  };
  image.onerror = () => finish(null, true);
  image.src = url;
}
