// First-run seeding of the ingredient catalog from catalog-seed.json (FT-68).
// Pure data layer: no DOM, only imports from domain/data (AGENTS.md §5).

import { addIngredient, listIngredients } from "./ingredientRepo.js";
import catalogSeed from "../../catalog-seed.json" with { type: "json" };

const SEED_MODES = new Set(["perPiece", "per100g"]);

function isNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Validate the seed file against the v1 catalog schema (§12): names unique
 * case-insensitively, mode perPiece/per100g, kcal >= 0, n.p/f/c >= 0 or null.
 * @param {unknown} data parsed catalog-seed.json content
 * @throws {Error} Russian message when the file violates the schema
 */
export function validateSeed(data) {
  if (!data || data.v !== 1 || data.type !== "catalog" || !Array.isArray(data.ingredients)) {
    throw new Error("Файл справочника повреждён: ожидается каталог формата v1.");
  }
  const seenNames = new Set();
  for (const item of data.ingredients) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (!name) throw new Error("Файл справочника повреждён: у записи нет названия.");
    const key = name.toLowerCase();
    if (seenNames.has(key)) throw new Error(`Файл справочника повреждён: дублирующее имя «${name}».`);
    seenNames.add(key);
    if (!SEED_MODES.has(item.mode)) throw new Error(`Файл справочника повреждён: неверный режим у «${name}».`);
    if (!isNonNegativeNumber(item.kcal)) throw new Error(`Файл справочника повреждён: некорректные ккал у «${name}».`);
    if (item.n != null) {
      if (typeof item.n !== "object") throw new Error(`Файл справочника повреждён: некорректное КБЖУ у «${name}».`);
      for (const value of [item.n.p, item.n.f, item.n.c]) {
        if (value != null && !isNonNegativeNumber(value)) {
          throw new Error(`Файл справочника повреждён: некорректное КБЖУ у «${name}».`);
        }
      }
    }
  }
}

/** Map a seed-file entry to the ingredient record shape used by ingredientRepo. */
function toIngredientRecord(item) {
  const nutrients = item.n == null ? null : { protein: item.n.p ?? null, fat: item.n.f ?? null, carbs: item.n.c ?? null };
  return item.mode === "perPiece"
    ? { name: item.name.trim(), unitMode: "perPiece", kcalPerPiece: item.kcal, nutrients }
    : { name: item.name.trim(), unitMode: "per100g", kcalPer100g: item.kcal, nutrients };
}

/**
 * Seed the catalog on first run from catalog-seed.json; a no-op when any
 * ingredients already exist. Idempotent by design, safe to call on every app
 * start (checklist #9).
 * @throws {Error} Russian message when the seed file violates the schema
 * @returns {number} how many ingredients were created (0 when the catalog was not empty)
 */
export function seedIfEmpty() {
  if (listIngredients().length > 0) return 0;
  validateSeed(catalogSeed);
  for (const item of catalogSeed.ingredients) addIngredient(toIngredientRecord(item));
  return catalogSeed.ingredients.length;
}
