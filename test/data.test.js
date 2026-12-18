// data.test.js — data-layer rules (FT-93, FP-5 coverage list).
// Node has no localStorage. A Map-backed shim backs the storage adapter.
import assert from "node:assert/strict";

const backing = new Map();
globalThis.localStorage = {
  getItem: (key) => (backing.has(key) ? backing.get(key) : null),
  setItem: (key, value) => backing.set(key, String(value)),
  removeItem: (key) => backing.delete(key),
  clear: () => backing.clear(),
};

import { allowedUnitsFor } from "../src/domain/units.js";
import { addIngredient, updateIngredient, deleteIngredient, countIngredientUsage, getIngredient, findIngredientByName, listIngredients } from "../src/data/ingredientRepo.js";
import { addRecipe, getRecipe, listRecipes } from "../src/data/recipeRepo.js";
import { validateSeed, seedIfEmpty } from "../src/data/seed.js";

// --- allowedUnitsFor (units.js) ---
assert.deepEqual(allowedUnitsFor("perPiece"), ["pc"]);
assert.deepEqual(allowedUnitsFor("per100g"), ["g", "ml", "tsp", "tbsp", "cup"]);
assert.deepEqual(allowedUnitsFor("unknown"), []);
assert.deepEqual(allowedUnitsFor(undefined), []);

// --- validateSeed: a valid v1 catalog passes ---
const goodSeed = { v: 1, type: "catalog", ingredients: [
  { name: "Яйцо", mode: "perPiece", kcal: 78, n: { p: 12.7, f: 10.6, c: 0.7 } },
  { name: "Вода", mode: "per100g", kcal: 0, n: null },
] };
assert.doesNotThrow(() => validateSeed(goodSeed));

// --- validateSeed: envelope errors ---
assert.throws(() => validateSeed(null), /повреждён/);
assert.throws(() => validateSeed({ v: 2, type: "catalog", ingredients: [] }), /повреждён/);
assert.throws(() => validateSeed({ v: 1, type: "other", ingredients: [] }), /повреждён/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: "not an array" }), /повреждён/);

