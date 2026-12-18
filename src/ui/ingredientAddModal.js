// Ingredient add modal (FT-110): the composition editor's «Добавить ингредиент»
// button opens this window. Pattern follows warningModal.js: dedup, focus trap,
// Escape close, focus returns to the opener, #app hidden while open.

import { el } from "./dom.js";
import { addIngredient } from "../data/ingredientRepo.js";
import { createIngredientForm } from "./ingredientCatalog.js";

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
 * Open the ingredient add modal. Three actions: «Добавить» (catalog only),
 * «Добавить и выбрать» (add and select, quantity defaults to 1), «Отмена».
 * @param {(created: object, select: boolean) => void} onAdded runs after a successful add; select is true for «Добавить и выбрать»
 */
export function openIngredientAddModal(onAdded) {
  // Capture the opening control before the dedup close may move focus.
  const opener = document.activeElement;
  // Dedup guard (FT-61 pattern): a rapid repeated open must not stack modals.
  if (activeClose) activeClose();
  const modal = el("div", "confirm-modal");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  // FT-72: the heading labels the dialog for screen readers.
  const titleId = `ingredient-add-title-${++titleSeq}`;
  modal.setAttribute("aria-labelledby", titleId);
  const content = el("div", "confirm-modal-content");
  const heading = el("h2", "", "Новый ингредиент");
  heading.id = titleId;
  content.append(heading);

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

  /** Add to the catalog and close; a thrown error (duplicate name) becomes the inline form error.
   * @param {object} data @param {boolean} select */
  const tryAdd = (data, select) => {
    try {
      const created = addIngredient(data);
      close();
      onAdded(created, select);
    } catch (error) {
      return error.message; // FT-40: repo rejection shown inline, the modal stays open
    }
  };

  const form = createIngredientForm({}, (data) => tryAdd(data, false), "Добавить", [
    { label: "Добавить и выбрать", onClick: (data) => tryAdd(data, true) },
    { label: "Отмена", className: "btn-secondary", validate: false, onClick: () => close() }, // FT-114: close without validation
  ]);
  content.append(form);
  modal.appendChild(content);
  // Backdrop click closes the window without any change.
  modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  document.body.appendChild(modal);
  hideApp();
  modal.tabIndex = -1; // FT-72: move focus into the dialog on open
  modal.focus();
}