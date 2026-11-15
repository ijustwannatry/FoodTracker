// Ingredient picker for recipe forms: search, select or quick-create an ingredient.

import { el, render } from "./dom.js";
import { listIngredients, addIngredient } from "../data/ingredientRepo.js";
import { createIngredientForm } from "./ingredientCatalog.js";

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

/** One search-result row with a "+"/"−" toggle button. @param {boolean} added true if the ingredient is in the recipe */
function pickerRow(ing, added, onToggle) {
  const toggle = el("button", "picker-toggle", added ? "−" : "+");
  toggle.title = added ? "Убрать из рецепта" : "Добавить в рецепт";
  toggle.addEventListener("click", () => onToggle(ing.id, added));
  return el(
    "div",
    added ? "picker-row recipe-row picker-added" : "picker-row recipe-row",
    el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
    toggle,
  );
}

/**
 * Build the ingredient picker widget with per-row "+"/"−" toggles and highlight (FT-27).
 * @param {{onPick: (ingredientId: string) => void, getSelectedIds: () => Iterable<string>, onRemove: (ingredientId: string) => boolean}} api
 *   onPick adds an item row; getSelectedIds lists ingredients already in the recipe form;
 *   onRemove deletes a row whose quantity is empty and returns true when it did.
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

  /** Remove via "−"; the form only removes rows with an empty quantity (FT-27). @param {string} id */
  function remove(id) {
    if (api.onRemove(id)) refresh();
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

  const addToggle = el("button", "", "+ Добавить новый");
  const addWrap = el("div", "picker-add");
  addWrap.style.display = "none";
  let formBuilt = false; // shared form is built lazily on first open

  addToggle.addEventListener("click", () => {
    if (!formBuilt) {
      addWrap.append(
        createIngredientForm({}, (data) => {
          const created = addIngredient(data);
          pick(created.id);
        }, "Добавить и выбрать"),
      );
      formBuilt = true;
    }
    addWrap.style.display = addWrap.style.display === "none" ? "" : "none";
  });

  refresh();

  return el("div", "ingredient-picker", searchInput, listNode, addToggle, addWrap);
}
