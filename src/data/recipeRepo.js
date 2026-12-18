// CRUD repository for recipes. Entity shape strictly follows AGENTS.md §2 (Recipe).
// Backed by the storage adapter; no DOM, no ui imports. Recipes never store kcal —
// totals are always computed from ingredients on read.

import { storage } from "./storage.js";
import { generatePhotoId } from "./photo.js";
import { getPhoto, putPhoto, deletePhoto, listPhotoIds } from "./photoStore.js";
import { isValidQuantity } from "../domain/validation.js";
import { UNITS } from "../domain/units.js";

const STORAGE_KEY = "recipes";
const ALLOWED_UNITS = Object.values(UNITS); // every code in units.js (FT-104 adds tsp/tbsp/cup)

/**
 * @typedef {Object} RecipeItem
 * @property {string} ingredientId - references an Ingredient id; unknown ids count as 0 kcal on read
 * @property {number} quantity - >= 0 (zero allowed)
 * @property {"g"|"ml"|"pc"} unit
 */

/**
 * @typedef {Object} Recipe
 * @property {string} id - format `rec_<random>`
 * @property {string} name
 * @property {RecipeItem[]} items
 * @property {number|null} portions - >= 0, or null when unset
 * @property {number|null} cookedWeightG - grams of finished dish, >= 0, or null
 * @property {string} processText - cooking instructions
 * @property {string|null} photoId - id of the stored photo in IndexedDB "ft-photos", or null when absent
 * @property {number} createdAt - ms timestamp
 * @property {number} updatedAt - ms timestamp
 */

/** Generate a unique recipe id with the `rec_` prefix. */
function generateRecipeId() {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2, 10);
  return `rec_${rand}`;
}

/** @returns {Recipe[]} all stored recipes (empty array when absent/corrupt) */
function loadAll() {
  const list = storage.load(STORAGE_KEY);
  return Array.isArray(list) ? list : [];
}

/** @param {Recipe[]} list persist the full recipe list */
function saveAll(list) {
  storage.save(STORAGE_KEY, list);
}

/** Validate one item tuple: ingredientId string, quantity >= 0, unit in g/ml/pc. */
function normalizeItem(item) {
  if (!item || typeof item !== "object") throw new Error("Некорректная позиция рецепта");

  const ingredientId = typeof item.ingredientId === "string" ? item.ingredientId.trim() : "";
  if (ingredientId === "") throw new Error("Не указан ингредиент позиции");

  if (!isValidQuantity(item.quantity)) throw new Error("Некорректное количество: число >= 0");

  if (!ALLOWED_UNITS.includes(item.unit)) {
    throw new Error(`Недопустимая единица измерения: «${item.unit}». Допустимы: г, мл, шт`);
  }

  return { ingredientId, quantity: item.quantity, unit: item.unit };
}

/** @returns {RecipeItem[]} normalized items array; duplicate ingredient ids are rejected (§2) */
function normalizeItems(items) {
  if (!Array.isArray(items)) throw new Error("Некорректный список позиций рецепта");
  const result = items.map(normalizeItem);
  const seen = new Set();
  for (const item of result) {
    if (seen.has(item.ingredientId)) throw new Error("Ингредиент уже добавлен в рецепт");
    seen.add(item.ingredientId);
  }
  return result;
}

/** Optional non-negative number (portions, cookedWeightG): null/undefined → null. */
function normalizeOptionalNumber(value, label) {
  if (value === undefined || value === null) return null;
  if (!isValidQuantity(value)) throw new Error(`Поле «${label}»: число >= 0 или пусто`);
  return value;
}

/** @returns {string} trimmed name */
function normalizeName(name) {
  const result = typeof name === "string" ? name.trim() : "";
  if (result === "") throw new Error("Название рецепта не может быть пустым.");
  return result;
}

/** Validate the optional photo id: a non-empty string (trimmed), or null when absent. */
function normalizePhotoId(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.trim() === "") throw new Error("Некорректный идентификатор фото");
  return value.trim();
}

/**
 * List all recipes in storage order.
 * @returns {Recipe[]}
 */
export function listRecipes() {
  return loadAll();
}

/**
 * Fetch one recipe by id.
 * @param {string} id
 * @returns {Recipe|null} null when not found
 */
export function getRecipe(id) {
  return loadAll().find((item) => item.id === id) ?? null;
}

/**
 * Create a recipe and persist it. The returned entity carries the generated id
 * and createdAt/updatedAt timestamps. Throws on invalid input (empty name, bad items).
 * @param {{name: string, items?: RecipeItem[], portions?: number|null, cookedWeightG?: number|null, processText?: string, photoId?: string|null}} data
 * @returns {Recipe}
 */
