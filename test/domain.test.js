import assert from "node:assert/strict";
import {
  itemKcal,
  recipeTotalKcal,
  kcalPerServing,
  kcalPer100g,
  ceilUp,
  itemNutrients,
  recipeTotalNutrients,
  nutrientsPerServing,
  nutrientsPer100g,
  roundToTenth,
} from "../src/domain/calculations.js";

/** Tolerance compare for raw float sums (binary representation noise). */
function close(actual, expected) {
  return Math.abs(actual - expected) < 1e-9;
}

// --- piece-type ingredient (egg) ---
const egg = { id: "ing_egg", name: "Яйцо", unitMode: "perPiece", kcalPerPiece: 78, kcalPer100g: null, nutrients: { protein: 6.5, fat: 5.6, carbs: 0.4 } };
assert.equal(itemKcal({ quantity: 3, unit: "pc" }, egg), 234);

// --- grams (flour) ---
const flour = { id: "ing_flour", name: "Мука", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 350, nutrients: { protein: 10.3, fat: 1.5, carbs: 70 } };
assert.equal(itemKcal({ quantity: 200, unit: "g" }, flour), 700);

// --- milliliters (milk) ---
const milk = { id: "ing_milk", name: "Молоко", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 52, nutrients: { protein: 2.9, fat: 3.3, carbs: 4.7 } };
assert.equal(itemKcal({ quantity: 50, unit: "ml" }, milk), 26);

// --- FT-104: volume units convert through the fixed constants (tsp=5, tbsp=15, cup=200 ml) ---
const oil = { id: "ing_oil", name: "Масло", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 900, nutrients: { protein: 0, fat: 100, carbs: 0 } };
assert.equal(itemKcal({ quantity: 1, unit: "tsp" }, oil), 45); // 5 ml → 0.05 × 900
assert.equal(itemKcal({ quantity: 1, unit: "tbsp" }, oil), 135); // 1 tbsp = 15 ml = 3 tsp
assert.equal(itemKcal({ quantity: 1, unit: "cup" }, oil), 1800); // 1 cup = 200 ml = 40 tsp
assert.equal(itemKcal({ quantity: 3, unit: "tsp" }, oil), itemKcal({ quantity: 1, unit: "tbsp" }, oil)); // 3 tsp = 1 tbsp
assert.equal(itemKcal({ quantity: 40, unit: "tsp" }, oil), itemKcal({ quantity: 1, unit: "cup" }, oil)); // 40 tsp = 1 cup
// nutrients use the same path: 2 tbsp = 30 ml → 0.3 × per-100g
assert.deepEqual(itemNutrients({ quantity: 2, unit: "tbsp" }, oil), { protein: 0, fat: 30, carbs: 0 });
// unknown unit → 0, never throws
assert.equal(itemKcal({ quantity: 100, unit: "oz" }, oil), 0);
assert.deepEqual(itemNutrients({ quantity: 100, unit: "oz" }, oil), { protein: 0, fat: 0, carbs: 0 });
// crafted unit values → 0, never throws (prototype keys must not resolve)
assert.equal(itemKcal({ quantity: 100, unit: "toString" }, oil), 0);
assert.equal(itemKcal({ quantity: 100, unit: "__proto__" }, oil), 0);
assert.equal(itemKcal({ quantity: 100, unit: null }, oil), 0);

// --- zero kcal (water) ---
const water = { id: "ing_water", name: "Вода", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 0, nutrients: null };
assert.equal(itemKcal({ quantity: 500, unit: "ml" }, water), 0);

// --- zero quantity ---
assert.equal(itemKcal({ quantity: 0, unit: "pc" }, egg), 0);

// --- missing ingredient → 0 ---
const recipe = { items: [{ ingredientId: "ing_missing", quantity: 5, unit: "pc" }] };
assert.equal(recipeTotalKcal(recipe, {}), 0);

