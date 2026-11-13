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

/** One search-result row. Click selects the ingredient and calls onPick with its id. */
function pickerRow(ing, onPick) {
  const row = el(
    "div",
    "picker-row recipe-row",
    el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", kcalText(ing))),
  );
  row.addEventListener("click", () => onPick(ing.id));
  return row;
}

/**
 * Build the ingredient picker widget.
 * @param {(ingredientId: string) => void} onPick called with the selected or newly created ingredient id
 * @returns {HTMLElement} root node to embed into a recipe form row (FT-14 consumes it)
 */
export function createIngredientPicker(onPick) {
  const searchInput = el("input", "picker-search");
  searchInput.type = "search";
  searchInput.placeholder = "Поиск ингредиента…";

  const listNode = el("div", "picker-list");

  /** Re-render matches for the current query (flat nodes, never a nested array). */
  function refresh() {
    const query = searchInput.value.trim().toLowerCase();
    const matches = listIngredients().filter((ing) => ing.name.toLowerCase().includes(query));
    if (matches.length === 0) {
      render(listNode, el("p", "muted", "Ничего не найдено — добавьте новый."));
    } else {
      render(listNode, ...matches.map((ing) => pickerRow(ing, onPick)));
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
          onPick(created.id);
        }, "Добавить и выбрать"),
      );
      formBuilt = true;
    }
    addWrap.style.display = addWrap.style.display === "none" ? "" : "none";
  });

  refresh();

  return el("div", "ingredient-picker", searchInput, listNode, addToggle, addWrap);
}
