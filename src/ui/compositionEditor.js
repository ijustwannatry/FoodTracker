// Composition editor screen (FT-108): search bar, sorted ingredient list, selected
// items block with quantity inputs. Selection and quantities write to the recipe
// form draft (sessionStorage). Entry point is the recipe form; back returns to it.

import { el, render } from "./dom.js";
import { allowedUnitsFor } from "../domain/units.js";
import { isValidQuantity } from "../domain/validation.js";
import { listIngredients, getIngredient, addIngredient } from "../data/ingredientRepo.js";
import { catalogEntryHash } from "./router.js";
import { loadDraft, draftKey, UNIT_LABELS } from "./recipeForm.js";
import { createIngredientForm } from "./ingredientCatalog.js";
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

  /** Add an ingredient to the selection, then refresh the views. @param {string} id */
  function selectIngredient(id) {
    const ing = getIngredient(id);
    if (!ing || selection.has(id)) return;
    const allowed = allowedUnitsFor(ing.unitMode);
    selection.set(id, { quantity: "", unit: allowed[0] ?? "" });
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
    return el(
      "div",
      added ? "picker-row recipe-row picker-added" : "picker-row recipe-row",
      el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
      el("div", "picker-actions", toggle, eye),
    );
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

  /** One selected row: name, quantity input, unit select (same controls as the form rows). */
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
    return el("div", "item-row", el("span", "item-name recipe-name", ing.name), qty, unitSelect);
  }

  /** Re-render the selected-items block in catalog name order. */
  function renderSelected() {
    const selected = sortedCatalog().filter((ing) => selection.has(ing.id));
    if (selected.length === 0) return render(selectedNode, emptyHint);
    render(selectedNode, ...selected.map(selectedRow));
  }

  // «Добавить ингредиент» button; FT-110 replaces the inline form with a modal.
  const addBtn = el("button", "", "Добавить ингредиент");
  const addWrap = el("div", "picker-add");
  addWrap.style.display = "none";
  let formBuilt = false;

  /** Tear down and hide the inline add form so the next open starts empty (FT-39 pattern). */
  function resetInlineForm() {
    addWrap.replaceChildren();
    formBuilt = false;
    addWrap.style.display = "none";
  }

  addBtn.addEventListener("click", () => {
    if (!formBuilt) {
      addWrap.append(createIngredientForm({}, (data) => {
        try {
          const created = addIngredient(data);
          selectIngredient(created.id);
          resetInlineForm();
        } catch (error) {
          return error.message; // FT-40: duplicate name stays in the open form
        }
      }, "Добавить и выбрать"));
      formBuilt = true;
    }
    addWrap.style.display = addWrap.style.display === "none" ? "" : "none";
    if (addWrap.style.display !== "none") addWrap.scrollIntoView({ block: "nearest" }); // FT-79 pattern
  });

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
    addWrap,
    listNode,
    infoPlate,
    selectedNode,
  ];
}
