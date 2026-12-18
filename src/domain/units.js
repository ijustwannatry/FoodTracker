// Unit constants and per-unit-mode unit rules. Pure: no DOM, no data/ui imports.

/** Canonical unit codes used across the app. */
export const UNITS = Object.freeze({
  G: "g",
  ML: "ml",
  PC: "pc",
  TS: "tsp",
  TB: "tbsp",
  CUP: "cup",
});

// FT-104: fixed kitchen constants — volume units convert through ml.
// 1 tsp = 5 ml, 1 tbsp = 15 ml, 1 cup = 200 ml (user decision).
export const VOLUME_ML = Object.freeze({
  [UNITS.TS]: 5,
  [UNITS.TB]: 15,
  [UNITS.CUP]: 200,
});

/**
 * Returns the units allowed for a given ingredient `unitMode`.
 * Piece-type ingredients take only pieces; per-100g ingredients take g, ml,
 * tsp, tbsp, or cup. Volume units convert through ml (see VOLUME_ML).
 * @param {"perPiece"|"per100g"} unitMode
 * @returns {Array<string>} allowed units, empty for unknown modes
 */
export function allowedUnitsFor(unitMode) {
  if (unitMode === "perPiece") return [UNITS.PC];
  if (unitMode === "per100g") return [UNITS.G, UNITS.ML, UNITS.TS, UNITS.TB, UNITS.CUP];
  return [];
}
