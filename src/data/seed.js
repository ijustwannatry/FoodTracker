// First-run seeding of the ingredient catalog with a small starter set.
// Pure data layer: no DOM, only imports from domain/data (AGENTS.md §5).

import { addIngredient, listIngredients } from "./ingredientRepo.js";

/** Starter ingredients for a fresh install; values are typical per piece / 100 g(ml). */
const SEED_INGREDIENTS = [
  { name: "Вода", unitMode: "per100g", kcalPer100g: 0, nutrients: null },
  { name: "Яйцо куриное", unitMode: "perPiece", kcalPerPiece: 78, nutrients: { protein: 6.3, fat: 4.8, carbs: 0.6 } },
  { name: "Молоко", unitMode: "per100g", kcalPer100g: 52, nutrients: { protein: 2.9, fat: 3.3, carbs: 4.7 } },
  { name: "Мука пшеничная", unitMode: "per100g", kcalPer100g: 342, nutrients: { protein: 10.3, fat: 1.1, carbs: 68.4 } },
  { name: "Масло сливочное", unitMode: "per100g", kcalPer100g: 748, nutrients: { protein: 0.8, fat: 82.4, carbs: 0.6 } },
  { name: "Рис белый", unitMode: "per100g", kcalPer100g: 344, nutrients: { protein: 6.5, fat: 0.7, carbs: 78.9 } },
];

/**
 * Seed the catalog on first run; a no-op when any ingredients already exist.
 * Idempotent by design, safe to call on every app start (checklist #9).
 * @returns {number} how many ingredients were created (0 when the catalog was not empty)
 */
export function seedIfEmpty() {
  if (listIngredients().length > 0) return 0;
  for (const data of SEED_INGREDIENTS) addIngredient(data);
  return SEED_INGREDIENTS.length;
}
