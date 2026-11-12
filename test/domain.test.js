import assert from "node:assert/strict";
import {
  itemKcal,
  recipeTotalKcal,
  kcalPerServing,
  kcalPer100g,
  ceilUp,
} from "../src/domain/calculations.js";

// --- piece-type ingredient (egg) ---
const egg = { id: "ing_egg", name: "Яйцо", unitMode: "perPiece", kcalPerPiece: 78, kcalPer100g: null };
assert.equal(itemKcal({ quantity: 3, unit: "pc" }, egg), 234);

// --- grams (flour) ---
const flour = { id: "ing_flour", name: "Мука", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 350 };
assert.equal(itemKcal({ quantity: 200, unit: "g" }, flour), 700);

// --- milliliters (milk) ---
const milk = { id: "ing_milk", name: "Молоко", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 52 };
assert.equal(itemKcal({ quantity: 50, unit: "ml" }, milk), 26);

// --- zero kcal (water) ---
const water = { id: "ing_water", name: "Вода", unitMode: "per100g", kcalPerPiece: null, kcalPer100g: 0 };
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