// --- recipe total with multiple items ---
const multiRecipe = {
  items: [
    { ingredientId: "ing_egg", quantity: 2, unit: "pc" },
    { ingredientId: "ing_milk", quantity: 100, unit: "ml" },
  ],
};
const byId = { ing_egg: egg, ing_milk: milk };
assert.equal(recipeTotalKcal(multiRecipe, byId), 208); // 156 + 52

// --- ceil per serving (fractional) ---
assert.equal(kcalPerServing(100, 3), 34); // ceil(33.33…) = 34
assert.equal(kcalPerServing(100, 0), null);
assert.equal(kcalPerServing(100, null), null);

// --- ceil per 100 g (fractional) ---
assert.equal(kcalPer100g(500, 300), 167); // ceil(166.67…) = 167
assert.equal(kcalPer100g(500, 0), null);
assert.equal(kcalPer100g(500, null), null);

// --- ceilUp edge cases ---
assert.equal(ceilUp(0), 0);
assert.equal(ceilUp(2.1), 3);
assert.equal(ceilUp(null), null);
assert.equal(ceilUp(NaN), null);

// --- itemNutrients: piece-type ingredient (egg ×3) ---
const eggN = itemNutrients({ quantity: 3, unit: "pc" }, egg);
assert.ok(close(eggN.protein, 19.5)); // 3 × 6.5
assert.ok(close(eggN.fat, 16.8)); // 3 × 5.6
assert.ok(close(eggN.carbs, 1.2)); // 3 × 0.4

// --- itemNutrients: grams (flour ×200g) ---
assert.deepEqual(itemNutrients({ quantity: 200, unit: "g" }, flour), { protein: 20.6, fat: 3, carbs: 140 }); // 2 × per-100g

// --- itemNutrients: milliliters (milk ×50ml) ---
assert.deepEqual(itemNutrients({ quantity: 50, unit: "ml" }, milk), { protein: 1.45, fat: 1.65, carbs: 2.35 }); // 0.5 × per-100g

// --- itemNutrients: absent nutrients → zeros (water) ---
assert.deepEqual(itemNutrients({ quantity: 500, unit: "ml" }, water), { protein: 0, fat: 0, carbs: 0 });

// --- itemNutrients: partial nulls count as 0 ---
const half = { id: "ing_half", name: "Тест", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 100, nutrients: { protein: 5, fat: null } };
assert.deepEqual(itemNutrients({ quantity: 100, unit: "g" }, half), { protein: 5, fat: 0, carbs: 0 });

// --- recipeTotalNutrients (raw sums; egg ×2 + milk ×100ml) ---
const multiN = recipeTotalNutrients(multiRecipe, byId);
assert.ok(close(multiN.protein, 15.9)); // 2 × 6.5 + 2.9
assert.ok(close(multiN.fat, 14.5)); // 2 × 5.6 + 3.3
assert.ok(close(multiN.carbs, 5.5)); // 2 × 0.4 + 4.7

// --- recipeTotalNutrients: missing ingredient → zeros ---
assert.deepEqual(recipeTotalNutrients({ items: [{ ingredientId: "ing_missing", quantity: 5, unit: "pc" }] }, {}), { protein: 0, fat: 0, carbs: 0 });

// --- roundToTenth ---
assert.equal(roundToTenth(1.234), 1.2);
assert.equal(roundToTenth(1.25), 1.3); // halves up
assert.equal(roundToTenth(null), null);

// --- nutrientsPerServing (rounded to one decimal) ---
assert.deepEqual(nutrientsPerServing(multiN, 4), { protein: 4, fat: 3.6, carbs: 1.4 });
assert.equal(nutrientsPerServing(multiN, 0), null);
assert.equal(nutrientsPerServing(multiN, null), null);

// --- nutrientsPer100g (rounded to one decimal) ---
assert.deepEqual(nutrientsPer100g(multiN, 300), { protein: 5.3, fat: 4.8, carbs: 1.8 });
assert.equal(nutrientsPer100g(multiN, 0), null);
assert.equal(nutrientsPer100g(multiN, null), null);
