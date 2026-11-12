// Unit constants and per-unit-mode unit rules. Pure: no DOM, no data/ui imports.

/** Canonical unit codes used across the app. */
export const UNITS = Object.freeze({
  G: "g",
  ML: "ml",
  PC: "pc",
});

/**
 * Returns the units allowed for a given ingredient `unitMode`.
 * Piece-type ingredients take only pieces; per-100g ingredients take grams or ml.
 * @param {"perPiece"|"per100g"} unitMode
 * @returns {Array<"g"|"ml"|"pc">} allowed units, empty for unknown modes
 */
export function allowedUnitsFor(unitMode) {
  if (unitMode === "perPiece") return [UNITS.PC];
  if (unitMode === "per100g") return [UNITS.G, UNITS.ML];
  return [];
}
