// Pure kcal calculations for recipe items and totals. No DOM, no storage.
import { UNITS } from "./units.js";
import { isValidKcal, isValidQuantity } from "./validation.js";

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

/**
 * kcal contributed by one recipe item.
 * unit pc → quantity × kcalPerPiece; g/ml → quantity / 100 × kcalPer100g.
 * Missing ingredient or invalid data → 0, never throws.
 */
export function itemKcal(item, ingredient) {
  if (!item || !ingredient) return 0;

  const qty = Number(item.quantity);
  if (!Number.isFinite(qty) || qty < 0) return 0;

  if (item.unit === UNITS.PC) {
    const kcal = ingredient.kcalPerPiece;
    return isValidKcal(kcal) ? qty * kcal : 0;
  }
  if (item.unit === UNITS.G || item.unit === UNITS.ML) {
    const kcal = ingredient.kcalPer100g;
    return isValidKcal(kcal) ? (qty / 100) * kcal : 0;
  }
  return 0;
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
