// Compact recipe list — main screen of FoodTracker.
// Shows each recipe's name and total kcal (always computed at render time),
// plus quick links to "New recipe", "Import from JSON" and the ingredient catalog.

import { el } from "./dom.js";
import { listRecipes } from "../data/recipeRepo.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { getPhoto } from "../data/photoStore.js";
import { ceilUp, recipeTotalKcal } from "../domain/calculations.js";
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

/** One compact row — the whole row is a button that opens the recipe (FT-33). */
function recipeRow(recipe, byId) {
  const total = ceilUp(recipeTotalKcal(recipe, byId));

  const rowInfo = el("span", "recipe-row-info", el("span", "recipe-name", recipe.name), el("span", "muted", `${total} kcal`));

  if (recipe.photoId) { // FT-50: thumbnail is fetched from IndexedDB after mount
    getPhoto(recipe.photoId).then((data) => {
      if (!rowInfo.isConnected || !data) return;
      const thumb = el("img", "recipe-thumb");
      thumb.src = data.thumb;
      thumb.alt = "";
      rowInfo.prepend(thumb);
    }).catch(() => {});
  }

  const row = el("button", "recipe-row", rowInfo);
  row.addEventListener("click", () => navigate(`#/recipe/${recipe.id}`));
  return row;
}

/** Empty state shown when there are no recipes yet. */
function emptyState() {
  const newBtn = el("button", "", "Создать первый рецепт");
  newBtn.addEventListener("click", () => navigate("#/recipe/new"));
  return el("div", "empty-state", el("p", "muted", "Пока нет рецептов."), newBtn);
}

/** Render the compact recipe list screen. @returns {Node[]} nodes for #app */
export function renderRecipeScreen() {
  const recipes = listRecipes();
  const byId = ingredientsById();

  const newBtn = el("button", "", "Новый рецепт");
  newBtn.addEventListener("click", () => navigate("#/recipe/new"));
  const importBtn = el("button", "", "Импорт из JSON");
  importBtn.addEventListener("click", () => navigate("#/import"));
  const catalogBtn = el("button", "", "Справочник ингредиентов");
  catalogBtn.addEventListener("click", () => navigate("#/ingredients"));

  // FT-47: bulk export of all recipes into one share payload (type "recipes").
  const actions = [newBtn, importBtn, catalogBtn];
  if (recipes.length) {
    const exportAllBtn = el("button", "", "Экспорт всех рецептов");
    exportAllBtn.addEventListener("click", () => openShareModal("Все рецепты", serializeAllRecipesShare(recipes, byId)));
    actions.push(exportAllBtn);
  }

  // Rows are spread flat so the screen returns a Node[] of elements, never a nested array.
  const body = recipes.length === 0 ? [emptyState()] : recipes.map((recipe) => recipeRow(recipe, byId));
  return [el("h1", "", "Рецепты"), el("div", "screen-actions", ...actions), ...body];
}
