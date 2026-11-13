// Recipe view screen (route #/recipe/{id}): composition and process, with kcal
// totals recomputed on every open from the current ingredient data.

import { el } from "./dom.js";
import { getRecipe } from "../data/recipeRepo.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { ceilUp, itemKcal, kcalPer100g, kcalPerServing, recipeTotalKcal } from "../domain/calculations.js";
import { openShareModal } from "./shareModal.js";
import { serializeRecipeShare } from "../share/shareFormat.js";

const UNIT_LABELS = { g: "г", ml: "мл", pc: "шт" };

/** @returns {Record<string, object>} ingredient lookup by id for kcal resolution */
function ingredientsById() {
  const map = {};
  for (const ing of listIngredients()) map[ing.id] = ing;
  return map;
}

/** Navigate to a hash route. @param {string} hash e.g. "#/recipe/rec_1/edit" */
function navigate(hash) {
  window.location.hash = hash;
}

/** One composition row: ingredient name, quantity with unit label, item kcal. */
function itemRow(item, ingredient) {
  const name = ingredient ? ingredient.name : "ингредиент не найден";
  return el(
    "div",
    "item-row",
    el("span", "item-name", name),
    el("span", "muted", `${Number(item.quantity)} ${UNIT_LABELS[item.unit] ?? item.unit}`),
    el("span", "item-kcal", `${ceilUp(itemKcal(item, ingredient))} ккал`),
  );
}

/** Metric line: per serving or per 100 g; weight has priority when both are set. */
function metricLine(total, portions, cookedWeightG) {
  const per100 = kcalPer100g(total, cookedWeightG);
  if (per100 !== null) return el("p", "recipe-metric", `Ккал на 100 г: ${per100}`);
  const perServing = kcalPerServing(total, portions);
  if (perServing !== null) return el("p", "recipe-metric", `Ккал на порцию: ${perServing}`);
  return null;
}

/** Render the recipe view screen. @param {string} id recipe id from the route */
export function renderRecipeView(id) {
  const recipe = getRecipe(id);
  if (!recipe) {
    const backBtn = el("button", "", "К списку рецептов");
    backBtn.addEventListener("click", () => navigate("#/recipes"));
    return [el("h1", "", "Рецепт не найден"), el("p", "muted", "Возможно, рецепт был удалён."), backBtn];
  }

  const byId = ingredientsById();
  const total = recipeTotalKcal(recipe, byId);

  const nodes = [el("h1", "", recipe.name)];

  // Portion / cooked weight fields are shown only with a positive value.
  if (recipe.portions !== null && recipe.portions > 0) {
    nodes.push(el("p", "muted", `Порций: ${recipe.portions}`));
  }
  if (recipe.cookedWeightG !== null && recipe.cookedWeightG > 0) {
    nodes.push(el("p", "muted", `Вес готового блюда: ${recipe.cookedWeightG} г`));
  }

  nodes.push(el("p", "recipe-total", `Итого: ${ceilUp(total)} ккал`));

  const metric = metricLine(total, recipe.portions, recipe.cookedWeightG);
  if (metric) nodes.push(metric);

  if (recipe.items.length > 0) {
    nodes.push(el("h2", "", "Состав"), ...recipe.items.map((item) => itemRow(item, byId[item.ingredientId])));
  }

  if (typeof recipe.processText === "string" && recipe.processText.trim() !== "") {
    nodes.push(el("h2", "", "Приготовление"), el("p", "", recipe.processText));
  }

  const editBtn = el("button", "", "Изменить");
  editBtn.addEventListener("click", () => navigate(`#/recipe/${id}/edit`));
  const shareBtn = el("button", "", "Поделиться");
  shareBtn.addEventListener("click", () => openShareModal(`Поделиться рецептом «${recipe.name}»`, serializeRecipeShare(recipe, byId)));
  const backBtn = el("button", "", "К списку рецептов");
  backBtn.addEventListener("click", () => navigate("#/recipes"));
  nodes.push(el("div", "screen-actions", editBtn, shareBtn, backBtn));

  return nodes;
}
