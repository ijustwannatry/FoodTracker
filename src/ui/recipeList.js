// Compact recipe list — main screen of FoodTracker.
// Shows each recipe's name and total kcal (always computed at render time),
// plus quick links to "New recipe", "Import from JSON" and the ingredient catalog.

import { el, render } from "./dom.js";
import { listRecipes } from "../data/recipeRepo.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { getPhoto } from "../data/photoStore.js";
import { ceilUp, kcalPer100g, kcalPerServing, recipeTotalKcal } from "../domain/calculations.js";
import { isValidQuantity } from "../domain/validation.js";
import { serializeAllRecipesShare } from "../share/shareFormat.js";
import { openShareModal } from "./shareModal.js";

/** @returns {Record<string, object>} ingredient lookup by id for kcal totals */
function ingredientsById() {
  const map = {};
  for (const ing of listIngredients()) map[ing.id] = ing;
  return map;
}

/** Navigate to a hash route. @param {string} hash e.g. "#/recipe/rec_1" */
function navigate(hash) {
  window.location.hash = hash;
}

/** FT-57: metric lines for one list row — total always; weight / per-100 g / per serving only when their data is > 0. */
function metricLines(rawTotal, recipe) {
  const lines = [`${ceilUp(rawTotal)} ккал`];

  if (isValidQuantity(recipe.cookedWeightG) && recipe.cookedWeightG > 0) {
    lines.push(`${recipe.cookedWeightG} г`, `${kcalPer100g(rawTotal, recipe.cookedWeightG)} ккал/100г`);
  }

  const perServing = kcalPerServing(rawTotal, recipe.portions);
  if (perServing !== null) lines.push(`${perServing} ккал/порцию`);

  return lines;
}

/** One compact row — the whole row is a button that opens the recipe (FT-33). */
function recipeRow(recipe, byId) {
  const rawTotal = recipeTotalKcal(recipe, byId);

  // FT-56: fixed three-column grid (thumb | name | metrics) keeps every row the same width.
  const thumbCell = el("span", "recipe-thumb-cell");
  if (recipe.photoId) { // FT-50: thumbnail is fetched from IndexedDB after mount
    getPhoto(recipe.photoId).then((data) => {
      if (!thumbCell.isConnected || !data) return;
      const thumb = el("img", "recipe-thumb");
      thumb.src = data.thumb;
      thumb.alt = "";
      thumbCell.replaceWith(thumb);
    }).catch(() => {});
  }

  // FT-57: total kcal always; weight and per-100 g / per-serving values only when their data is > 0.
  const metrics = el("span", "muted recipe-metrics", ...metricLines(rawTotal, recipe).map((line) => el("span", "recipe-metric", line)));

  const row = el("button", "recipe-row recipe-list-row", thumbCell, el("span", "recipe-name", recipe.name), metrics);
  row.addEventListener("click", () => navigate(`#/recipe/${recipe.id}`));
  return row;
}

/** Empty state shown when there are no recipes yet. */
function emptyState() {
  const newBtn = el("button", "", "Создать первый рецепт");
  newBtn.addEventListener("click", () => navigate("#/recipe/new"));
  return el("div", "empty-state", el("p", "muted", "Пока нет рецептов."), newBtn);
}

/** FT-78: display-only name filter — re-renders only the rows container; empty filter result shows .empty-state. */
function renderRows(rowsNode, recipes, byId, query) {
  const visible = query === "" ? recipes : recipes.filter((recipe) => recipe.name.toLowerCase().includes(query));
  if (visible.length === 0) {
    render(rowsNode, el("div", "empty-state", el("p", "muted", "Ничего не найдено")));
    return;
  }
  render(rowsNode, ...visible.map((recipe) => recipeRow(recipe, byId)));
}

/** Render the compact recipe list screen. @returns {Node[]} nodes for #app */
export function renderRecipeScreen() {
  const recipes = listRecipes();
  const byId = ingredientsById();

  const newBtn = el("button", "", "Новый рецепт");
  newBtn.addEventListener("click", () => navigate("#/recipe/new"));
  const importBtn = el("button", "btn-secondary", "Импорт из JSON");
  importBtn.addEventListener("click", () => navigate("#/import"));
  const catalogBtn = el("button", "btn-secondary", "Справочник ингредиентов");
  catalogBtn.addEventListener("click", () => navigate("#/ingredients"));

  // FT-47: bulk export of all recipes into one share payload (type "recipes").
  const actions = [newBtn, importBtn, catalogBtn];
  if (recipes.length) {
    const exportAllBtn = el("button", "btn-secondary", "Экспорт всех рецептов");
    exportAllBtn.addEventListener("click", () => openShareModal("Все рецепты", serializeAllRecipesShare(recipes, byId)));
    actions.push(exportAllBtn);
  }

  // Rows are spread flat so the screen returns a Node[] of elements, never a nested array.
  const head = [el("h1", "", "Рецепты"), el("div", "screen-actions screen-actions-main", ...actions)];
  if (recipes.length === 0) return [...head, emptyState()];

  // FT-78: display-only name filter — storage is never modified by the filter.
  const searchInput = el("input", "list-filter");
  searchInput.type = "search";
  searchInput.placeholder = "Поиск рецепта…";
  const rowsNode = el("div", "list-body");
  searchInput.addEventListener("input", () => renderRows(rowsNode, recipes, byId, searchInput.value.trim().toLowerCase()));
  renderRows(rowsNode, recipes, byId, "");
  return [...head, searchInput, rowsNode];
}
