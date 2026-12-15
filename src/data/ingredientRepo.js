// CRUD repository for the ingredient catalog. Entity shape strictly follows
// AGENTS.md §2 (Ingredient). Backed by the storage adapter; no DOM, no ui imports.

import { storage } from "./storage.js";
import { listRecipes, removeIngredientItems } from "./recipeRepo.js";
import { isValidKcal, isValidNutrient } from "../domain/validation.js";

const STORAGE_KEY = "ingredients";

/**
 * @typedef {Object} Ingredient
 * @property {string} id - format `ing_<random>`
 * @property {string} name
 * @property {"perPiece"|"per100g"} unitMode
 * @property {number|null} kcalPerPiece - used only when unitMode === "perPiece", else null
 * @property {number|null} kcalPer100g - used only when unitMode === "per100g", else null (also per 100 ml)
 * @property {{protein: number|null, fat: number|null, carbs: number|null}|null} nutrients - display-only in v1; open for future keys
 */

/** Generate a unique ingredient id with the `ing_` prefix. */
function generateIngredientId() {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2, 10);
  return `ing_${rand}`;
}

/** @returns {Ingredient[]} all stored ingredients (empty array when absent/corrupt) */
function loadAll() {
  const list = storage.load(STORAGE_KEY);
  return Array.isArray(list) ? list : [];
}

/** @param {Ingredient[]} list persist the full ingredient list */
function saveAll(list) {
  storage.save(STORAGE_KEY, list);
}

/** Throw unless unitMode is one of the two known modes. */
function assertValidUnitMode(unitMode) {
  if (unitMode !== "perPiece" && unitMode !== "per100g") {
    throw new Error(`Неизвестный способ измерения: «${unitMode}»`);
  }
}

/**
 * Validate kcal for the active mode when present (absent/null is allowed);
 * the inactive slot is always forced to null.
 * @returns {[number|null, number|null]} [kcalPerPiece, kcalPer100g]
 */
function normalizeKcal(unitMode, kcalPerPiece, kcalPer100g) {
  if (unitMode === "perPiece") {
    if (kcalPerPiece != null && !isValidKcal(kcalPerPiece)) throw new Error("Калорийность за штуку: число >= 0 (ноль допустим).");
    return [kcalPerPiece ?? null, null];
  }
  if (kcalPer100g != null && !isValidKcal(kcalPer100g)) throw new Error("Калорийность на 100 г/мл: число >= 0 (ноль допустим).");
  return [null, kcalPer100g ?? null];
}

/** Duplicate-name error text (AGENTS.md §2), shown by the UI forms on rejection. */
const DUP_NAME_MESSAGE = "Ингредиент с таким названием уже есть в справочнике";

/** Find an ingredient whose trimmed lowercased name equals the given one, skipping skipId (self). @returns {Ingredient|null} */
function findNameCollision(list, name, skipId = null) {
  const target = String(name).trim().toLowerCase();
  if (target === "") return null;
  return list.find((item) => item.id !== skipId && item.name.trim().toLowerCase() === target) ?? null;
}

/** Russian labels for the known nutrient keys, used in error text. */
const NUTRIENT_LABELS = { protein: "Белки", fat: "Жиры", carbs: "Углеводы" };

/** Normalize nutrients to null or an object whose values are numbers >= 0 / null; unknown keys are preserved. */
function normalizeNutrients(nutrients) {
  if (nutrients === undefined || nutrients === null) return null;
  if (typeof nutrients !== "object" || Array.isArray(nutrients)) {
    throw new Error("Белки/жиры/углеводы: числа >= 0 или пустые поля.");
  }
  const result = {};
  for (const [key, value] of Object.entries(nutrients)) {
    if (!isValidNutrient(value)) {
      throw new Error(`${NUTRIENT_LABELS[key] ?? key}: число >= 0 или пусто`);
    }
    result[key] = value === undefined ? null : value;
  }
  return result;
}

/**
 * List all ingredients in storage order.
 * @returns {Ingredient[]}
 */
export function listIngredients() {
  return loadAll();
}

/**
 * Fetch one ingredient by id.
 * @param {string} id
 * @returns {Ingredient|null} null when not found
 */
export function getIngredient(id) {
  return loadAll().find((item) => item.id === id) ?? null;
}

