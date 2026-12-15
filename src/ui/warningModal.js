// Generic warning/confirm modal (FT-28): a heading plus action buttons over the page.

import { el } from "./dom.js";

/**
 * Open a confirm modal centered on the page. Clicking any button closes the window;
 * an optional onClick runs after close, e.g. to perform the confirmed action.
 * @param {string} title heading text
 * @param {{label: string, className?: string, onClick?: () => void}[]} actions buttons, left-to-right
 */
export function openConfirmModal(title, actions) {
  // Dedup guard (FT-61): close any existing instance before opening — a rapid repeated open must not stack modals (shareModal pattern).
  document.querySelectorAll(".confirm-modal").forEach((node) => node.remove());
  const modal = el("div", "confirm-modal");
  const content = el("div", "confirm-modal-content");
  content.append(el("h2", "", title));
  const bar = el("div", "confirm-actions");
  for (const action of actions) {
    const btn = el("button", action.className ?? "", action.label);
    btn.addEventListener("click", () => { modal.remove(); if (action.onClick) action.onClick(); });
    bar.append(btn);
  }
  content.append(bar);
  modal.appendChild(content);
  // Backdrop click closes the window without running any action.
  modal.addEventListener("click", (event) => { if (event.target === modal) modal.remove(); });
  document.body.appendChild(modal);
}
