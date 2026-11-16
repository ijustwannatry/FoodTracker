// Recipe view screen (route #/recipe/{id}): composition and process, with kcal
// and nutrient totals recomputed on every open from the current ingredient data.

import { el, clear } from "./dom.js";
import { getRecipe, updateRecipe } from "../data/recipeRepo.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { ceilUp, itemKcal, kcalPer100g, kcalPerServing, nutrientsPer100g, nutrientsPerServing, recipeTotalKcal, recipeTotalNutrients, roundToTenth } from "../domain/calculations.js";
import { processPhotoFile, StorageLimitError } from "../data/photo.js";
import { openShareModal } from "./shareModal.js";
import { serializeRecipeShare } from "../share/shareFormat.js";

const UNIT_LABELS = { g: "г", ml: "мл", pc: "шт" };

/** Nutrient key → Russian label, same labels as the ingredient screens. */
const NUTRIENT_LABELS = [
  ["protein", "Белки"],
  ["fat", "Жиры"],
  ["carbs", "Углеводы"],
];

/** Nutrient fragment to one decimal: «Белки 12.4 г · Жиры 9.8 г · Углеводы 2.1 г». @param {object} nut */
function nutrientText(nut) {
  return NUTRIENT_LABELS.map(([key, label]) => `${label} ${roundToTenth(nut[key]) ?? 0} г`).join(" · ");
}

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

/** Metric lines: kcal + nutrients per serving when portions > 0 and/or per 100 g when weight > 0 (both shown together). */
function metricLines(total, nutTotal, portions, cookedWeightG) {
  const lines = [];
  const perServing = kcalPerServing(total, portions);
  if (perServing !== null) lines.push(el("p", "recipe-metric", `На порцию: ${perServing} ккал · ${nutrientText(nutrientsPerServing(nutTotal, portions))}`));
  const per100 = kcalPer100g(total, cookedWeightG);
  if (per100 !== null) lines.push(el("p", "recipe-metric", `На 100 г: ${per100} ккал · ${nutrientText(nutrientsPer100g(nutTotal, cookedWeightG))}`));
  return lines;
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
  const nutTotal = recipeTotalNutrients(recipe, byId);

  const nodes = [el("h1", "", recipe.name)];

  // FT-32: full photo with add / replace / delete controls (persisted immediately).
  const fileInput = el("input", "recipe-photo-input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.hidden = true;

  let photo = recipe.photo ?? null;
  const errorLine = el("p", "form-error");
  const photoBlock = el("div", "recipe-photo");

  function setPhotoError(message) {
    errorLine.textContent = message;
    errorLine.style.display = message ? "" : "none";
  }

  async function pickPhoto() {
    const file = fileInput.files?.[0];
    if (!file) return;
    let next = null;
    try {
      next = await processPhotoFile(file);
      const updated = updateRecipe(id, { photo: next });
      setPhotoError(updated ? "" : "Рецепт не найден.");
      if (updated) photo = next;
    } catch (err) {
      setPhotoError(err instanceof StorageLimitError ? "Хранилище почти заполнено — фото не сохранено." : `Не удалось обработать фото: ${err.message}`);
    } finally {
      fileInput.value = "";
      renderPhoto();
    }
  }

  function removePhoto() {
    try {
      const updated = updateRecipe(id, { photo: null });
      if (updated) photo = null;
      setPhotoError(updated ? "" : "Рецепт не найден.");
    } catch (err) {
      setPhotoError(`Не удалось удалить фото: ${err.message}`);
    } finally {
      renderPhoto();
    }
  }

  function renderPhoto() {
    clear(photoBlock);
    if (photo) {
      const img = el("img", "recipe-photo-full");
      img.src = photo.full;
      img.alt = `Фото блюда «${recipe.name}»`;
      const replaceBtn = el("button", "", "Заменить фото");
      replaceBtn.addEventListener("click", () => fileInput.click());
      const deleteBtn = el("button", "", "Удалить фото");
      deleteBtn.addEventListener("click", removePhoto);
      photoBlock.append(img, el("div", "recipe-photo-actions", replaceBtn, deleteBtn), errorLine, fileInput);
    } else {
      const addBtn = el("button", "", "Добавить фото");
      addBtn.addEventListener("click", () => fileInput.click());
      photoBlock.append(addBtn, errorLine, fileInput);
    }
  }

  fileInput.addEventListener("change", pickPhoto);
  renderPhoto();
  nodes.push(photoBlock);

  // Portion / cooked weight fields are shown only with a positive value.
  if (recipe.portions !== null && recipe.portions > 0) {
    nodes.push(el("p", "muted", `Порций: ${recipe.portions}`));
  }
  if (recipe.cookedWeightG !== null && recipe.cookedWeightG > 0) {
    nodes.push(el("p", "muted", `Вес готового блюда: ${recipe.cookedWeightG} г`));
  }

  nodes.push(el("p", "recipe-total", `Итого: ${ceilUp(total)} ккал · ${nutrientText(nutTotal)}`));

  nodes.push(...metricLines(total, nutTotal, recipe.portions, recipe.cookedWeightG));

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