// --- validateSeed: entry errors ---
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "", mode: "perPiece", kcal: 78 }] }), /нет названия/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Яйцо", mode: "perPiece", kcal: 78 }, { name: "  ЯЙЦО  ", mode: "perPiece", kcal: 10 }] }), /дублирующее имя/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Соль", mode: "cups", kcal: 78 }] }), /неверный режим/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Соль", mode: "per100g", kcal: -1 }] }), /ккал/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Соль", mode: "per100g", kcal: 100, n: { p: -1 } }] }), /КБЖУ/);
assert.throws(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Соль", mode: "per100g", kcal: 100, n: "no" }] }), /КБЖУ/);
// null nutrient values are allowed
assert.doesNotThrow(() => validateSeed({ v: 1, type: "catalog", ingredients: [{ name: "Вода", mode: "per100g", kcal: 0, n: { p: null, f: null, c: null } }] }));

// --- seedIfEmpty is idempotent (checklist #9) ---
const seeded = seedIfEmpty();
assert.ok(seeded > 0);
assert.equal(listIngredients().length, seeded);
assert.equal(seedIfEmpty(), 0); // second call adds nothing
assert.equal(listIngredients().length, seeded);

// --- ingredientRepo: name uniqueness on add (trim + case-insensitive) ---
backing.clear(); // fresh catalog for the repo tests
const egg = addIngredient({ name: "Яйцо", unitMode: "perPiece", kcalPerPiece: 78 });
assert.match(egg.id, /^ing_/);
assert.throws(() => addIngredient({ name: "яйцо", unitMode: "perPiece" }), /уже есть в справочнике/);
assert.throws(() => addIngredient({ name: "  ЯЙЦО  ", unitMode: "perPiece" }), /уже есть в справочнике/);
assert.throws(() => addIngredient({ name: "   ", unitMode: "perPiece" }), /Укажите название/);
assert.throws(() => addIngredient({ name: "Соль", unitMode: "cups" }), /Неизвестный способ измерения/);

// --- ingredientRepo: inactive kcal slot is forced to null (§2) ---
const forced = addIngredient({ name: "Мёд", unitMode: "perPiece", kcalPerPiece: 30, kcalPer100g: 999 });
assert.equal(forced.kcalPer100g, null);
assert.throws(() => addIngredient({ name: "Тесто", unitMode: "per100g", kcalPer100g: -5 }), />= 0/);
const water = addIngredient({ name: "Вода", unitMode: "per100g", kcalPer100g: 0 });
assert.equal(water.kcalPer100g, 0); // zero is valid
assert.equal(water.kcalPerPiece, null);

// --- ingredientRepo: rename rules ---
const milk = addIngredient({ name: "Молоко", unitMode: "per100g", kcalPer100g: 52 });
assert.throws(() => updateIngredient(milk.id, { name: "  Яйцо " }), /уже есть в справочнике/);
assert.equal(updateIngredient(milk.id, { name: "Молоко" }).name, "Молоко"); // rename to its own name passes
assert.equal(updateIngredient(milk.id, { name: "Обезжиренное молоко" }).name, "Обезжиренное молоко");
assert.equal(updateIngredient("ing_missing", { name: "X" }), null); // unknown id → null

// --- ingredientRepo: findIngredientByName trims, stays case-sensitive (§12) ---
assert.equal(findIngredientByName("  Яйцо  ").id, egg.id);
assert.equal(findIngredientByName("яйцо"), null);
assert.equal(findIngredientByName(""), null);

// --- cascade delete (§2): items leave every referencing recipe ---
const r1 = addRecipe({ name: "Блин 1", items: [{ ingredientId: egg.id, quantity: 2, unit: "pc" }] });
const r2 = addRecipe({ name: "Блин 2", items: [{ ingredientId: egg.id, quantity: 1, unit: "pc" }, { ingredientId: milk.id, quantity: 100, unit: "ml" }] });
const r3 = addRecipe({ name: "Каша", items: [{ ingredientId: milk.id, quantity: 50, unit: "ml" }] });
assert.equal(countIngredientUsage(egg.id), 2);
assert.equal(countIngredientUsage("ing_missing"), 0);
assert.equal(deleteIngredient(egg.id), true);
assert.equal(getIngredient(egg.id), null);
assert.equal(countIngredientUsage(egg.id), 0);
assert.equal(deleteIngredient(egg.id), false); // second delete is a no-op
assert.equal(listRecipes().length, 3); // the recipes stay, only the items go
assert.deepEqual(getRecipe(r1.id).items, []); // only item removed
assert.equal(getRecipe(r2.id).items.length, 1); // milk item kept
assert.deepEqual(getRecipe(r3.id).items, [{ ingredientId: milk.id, quantity: 50, unit: "ml" }]); // untouched recipe

// --- recipeRepo validation: quantity rules ---
assert.throws(() => addRecipe({ name: "", items: [] }), /пустым/);
assert.throws(() => addRecipe({ name: "X", items: "not an array" }), /Некорректный список/);
assert.throws(() => addRecipe({ name: "X", items: [{ ingredientId: "", quantity: 5, unit: "g" }] }), /Не указан ингредиент/);
assert.throws(() => addRecipe({ name: "X", items: [{ ingredientId: "ing_a", quantity: -1, unit: "g" }] }), />= 0/);
assert.throws(() => addRecipe({ name: "X", items: [{ ingredientId: "ing_a", quantity: NaN, unit: "g" }] }), />= 0/);
assert.throws(() => addRecipe({ name: "X", items: [{ ingredientId: "ing_a", quantity: Infinity, unit: "g" }] }), />= 0/);
assert.throws(() => addRecipe({ name: "X", items: [{ ingredientId: "ing_a", quantity: 5, unit: "kg" }] }), /Недопустимая единица/);
const zeroQty = addRecipe({ name: "Ноль", items: [{ ingredientId: "ing_a", quantity: 0, unit: "g" }] });
assert.equal(zeroQty.items[0].quantity, 0); // zero is valid (§2)

// --- recipeRepo: optional numbers (portions, cookedWeightG) ---
const opt = addRecipe({ name: "Опции", items: [], portions: 0, cookedWeightG: null });
assert.equal(opt.portions, 0);
assert.equal(opt.cookedWeightG, null);
assert.throws(() => addRecipe({ name: "X", items: [], portions: -2 }), />= 0/);
assert.throws(() => addRecipe({ name: "X", items: [], cookedWeightG: Infinity }), />= 0/);
assert.throws(() => addRecipe({ name: "X", items: [], photoId: "  " }), /идентификатор фото/);

// --- FT-94 (FP-1): duplicate ingredient ids are rejected in the data layer (§2) ---
assert.throws(() => addRecipe({ name: "Дубликат", items: [{ ingredientId: milk.id, quantity: 1, unit: "ml" }, { ingredientId: milk.id, quantity: 2, unit: "ml" }] }), /уже добавлен/);
const oneItem = addRecipe({ name: "Уникальные", items: [{ ingredientId: milk.id, quantity: 1, unit: "ml" }] });
assert.equal(oneItem.items.length, 1); // unique ids still pass

// --- FT-94 (FP-4): photoId is trimmed before it is stored ---
const withPhoto = addRecipe({ name: "Фото", items: [], photoId: "  ph_test  " });
assert.equal(withPhoto.photoId, "ph_test");
