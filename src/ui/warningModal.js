// Generic warning/confirm modal (FT-28): a heading plus action buttons over the page.
// FT-66: role="dialog" + aria-modal, Escape closes, focus returns to the opener.

import { el } from "./dom.js";

let activeClose = null; // close handler of the open instance — dedup and listener cleanup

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
  const content = el("div", "confirm-modal-content");
  content.append(el("h2", "", title));
  const bar = el("div", "confirm-actions");
  const close = () => {
    if (activeClose !== close) return; // already closed by dedup or an action button
    activeClose = null;
    document.removeEventListener("keydown", onKey);
    modal.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  const onKey = (event) => { if (event.key === "Escape") close(); };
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
}