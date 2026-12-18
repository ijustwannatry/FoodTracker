// Composition editor screen (FT-108): search bar, sorted ingredient list, selected
// items block with quantity inputs. Selection and quantities write to the recipe
// form draft (sessionStorage). Entry point is the recipe form; back returns to it.

import { el, render } from "./dom.js";
import { allowedUnitsFor } from "../domain/units.js";
import { isValidQuantity } from "../domain/validation.js";
import { listIngredients, getIngredient } from "../data/ingredientRepo.js";
import { catalogEntryHash } from "./router.js";
import { loadDraft, draftKey, UNIT_LABELS } from "./recipeForm.js";
import { openIngredientAddModal } from "./ingredientAddModal.js";
import { openConfirmModal } from "./warningModal.js";

/** Recipe id of the draft the editor edits, parsed from the entry-point hash.
 * "#/recipe/<id>/edit" gives the id; any other entry point gives null (new-recipe draft).
 * @returns {string|null} */
function entryRecipeId() {
  try {
    const m = String(catalogEntryHash() || "").match(/^#\/recipe\/([^/]+)\/edit$/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

/** Navigate to a hash route. @param {string} hash e.g. "#/recipes" */
function navigate(hash) { window.location.hash = hash; }

/** Draft quantity from an input value: empty or invalid becomes null. @param {string} raw */
function draftQuantity(raw) {
  const text = String(raw).trim();
  if (text === "") return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

/** kcal caption for a list row; «ккал не указано» when absent (picker pattern). @param {object} ing */
function kcalText(ing) {
  const value = ing.unitMode === "perPiece" ? ing.kcalPerPiece : ing.kcalPer100g;
  if (value == null) return "ккал не указано";
  return ing.unitMode === "perPiece" ? `${value} ккал/шт` : `${value} ккал/100 г (мл)`;
}

/**
 * Render the composition editor screen (route #/composition): search bar,
 * «Добавить ингредиент» button, scrollable sorted list, selected-items block.
 * @returns {Array<HTMLElement>} nodes for the router to render
 */
export function renderCompositionEditor() {
  const recipeId = entryRecipeId();
  /** Fresh sorted catalog snapshot, read per render (FT-62: one read per refresh). @returns {object[]} */
  const sortedCatalog = () => [...listIngredients()].sort((a, b) => a.name.localeCompare(b.name, "ru"));

  // Selection state: id -> { quantity: string, unit: string }. Init from the form draft.
  const selection = new Map();
  const draft = loadDraft(recipeId);
  const byId = new Map(sortedCatalog().map((ing) => [ing.id, ing]));
  for (const item of draft?.items ?? []) {
    const ing = byId.get(item?.ingredientId);
    if (!ing) continue; // dangling reference contributes nothing (never crash)
    const allowed = allowedUnitsFor(ing.unitMode);
    if (allowed.length === 0) continue; // unknown mode: no units, row impossible
    selection.set(ing.id, {
      quantity: Number.isFinite(item?.quantity) ? String(item.quantity) : "",
      unit: allowed.includes(item?.unit) ? item.unit : allowed[0],
    });
  }

  /** Persist the selection into the form draft; the other draft fields stay unchanged. */
  function persist() {
    const items = sortedCatalog().filter((ing) => selection.has(ing.id)).map((ing) => {
      const state = selection.get(ing.id);
      return { ingredientId: ing.id, quantity: draftQuantity(state.quantity), unit: state.unit };
    });
    const current = loadDraft(recipeId);
    const next = current && typeof current === "object" ? current : { name: "", items: [], portions: null, cookedWeightG: null, processText: "" };
    next.items = items;
    sessionStorage.setItem(draftKey(recipeId), JSON.stringify(next));
  }

  /** Add an ingredient to the selection, then refresh the views.
   * @param {string} id @param {string} [defaultQuantity] initial quantity text (FT-110: "1" for add-and-select) */
  function selectIngredient(id, defaultQuantity = "") {
    const ing = getIngredient(id);
    if (!ing || selection.has(id)) return;
    const allowed = allowedUnitsFor(ing.unitMode);
    selection.set(id, { quantity: defaultQuantity, unit: allowed[0] ?? "" });
    persist();
    refreshList();
    renderSelected();
  }

  /** Remove via "−": silent while the quantity is empty; a warning modal when filled (FT-28). @param {string} id */
  function removeIngredient(id) {
    const state = selection.get(id);
    if (!state) return;
    const drop = () => { selection.delete(id); persist(); refreshList(); renderSelected(); };
    if (state.quantity.trim() === "") return drop();
    openConfirmModal("Вы пытаетесь удалить используемый продукт", [
      { label: "Удалить", className: "btn-danger", onClick: drop },
      { label: "Оставить" },
    ]);
  }

  /** FT-115: remove button on a selected row. Confirmation always shows, even
   * when the quantity is empty. «Удалить» runs the same drop path as "−".
   * @param {string} id */
  function confirmRemoveSelected(id) {
    openConfirmModal("Удалить ингредиент из состава?", [
      { label: "Удалить", className: "btn-danger", onClick: () => { selection.delete(id); persist(); refreshList(); renderSelected(); } },
      { label: "Отмена" },
    ]);
  }

  /** FT-116: swap a selected ingredient in place. Quantity stays; the unit follows
   * the new ingredient when the old unit is not allowed (§2). The old ingredient
   * leaves the selection. @param {string} sourceId @param {string} targetId */
  function replaceIngredient(sourceId, targetId) {
    const state = selection.get(sourceId);
    const target = getIngredient(targetId);
    if (!state || !target || sourceId === targetId) return;
    selection.delete(sourceId);
    const allowed = allowedUnitsFor(target.unitMode);
    const unit = allowed.includes(state.unit) ? state.unit : allowed[0] ?? "";
    selection.set(targetId, { quantity: state.quantity, unit });
    persist();
    refreshList();
    renderSelected();
  }

  /** FT-116: confirm before the replace flow. «Нет» only closes the modal.
   * @param {string} sourceId */
  function confirmReplaceSelected(sourceId) {
    openConfirmModal("Заменить ингредиент на другой?", [
      { label: "Да", onClick: () => openReplaceOverlay(sourceId) },
      { label: "Нет" },
    ]);
  }

  /** FT-116: fullscreen picker overlay — search, sorted catalog list, add button.
   * An arrow click replaces the source ingredient; closing changes nothing.
   * @param {string} sourceId id of the ingredient being replaced */
  function openReplaceOverlay(sourceId) {
    const overlay = el("div", "confirm-modal");
    const content = el("div", "confirm-modal-content");
    const close = () => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (event) => { if (event.key === "Escape") close(); };

    // One picker row: name, kcal caption, stacked-arrow replace button.
    function replaceRow(ing) {
      const swapBtn = el("button", "icon-btn", el("span", "replace-glyph", el("span", "", "->"), el("span", "", "<-")));
      swapBtn.title = "Заменить на этот ингредиент";
      swapBtn.addEventListener("click", () => { replaceIngredient(sourceId, ing.id); close(); });
      return el(
        "div",
        "picker-row recipe-row",
        el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
        el("div", "picker-actions", swapBtn),
      );
    }

    const search = el("input", "list-filter");
    search.type = "search";
    search.placeholder = "Поиск ингредиента…";
    const listNode = el("div", "picker-list");
    const renderRows = () => {
      const query = search.value.trim().toLowerCase();
      const visible = sortedCatalog().filter((ing) => ing.name.toLowerCase().includes(query));
      if (visible.length === 0) return render(listNode, el("p", "muted", "Ничего не найдено"));
      render(listNode, ...visible.map(replaceRow));
    };
    search.addEventListener("input", renderRows);

    // FT-116: a newly added ingredient appears in the overlay list.
    const addBtn = el("button", "", "Добавить ингредиент");
    addBtn.addEventListener("click", () => openIngredientAddModal(() => renderRows()));

    const cancelBtn = el("button", "btn-secondary", "Отмена");
    cancelBtn.addEventListener("click", close);

    content.append(
      el("h2", "", "Заменить ингредиент"),
      search,
      addBtn,
      listNode,
      el("div", "confirm-actions", cancelBtn),
    );
    overlay.appendChild(content);
    // Backdrop click closes the window without any change (modal pattern).
    overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    renderRows();
  }

  // Search bar (display-only filter, catalog pattern).
  const searchInput = el("input", "list-filter");
  searchInput.type = "search";
  searchInput.placeholder = "Поиск ингредиента…";
  const listNode = el("div", "picker-list");

  /** One list row: "+"/"−" toggle and the eye icon, shared icon-btn classes (FT-54). */
  function listRow(ing, added) {
    const toggle = el("button", "icon-btn picker-toggle", added ? "−" : "+");
    toggle.title = added ? "Убрать из состава" : "Добавить в состав";
    toggle.addEventListener("click", () => (added ? removeIngredient(ing.id) : selectIngredient(ing.id)));
    const eye = el("button", "icon-btn eye-btn", "👁");
    eye.title = "Открыть карточку ингредиента";
    eye.addEventListener("click", () => navigate(`#/ingredient/${ing.id}`));
    const row = el(
      "div",
      added ? "picker-row recipe-row picker-added" : "picker-row recipe-row",
      el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
      el("div", "picker-actions", toggle, eye),
    );
    row.dataset.ingId = ing.id; // FT-110: focus target after a modal add
    return row;
  }

  /** Re-render the visible list rows with current "+"/"−" states. */
  function refreshList() {
    const query = searchInput.value.trim().toLowerCase();
    const visible = sortedCatalog().filter((ing) => ing.name.toLowerCase().includes(query));
    if (visible.length === 0) return render(listNode, el("p", "muted", "Ничего не найдено"));
    render(listNode, ...visible.map((ing) => listRow(ing, selection.has(ing.id))));
  }
  searchInput.addEventListener("input", refreshList);

  // Selected-items block with quantity inputs (below the list).
  const selectedNode = el("div", "items-table");
  const emptyHint = el("p", "muted item-empty", "Позиций пока нет — выберите ингредиенты в списке выше.");

  /** One selected row: name, quantity input, unit select, remove button (FT-115). */
  function selectedRow(ing) {
    const state = selection.get(ing.id);
    const qty = el("input", "item-qty");
    qty.type = "number";
    qty.min = "0";
    qty.step = "any";
    qty.inputMode = "decimal"; // FT-105: mobile keyboard offers a decimal point
    qty.value = state.quantity;
    const syncQtyHighlight = () => {
      const raw = qty.value.trim();
      qty.classList.toggle("qty-invalid", raw === "" || !isValidQuantity(Number(raw)));
    };
    qty.addEventListener("input", () => { state.quantity = qty.value; syncQtyHighlight(); persist(); });
    const unitSelect = el("select", "item-unit");
    for (const unit of allowedUnitsFor(ing.unitMode)) {
      const opt = el("option", "", UNIT_LABELS[unit] ?? unit);
      opt.value = unit;
      unitSelect.append(opt);
    }
    unitSelect.value = state.unit;
    unitSelect.addEventListener("change", () => { state.unit = unitSelect.value; persist(); });
    syncQtyHighlight();
    // FT-115: shared icon-btn size (§2); removal always confirms first.
    const removeBtn = el("button", "icon-btn", "−");
    removeBtn.title = "Убрать из состава";
    removeBtn.addEventListener("click", () => confirmRemoveSelected(ing.id));
    // FT-116: replace button — the stacked-arrow glyph swaps the ingredient.
    const replaceBtn = el("button", "icon-btn", el("span", "replace-glyph", el("span", "", "->"), el("span", "", "<-")));
    replaceBtn.title = "Заменить ингредиент";
    replaceBtn.addEventListener("click", () => confirmReplaceSelected(ing.id));
    return el("div", "item-row", el("span", "item-name recipe-name", ing.name), qty, unitSelect, removeBtn, replaceBtn);
  }

  /** Re-render the selected-items block in catalog name order. */
  function renderSelected() {
    const selected = sortedCatalog().filter((ing) => selection.has(ing.id));
    if (selected.length === 0) return render(selectedNode, emptyHint);
    render(selectedNode, ...selected.map(selectedRow));
  }

  // FT-110: the add form lives in a modal window (ingredientAddModal.js).
  const addBtn = el("button", "", "Добавить ингредиент");
  addBtn.addEventListener("click", () => openIngredientAddModal(handleAdded));

  /** Scroll the ingredient row into view and focus its toggle button (FT-110). @param {string} id */
  function focusRow(id) {
    const row = listNode.querySelector(`[data-ing-id="${id}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    const toggle = row.querySelector("button");
    if (toggle) toggle.focus();
  }

  /** Modal add result: show the new ingredient in the sorted list and focus it;
   * select it with quantity 1 when asked (FT-110). @param {object} created @param {boolean} select */
  function handleAdded(created, select) {
    if (select) selectIngredient(created.id, "1");
    else refreshList();
    focusRow(created.id);
  }

  refreshList();
  renderSelected();

  const backBtn = el("button", "btn-secondary", "Назад");
  backBtn.addEventListener("click", () => navigate(catalogEntryHash()));
  // FT-108: the unit info plate moved here — quantities are entered on this screen.
  const infoPlate = el("p", "muted", "ч.л. = 5 мл · ст.л. = 15 мл · стакан = 200 мл");

  return [
    el("h1", "", "Состав рецепта"),
    el("div", "screen-actions", backBtn),
    searchInput,
    addBtn,
    listNode,
    infoPlate,
    selectedNode,
  ];
}