export function addRecipe(data) {
  if (!data || typeof data !== "object") throw new Error("Не переданы данные рецепта");

  const name = normalizeName(data.name);
  const items = normalizeItems(data.items ?? []);
  const portions = normalizeOptionalNumber(data.portions, "Порции");
  const cookedWeightG = normalizeOptionalNumber(data.cookedWeightG, "Готовое блюдо, г");
  const processText = typeof data.processText === "string" ? data.processText : "";
  const photoId = normalizePhotoId(data.photoId ?? null);

  const now = Date.now();
  const recipe = { id: generateRecipeId(), name, items, portions, cookedWeightG, processText, photoId, createdAt: now, updatedAt: now };

  const list = loadAll();
  list.push(recipe);
  saveAll(list);
  return recipe;
}

/**
 * Update an existing recipe. Only known fields are applied and re-validated after merging;
 * updatedAt is refreshed.
 * @param {string} id
 * @param {{name?: string, items?: RecipeItem[], portions?: number|null, cookedWeightG?: number|null, processText?: string, photoId?: string|null}} patch
 * @returns {Recipe|null} updated entity, or null when the id is not found; throws on invalid values
 */
export function updateRecipe(id, patch = {}) {
  const list = loadAll();
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const current = list[index];

  const name = "name" in patch ? normalizeName(patch.name) : current.name;
  const items = "items" in patch ? normalizeItems(patch.items ?? []) : current.items;
  const portions = "portions" in patch ? normalizeOptionalNumber(patch.portions, "Порции") : current.portions;
  const cookedWeightG = "cookedWeightG" in patch ? normalizeOptionalNumber(patch.cookedWeightG, "Готовое блюдо, г") : current.cookedWeightG;
  const processText = "processText" in patch ? (typeof patch.processText === "string" ? patch.processText : "") : current.processText;
  const photoId = "photoId" in patch ? normalizePhotoId(patch.photoId) : (current.photoId ?? null);

  const updated = { ...current, name, items, portions, cookedWeightG, processText, photoId, updatedAt: Date.now() };
  list[index] = updated;
  saveAll(list);
  return updated;
}

/**
 * Delete a recipe by id.
 * @param {string} id
 * @returns {boolean} true when a recipe was removed, false when the id is not found
 */
export function deleteRecipe(id) {
  const list = loadAll();
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return false;

  list.splice(index, 1);
  saveAll(list);
  return true;
}

/**
 * Remove every item referencing the given ingredient id from all recipes (FT-52 cascade).
 * Each affected recipe's updatedAt is refreshed and the list is persisted only when at
 * least one recipe changed, so unused ingredients leave no side effects.
 * @param {string} ingredientId
 * @returns {number} number of recipes whose items were removed
 */
export function removeIngredientItems(ingredientId) {
  const list = loadAll();

  let affected = 0;
  for (const recipe of list) {
    if (!Array.isArray(recipe.items)) continue;
    const kept = recipe.items.filter((item) => item.ingredientId !== ingredientId);
    if (kept.length === recipe.items.length) continue;
    recipe.items = kept;
    recipe.updatedAt = Date.now();
    affected += 1;
  }

  if (affected > 0) saveAll(list);
  return affected;
}

/**
 * One-time startup migration (FT-50): move legacy embedded photos into IndexedDB.
 * A record whose blob is already stored under its photoId only has the embedded
 * `photo` key dropped; otherwise pixels are written under the existing id or a fresh
 * one before the slimmed record, so a crash never loses data; on failure the record
 * stays untouched for the next start.
 * @returns {Promise<number>} number of migrated records
 */
export async function migrateLegacyPhotos() {
  const list = loadAll();
  let migrated = 0;
  for (const recipe of list) {
    if (!recipe.photo) continue; // no embedded photo — nothing to migrate
    try {
      const stored = recipe.photoId ? await getPhoto(recipe.photoId) : null;
      if (stored) delete recipe.photo; // blob already in IndexedDB — just slim the record
      else {
        const photoId = recipe.photoId || generatePhotoId();
        await putPhoto(photoId, recipe.photo); // blob persisted before the record is slimmed
        delete recipe.photo;
        recipe.photoId = photoId;
      }
      migrated += 1;
    } catch {
      // transfer failed — leave this record untouched for the next start
    }
  }
  if (migrated > 0) saveAll(list);
  return migrated;
}

/**
 * Startup sweep (FT-94): delete IDB photo records that no recipe references.
 * Covers orphan paths: a failed recipe delete and a concurrent recipe delete
 * during pickPhoto. Best-effort: any failure resolves to 0 and never blocks
 * startup.
 * @returns {Promise<number>} number of removed orphan records
 */
export async function sweepOrphanPhotos() {
  try {
    const referenced = new Set(loadAll().map((recipe) => recipe.photoId).filter(Boolean));
    const ids = await listPhotoIds();
    let removed = 0;
    for (const id of ids) {
      if (!referenced.has(id)) {
        await deletePhoto(id);
        removed += 1;
      }
    }
    return removed;
  } catch {
    return 0; // best-effort — startup must never block on photo cleanup
  }
}
