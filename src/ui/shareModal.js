// Share modal: QR image (dataURL) + read-only payload text + copy button.
// Length rules per AGENTS.md §12 (warn >1500 chars, refuse >2500) plus a UTF-8 byte-capacity guard.
// FT-66: role="dialog" + aria-modal, Escape closes, focus returns to the opener.
// FT-72: focus trap (Tab/Shift+Tab cycle), aria-labelledby heading, #app hidden while open.

import { el } from "./dom.js";
import { generateQrDataUrl, qrFitsInCode, qrLengthStatus, QR_WARN_LIMIT, QR_MAX_LIMIT } from "../share/qr.js";

let activeClose = null; // close handler of the open instance — dedup and listener cleanup
let titleSeq = 0; // unique heading ids for aria-labelledby across repeated opens

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Cycle Tab/Shift+Tab inside the modal (FT-72). @param {HTMLElement} modal @param {KeyboardEvent} event */
function trapTab(modal, event) {
  const focusables = [...modal.querySelectorAll(FOCUSABLE)].filter((node) => !node.disabled);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  const wrapToStart = event.shiftKey && (active === first || !modal.contains(active));
  const wrapToEnd = !event.shiftKey && (active === last || !modal.contains(active));
  if (wrapToStart || wrapToEnd) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/** Hide the page behind an open modal from AT and focus (FT-72). */
function hideApp() {
  const app = document.querySelector("#app");
  if (!app) return;
  app.setAttribute("aria-hidden", "true");
  app.inert = true;
}

/** Undo hideApp() when the modal closes (FT-72). */
function showApp() {
  const app = document.querySelector("#app");
  if (!app) return;
  app.removeAttribute("aria-hidden");
  app.inert = false;
}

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
  // Capture the opening control before the dedup close may move focus.
  const opener = document.activeElement;
  // Dedup guard (FT-48): close any existing instance before opening — repeated clicks must not stack modals in the DOM.
  if (activeClose) activeClose();

  const modal = el("div", "share-modal");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  // FT-72: the heading labels the dialog for screen readers.
  const titleId = `share-modal-title-${++titleSeq}`;
  modal.setAttribute("aria-labelledby", titleId);
  const content = el("div", "share-modal-content");

  const heading = el("h2", "", title);
  heading.id = titleId;
  content.appendChild(heading);

  const status = qrLengthStatus(payload);
  if (status === "refuse" || !qrFitsInCode(payload)) {
    // Payload too long for a QR (by char count or UTF-8 byte size): text only, with an explanation.
    const reason = status === "refuse"
      ? `Текст длиннее ${QR_MAX_LIMIT} символов — QR не генерируется.`
      : "Текст слишком большой для QR кода — он не может быть закодирован.";
    content.appendChild(el("p", "share-note", `${reason} Скопируйте текст вручную.`));
  } else {
    const img = el("img", "share-qr");
    img.alt = "QR код";
    content.appendChild(img);
    // FT-61: a rejected QR generation must not become an unhandled rejection — fall back to the text payload.
    generateQrDataUrl(payload)
      .then((url) => { img.src = url; })
      .catch(() => { img.replaceWith(el("p", "share-note", "Не удалось создать QR — скопируйте текст вручную.")); });
    if (status === "warn") {
      content.appendChild(el("p", "share-note warn", `Текст длиннее ${QR_WARN_LIMIT} символов — сканирование QR может быть ненадёжным.`));
    }
  }

  const area = el("textarea", "share-text");
  area.readOnly = true;
  area.value = payload;
  content.appendChild(area);

  const close = () => {
    if (activeClose !== close) return; // already closed by dedup or the close button
    activeClose = null;
    document.removeEventListener("keydown", onKey);
    modal.remove();
    showApp();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "Tab") trapTab(modal, event); // FT-72: focus stays inside the modal
  };
  document.addEventListener("keydown", onKey);
  activeClose = close;

  // FT-81: «Закрыть» — secondary action; the copy button keeps the primary style.
  const closeBtn = el("button", "btn-secondary", "Закрыть");
  closeBtn.addEventListener("click", close);
  content.appendChild(el("div", "share-modal-actions", ...copyBlock(payload), closeBtn));

  modal.appendChild(content);
  modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  document.body.appendChild(modal);
  hideApp();
  modal.tabIndex = -1; // FT-72: move focus into the dialog on open
  modal.focus();
}
