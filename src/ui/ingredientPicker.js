// Ingredient picker for recipe forms: search, select or quick-create an ingredient.

import { el, render } from "./dom.js";
import { listIngredients, addIngredient } from "../data/ingredientRepo.js";
import { createIngredientForm } from "./ingredientCatalog.js";
import { openConfirmModal } from "./warningModal.js";

/** kcal caption for a unit mode. @param {"perPiece"|"per100g"} mode */
function kcalHint(mode) {
  return mode === "perPiece" ? "ккал/шт" : "ккал/100 г (мл)";
}

/** kcal text next to a picker row; null-safe. @param {object} ing */
function kcalText(ing) {
  const value = ing.unitMode === "perPiece" ? ing.kcalPerPiece : ing.kcalPer100g;
  if (value == null) return "ккал не указано";
  return `${value} ${kcalHint(ing.unitMode)}`;
}

/** One search-result row: a "+"/"−" toggle and an eye button opening the ingredient card. @param {boolean} added true if the ingredient is in the recipe */
function pickerRow(ing, added, onToggle) {
  // FT-54: one shared icon-btn class for identical size with the eye button.
  const toggle = el("button", "icon-btn picker-toggle", added ? "−" : "+");
  toggle.title = added ? "Убрать из рецепта" : "Добавить в рецепт";
  toggle.addEventListener("click", () => onToggle(ing.id, added));
  const eye = el("button", "icon-btn eye-btn", "👁");
  eye.title = "Открыть карточку ингредиента";
  eye.addEventListener("click", () => { window.location.hash = `#/ingredient/${ing.id}`; });
  // FT-39: "+"/"−" and the eye icon form one group at the right edge of the row.
  const actions = el("div", "picker-actions", toggle, eye);
  return el(
    "div",
    added ? "picker-row recipe-row picker-added" : "picker-row recipe-row",
    el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
    actions,
  );
}

/**
 * Build the ingredient picker widget with per-row "+"/"−" toggles and highlight (FT-27).
 * @param {{onPick: (ingredientId: string) => void, getSelectedIds: () => Iterable<string>, onRemove: (ingredientId: string) => boolean, isQuantityFilled: (ingredientId: string) => boolean, forceRemove: (ingredientId: string) => void}} api
 *   onPick adds an item row; getSelectedIds lists ingredients already in the recipe form;
 *   onRemove deletes a row whose quantity is empty and returns true when it did;
 *   isQuantityFilled reports whether a filled quantity blocks silent removal (FT-28);
 *   forceRemove deletes a row unconditionally after the warning modal confirms.
 * @returns {HTMLElement} root node to embed into a recipe form (FT-14 consumes it)
 */
export function createIngredientPicker(api) {
  const searchInput = el("input", "picker-search");
  searchInput.type = "search";
  searchInput.placeholder = "Поиск ингредиента…";

  const listNode = el("div", "picker-list");

  /** Add an ingredient to the recipe form, then re-render toggle states. @param {string} id */
  function pick(id) {
    api.onPick(id);
    refresh();
  }

  /** Remove via "−": silent while the quantity is empty; a warning modal when it is filled (FT-28). @param {string} id */
  function remove(id) {
    if (api.onRemove(id)) return refresh();
    if (!api.isQuantityFilled(id)) return; // row gone or quantity cleared — nothing to warn about
    openConfirmModal("Вы пытаетесь удалить используемый продукт", [
      { label: "Удалить", className: "btn-danger", onClick: () => { api.forceRemove(id); refresh(); } },
      { label: "Оставить" },
    ]);
  }

  /** Re-render matches with "+"/"−" state and highlight for ingredients already in the recipe. */
  function refresh() {
    const selected = new Set(api.getSelectedIds());
    const query = searchInput.value.trim().toLowerCase();
    const matches = listIngredients().filter((ing) => ing.name.toLowerCase().includes(query));
    if (matches.length === 0) {
      render(listNode, el("p", "muted", "Ничего не найдено — добавьте новый."));
    } else {
      render(listNode, ...matches.map((ing) => pickerRow(ing, selected.has(ing.id), (id, added) => (added ? remove(id) : pick(id)))));
    }
  }

  searchInput.addEventListener("input", refresh);

  // FT-103: the recipe form's single primary action is «Сохранить»; the picker
  // toggle stays secondary (FT-71 hierarchy rule: one filled button per screen).
  const addToggle = el("button", "btn-secondary", "+ Добавить новый");
  const addWrap = el("div", "picker-add");
  addWrap.style.display = "none";
  let formBuilt = false; // inline form is rebuilt fresh on every open (FT-39)

  /** Tear down and hide the inline add form so the next open starts empty (FT-39). */
  function resetInlineForm() {
    addWrap.replaceChildren();
    formBuilt = false;
    addWrap.style.display = "none";
  }

  addToggle.addEventListener("click", () => {
    if (!formBuilt) {
      addWrap.append(
        createIngredientForm({}, (data) => {
          try {
            const created = addIngredient(data);
            pick(created.id);
            resetInlineForm(); // FT-39: hide and clear after a successful add
          } catch (error) { return error.message; } // FT-40: duplicate name stays in the open form with an inline error
        }, "Добавить и выбрать"),
      );
      formBuilt = true;
    }
    addWrap.style.display = addWrap.style.display === "none" ? "" : "none";
    if (addWrap.style.display !== "none") addWrap.scrollIntoView({ block: "nearest" }); // FT-79: opened inline form fields come into view
  });

  refresh();

  return el("div", "ingredient-picker", searchInput, listNode, addToggle, addWrap);
}
