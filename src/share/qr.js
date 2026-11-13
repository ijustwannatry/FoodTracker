// QR generation and share-payload length limits per AGENTS.md §12. Pure module: no DOM.

import QRCode from "qrcode";

/** Payload length above which scanning may be unreliable (warning threshold). */
export const QR_WARN_LIMIT = 1500;

/** Payload length above which a QR code is not rendered at all. */
export const QR_MAX_LIMIT = 2500;

/** Length status of a share payload: "ok" | "warn" | "refuse". @param {string} payload */
export function qrLengthStatus(payload) {
  const len = String(payload).length;
  if (len > QR_MAX_LIMIT) return "refuse";
  if (len > QR_WARN_LIMIT) return "warn";
  return "ok";
}

/** Render a QR code as a PNG dataURL, error correction level M. @param {string} text */
export async function generateQrDataUrl(text) {
  return QRCode.toDataURL(String(text), { errorCorrectionLevel: "M", width: 320 });
}
