// Compact recipe list — main screen of FoodTracker.
// Shows each recipe's name and total kcal (always computed at render time),
// plus quick links to "New recipe" and "Import from JSON".

import { el } from "./dom.js";
import { listRecipes } from "../data/recipeRepo.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { ceilUp, recipeTotalKcal } from "../domain/calculations.js";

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

/** One compact row: name + total kcal, "Открыть"/"Изменить" actions. */
function recipeRow(recipe, byId) {
  const total = ceilUp(recipeTotalKcal(recipe, byId));
  const openBtn = el("button", "", "Открыть");
  openBtn.addEventListener("click", () => navigate(`#/recipe/${recipe.id}`));
  const editBtn = el("button", "", "Изменить");
  editBtn.addEventListener("click", () => navigate(`#/recipe/${recipe.id}/edit`));

  const info = [el("span", "recipe-name", recipe.name), el("span", "muted", `${total} kcal`)];
  if (recipe.photo) { // FT-32: thumbnail next to the name
    const thumb = el("img", "recipe-thumb");
    thumb.src = recipe.photo.thumb;
    thumb.alt = "";
    info.unshift(thumb);
  }

  return el(
    "div",
    "recipe-row",
    el("div", "recipe-row-info", ...info),
    el("div", "recipe-row-actions", openBtn, editBtn),
  );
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

  // Rows are spread flat so the screen returns a Node[] of elements, never a nested array.
  const body = recipes.length === 0 ? [emptyState()] : recipes.map((recipe) => recipeRow(recipe, byId));
  return [el("h1", "", "Рецепты"), el("div", "screen-actions", newBtn, importBtn), ...body];
}
