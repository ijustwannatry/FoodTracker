// Share modal: QR image (dataURL) + read-only payload text + copy button.
// Length rules per AGENTS.md §12: warn above 1500 chars, refuse QR above 2500.

import { el } from "./dom.js";
import { generateQrDataUrl, qrLengthStatus, QR_WARN_LIMIT, QR_MAX_LIMIT } from "../share/qr.js";

/** "Копировать текст" button plus a status line for success/failure. @param {string} payload */
function copyBlock(payload) {
  const status = el("p", "share-copy-status muted");
  const btn = el("button", "", "Копировать текст");
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(payload);
      status.textContent = "Текст скопирован.";
    } catch {
      status.textContent = "Не удалось скопировать — выделите текст вручную.";
    }
  });
  return [btn, status];
}

/** Open the share modal for a payload. @param {string} title heading; @param {string} payload share JSON text */
export function openShareModal(title, payload) {
  const modal = el("div", "share-modal");
  const content = el("div", "share-modal-content");

  content.appendChild(el("h2", "", title));

  if (qrLengthStatus(payload) === "refuse") {
    // Payload too long for a QR: text only, with an explanation.
    content.appendChild(el("p", "share-note", `Текст длиннее ${QR_MAX_LIMIT} символов — QR не генерируется. Скопируйте текст вручную.`));
  } else {
    const img = el("img", "share-qr");
    img.alt = "QR код";
    content.appendChild(img);
    generateQrDataUrl(payload).then((url) => { img.src = url; });
    if (payload.length > QR_WARN_LIMIT) {
      content.appendChild(el("p", "share-note warn", `Текст длиннее ${QR_WARN_LIMIT} символов — сканирование QR может быть ненадёжным.`));
    }
  }

  const area = el("textarea", "share-text");
  area.readOnly = true;
  area.value = payload;
  content.appendChild(area);

  const closeBtn = el("button", "", "Закрыть");
  closeBtn.addEventListener("click", () => modal.remove());
  content.appendChild(el("div", "share-modal-actions", ...copyBlock(payload), closeBtn));

  modal.appendChild(content);
  modal.addEventListener("click", (event) => { if (event.target === modal) modal.remove(); });
  document.body.appendChild(modal);
}
