// Pure kcal calculations for recipe items and totals. No DOM, no storage.
import { UNITS, VOLUME_ML } from "./units.js";
import { isValidKcal, isValidNutrient, isValidQuantity } from "./validation.js";

/** Round up a finite number; null when x is not finite. */
export function ceilUp(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  return Math.ceil(x);
}

/** Look up an ingredient in a plain object or Map by id. */
function resolveIngredient(ingredientsById, id) {
  if (!id || !ingredientsById) return undefined;
  if (typeof ingredientsById.get === "function") return ingredientsById.get(id);
  return ingredientsById[id];
}

// FT-104: mass in grams for the per-100g path. g/ml pass through; tsp/tbsp/cup
// convert to ml via the fixed constants; an unknown unit returns null (item gives 0).
function massFor(unit, qty) {
  if (unit === UNITS.G || unit === UNITS.ML) return qty;
  const mlPerUnit = VOLUME_ML[unit];
  return typeof mlPerUnit === "number" ? qty * mlPerUnit : null;
}

/**
 * kcal contributed by one recipe item.
 * unit pc → quantity × kcalPerPiece; g/ml → quantity / 100 × kcalPer100g;
 * tsp/tbsp/cup convert to ml first, then use the per-100g path (FT-104).
 * Missing ingredient, unknown unit, or invalid data → 0, never throws.
 */
export function itemKcal(item, ingredient) {
  if (!item || !ingredient) return 0;

  const qty = Number(item.quantity);
  if (!Number.isFinite(qty) || qty < 0) return 0;

  if (item.unit === UNITS.PC) {
    const kcal = ingredient.kcalPerPiece;
    return isValidKcal(kcal) ? qty * kcal : 0;
  }
  const grams = massFor(item.unit, qty);
  if (grams === null) return 0;
  const kcalPer100 = ingredient.kcalPer100g;
  return isValidKcal(kcalPer100) ? (grams / 100) * kcalPer100 : 0;
}

/**
 * Total recipe kcal, computed on read: sum of item kcal.
 * Missing ingredient references count as 0 kcal and never crash.
 * @param {object} recipe recipe entity per AGENTS.md
 * @param {object|Map<string, object>} ingredientsById lookup by ingredient id
 */
export function recipeTotalKcal(recipe, ingredientsById) {
  if (!recipe || !Array.isArray(recipe.items)) return 0;

  let total = 0;
  for (const item of recipe.items) {
    const ingredient = resolveIngredient(ingredientsById, item && item.ingredientId);
    total += itemKcal(item, ingredient);
  }
  return total;
}

/** kcal per serving rounded up; null when portions is not > 0. */
export function kcalPerServing(total, portions) {
  if (!isValidQuantity(portions) || portions <= 0) return null;
  return ceilUp(total / portions);
}

/** kcal per 100 g of finished dish rounded up; null when weight is not > 0. */
export function kcalPer100g(total, cookedWeightG) {
  if (!isValidQuantity(cookedWeightG) || cookedWeightG <= 0) return null;
  return ceilUp((total / cookedWeightG) * 100);
}

// --- Nutrients (protein / fat / carbs) ---

/** Nutrient keys tracked by the domain layer. */
const NUTRIENT_KEYS = ["protein", "fat", "carbs"];

/** Round a finite number to one decimal place; null when x is not finite. */
export function roundToTenth(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  return Math.round(x * 10) / 10;
}

/** Nutrient object with every key set to zero. */
function zeroNutrients() {
  const out = {};
  for (const key of NUTRIENT_KEYS) out[key] = 0;
  return out;
}

/** Coerce a nutrient value: finite number >= 0, absent or invalid → 0. */
function safeValue(v) {
  return isValidNutrient(v) && typeof v === "number" ? v : 0;
}

/** Nutrients of one item (raw): pc × per-piece values; g/ml ÷100 × per-100g values; tsp/tbsp/cup convert to ml first (FT-104); unknown unit or absent data → 0. */
export function itemNutrients(item, ingredient) {
  if (!item || !ingredient) return zeroNutrients();

  const qty = Number(item.quantity);
  if (!Number.isFinite(qty) || qty < 0) return zeroNutrients();

  let factor;
  if (item.unit === UNITS.PC) {
    factor = qty;
  } else {
    const grams = massFor(item.unit, qty);
    if (grams === null) return zeroNutrients();
    factor = grams / 100;
  }

  const out = {};
  for (const key of NUTRIENT_KEYS) {
    out[key] = factor * safeValue(ingredient.nutrients && ingredient.nutrients[key]);
  }
  return out;
}

/** Total recipe nutrients per nutrient, raw sums on read; missing ingredients count as zero. */
export function recipeTotalNutrients(recipe, ingredientsById) {
  const total = zeroNutrients();
  if (!recipe || !Array.isArray(recipe.items)) return total;

  for (const item of recipe.items) {
    const part = itemNutrients(item, resolveIngredient(ingredientsById, item && item.ingredientId));
    for (const key of NUTRIENT_KEYS) total[key] += part[key];
  }
  return total;
}

/** Nutrients per serving rounded to one decimal; null when portions is not > 0. */
export function nutrientsPerServing(total, portions) {
  if (!total || !isValidQuantity(portions) || portions <= 0) return null;
  const out = {};
  for (const key of NUTRIENT_KEYS) {
    out[key] = roundToTenth(safeValue(total[key]) / portions);
  }
  return out;
}

/** Nutrients per 100 g rounded to one decimal; null when weight is not > 0. */
export function nutrientsPer100g(total, cookedWeightG) {
  if (!total || !isValidQuantity(cookedWeightG) || cookedWeightG <= 0) return null;
  const out = {};
  for (const key of NUTRIENT_KEYS) {
    out[key] = roundToTenth((safeValue(total[key]) / cookedWeightG) * 100);
  }
  return out;
}
