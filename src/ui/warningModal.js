// Generic warning/confirm modal (FT-28): a heading plus action buttons over the page.
// FT-66: role="dialog" + aria-modal, Escape closes, focus returns to the opener.
// FT-72: focus trap (Tab/Shift+Tab cycle), aria-labelledby heading, #app hidden while open.

import { el } from "./dom.js";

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

/**
 * Open a confirm modal centered on the page. Clicking any button closes the window;
 * an optional onClick runs after close, e.g. to perform the confirmed action.
 * @param {string} title heading text
 * @param {{label: string, className?: string, onClick?: () => void}[]} actions buttons, left-to-right
 */
export function openConfirmModal(title, actions) {
  // Capture the opening control before the dedup close may move focus.
  const opener = document.activeElement;
  // Dedup guard (FT-61): close any existing instance before opening — a rapid repeated open must not stack modals (shareModal pattern).
  if (activeClose) activeClose();
  const modal = el("div", "confirm-modal");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  // FT-72: the heading labels the dialog for screen readers.
  const titleId = `confirm-modal-title-${++titleSeq}`;
  modal.setAttribute("aria-labelledby", titleId);
  const content = el("div", "confirm-modal-content");
  const heading = el("h2", "", title);
  heading.id = titleId;
  content.append(heading);
  const bar = el("div", "confirm-actions");
  const close = () => {
    if (activeClose !== close) return; // already closed by dedup or an action button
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
  for (const action of actions) {
    const btn = el("button", action.className ?? "", action.label);
    btn.addEventListener("click", () => { close(); if (action.onClick) action.onClick(); });
    bar.append(btn);
  }
  content.append(bar);
  modal.appendChild(content);
  // Backdrop click closes the window without running any action.
  modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  document.body.appendChild(modal);
  hideApp();
  modal.tabIndex = -1; // FT-72: move focus into the dialog on open
  modal.focus();
}