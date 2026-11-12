// Numeric validation rules. Zero is always valid; only negative, non-finite or
// non-numeric values are rejected. Pure: no DOM, no data/ui imports.

/** @param {*} x true when x is a finite number */
function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

/** Quantity: finite number >= 0 (zero allowed). */
export function isValidQuantity(x) {
  return isFiniteNumber(x) && x >= 0;
}

/** kcal value: finite number >= 0 (zero allowed, e.g. water). */
export function isValidKcal(x) {
  return isFiniteNumber(x) && x >= 0;
}

/** Nutrient value: finite number >= 0, or null/undefined when absent. */
export function isValidNutrient(x) {
  if (x === null || x === undefined) return true;
  return isFiniteNumber(x) && x >= 0;
}