/**
 * Create an ingredient and persist it. The returned entity carries the generated id.
 * Absent/null kcal is allowed; throws on empty name, unknown unitMode, invalid kcal value,
 * or a duplicate name (trim + case-insensitive against existing ingredients).
 * @param {{name: string, unitMode: "perPiece"|"per100g", kcalPerPiece?: number|null, kcalPer100g?: number|null, nutrients?: object|null}} data
 * @returns {Ingredient}
 */
export function addIngredient(data) {
  if (!data || typeof data !== "object") throw new Error("Не переданы данные ингредиента");

  const name = (typeof data.name === "string" ? data.name : "").trim();
  if (name === "") throw new Error("Укажите название ингредиента.");

  const list = loadAll();
  if (findNameCollision(list, name)) throw new Error(DUP_NAME_MESSAGE);

  assertValidUnitMode(data.unitMode);
  const [kcalPerPiece, kcalPer100g] = normalizeKcal(data.unitMode, data.kcalPerPiece, data.kcalPer100g);
  const nutrients = normalizeNutrients(data.nutrients);

  const ingredient = { id: generateIngredientId(), name, unitMode: data.unitMode, kcalPerPiece, kcalPer100g, nutrients };
  list.push(ingredient);
  saveAll(list);
  return ingredient;
}

/**
 * Update an existing ingredient. Only known fields are applied; the kcal slot of
 * the inactive mode is forced to null after merging. Renaming to a name already taken by
 * another ingredient (trim + case-insensitive) is rejected; non-name edits always pass.
 * @param {string} id
 * @param {{name?: string, unitMode?: "perPiece"|"per100g", kcalPerPiece?: number|null, kcalPer100g?: number|null, nutrients?: object|null}} patch
 * @returns {Ingredient|null} updated entity, or null when the id is not found; throws on invalid values
 */
export function updateIngredient(id, patch = {}) {
  const list = loadAll();
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const current = list[index];

  const name = "name" in patch ? (typeof patch.name === "string" ? patch.name.trim() : "") : current.name;
  if (name === "") throw new Error("Укажите название ингредиента.");
  if (name !== current.name && findNameCollision(list, name, id)) throw new Error(DUP_NAME_MESSAGE);

  const unitMode = "unitMode" in patch ? patch.unitMode : current.unitMode;
  assertValidUnitMode(unitMode);

  const kcalPerPieceIn = "kcalPerPiece" in patch ? patch.kcalPerPiece : current.kcalPerPiece;
  const kcalPer100gIn = "kcalPer100g" in patch ? patch.kcalPer100g : current.kcalPer100g;
  const [kcalPerPiece, kcalPer100g] = normalizeKcal(unitMode, kcalPerPieceIn, kcalPer100gIn);

  const nutrients = "nutrients" in patch ? normalizeNutrients(patch.nutrients) : current.nutrients;

  const updated = { ...current, name, unitMode, kcalPerPiece, kcalPer100g, nutrients };
  list[index] = updated;
  saveAll(list);
  return updated;
}

/**
 * Count recipes containing at least one item that references the given ingredient.
 * @param {string} id
 * @returns {number} number of affected recipes (0 when none or unknown id)
 */
export function countIngredientUsage(id) {
  return listRecipes().filter((recipe) => Array.isArray(recipe.items) && recipe.items.some((item) => item.ingredientId === id)).length;
}

/**
 * Delete an ingredient with cascade (AGENTS.md §2): its items are removed from every
 * referencing recipe and each affected recipe's updatedAt is refreshed BEFORE the
 * catalog entry disappears, so a crash can never leave dangling references in recipes.
 * @param {string} id
 * @returns {boolean} true when the ingredient existed and was removed; false for unknown ids (nothing changed)
 */
export function deleteIngredient(id) {
  if (!getIngredient(id)) return false;

  removeIngredientItems(id); // cascade first — recipes stay consistent even if deletion stops here

  const list = loadAll();
  saveAll(list.filter((item) => item.id !== id));
  return true;
}

/**
 * Find an ingredient by exact name equality after trim (case-sensitive).
 * @param {string} name
 * @returns {Ingredient|null} null when no match or the name is empty
 */
export function findIngredientByName(name) {
  const target = typeof name === "string" ? name.trim() : "";
  if (target === "") return null;
  return loadAll().find((item) => item.name.trim() === target) ?? null;
}
