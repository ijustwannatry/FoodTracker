// share.test.js — smoke tests for the v1 share format (FT-17)
import assert from 'node:assert/strict';
import { serializeRecipeShare, serializeCatalogShare, serializeAllRecipesShare, parseSharePayload, mapRecipeImport, mapRecipesImport, mapCatalogImport } from '../src/share/shareFormat.js';

const egg = { id: 'ing_egg', name: 'Яйцо', unitMode: 'perPiece', kcalPerPiece: 78, kcalPer100g: null, nutrients: { p: 12.7, f: 10.6, c: 0.7 } };
const milk = { id: 'ing_milk', name: 'Молоко', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 52, nutrients: null };
const ingredientsById = new Map([[egg.id, egg], [milk.id, milk]]);
const recipe = { id: 'rec_omlet', name: 'Омлет', items: [{ ingredientId: egg.id, quantity: 3, unit: 'pc' }, { ingredientId: milk.id, quantity: 50, unit: 'ml' }], portions: 1, cookedWeightG: null, processText: 'Взбить, жарить 5 минут' };

const parsed = parseSharePayload(serializeRecipeShare(recipe, ingredientsById));
assert.equal(parsed.type, 'recipe');
assert.deepEqual(parsed.items[0], ['Яйцо', 3, 'pc', 78, { p: 12.7, f: 10.6, c: 0.7 }]); // round trip keeps name/qty/unit/kcal/nutrients
const r = mapRecipeImport(parsed, [egg, milk]);
assert.deepEqual(r.recipeDraft.items, [{ name: 'Яйцо', quantity: 3, unit: 'pc' }, { name: 'Молоко', quantity: 50, unit: 'ml' }]); // round trip restores items
assert.equal(r.errors.length, 0); assert.equal(r.toCreate.length, 0);

const tvorog = { id: 'ing_tv', name: 'Творог', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 233, nutrients: null };
const foreign = parseSharePayload(serializeRecipeShare({ ...recipe, items: [{ ingredientId: egg.id, quantity: 2, unit: 'pc' }, { ingredientId: tvorog.id, quantity: 100, unit: 'g' }] }, new Map([[egg.id, egg], [tvorog.id, tvorog]])));
const f = mapRecipeImport(foreign, [egg]);
assert.equal(f.matched.length, 1); assert.deepEqual(f.toCreate[0], { name: 'Творог', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 233, nutrients: null }); // foreign ingredient → toCreate
const noKcal = parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Творог",100,"g",null]],"portions":null,"weight":null,"text":""}');
assert.equal(mapRecipeImport(noKcal, [egg]).toCreate.length, 0); // no kcal → not created
const bad = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Яйцо",2,"g",78]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.equal(bad.warnings.length, 1); assert.equal(bad.recipeDraft.items[0].unit, 'pc'); // unit conflict coerced + warned

// FT-95 (FP-7): a duplicate name inside one recipe is skipped with a warning (§2)
const dupKnown = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Яйцо",2,"pc",78],["Яйцо",3,"pc",78]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.equal(dupKnown.recipeDraft.items.length, 1); assert.equal(dupKnown.warnings.length, 1); // first occurrence kept
const dupNew = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Свёкла",200,"g",80],["Свёкла",100,"g",75]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.equal(dupNew.recipeDraft.items.length, 1); assert.equal(dupNew.toCreate.length, 1); assert.equal(dupNew.warnings.length, 1); // auto-created duplicate skipped too

assert.throws(() => parseSharePayload('{"v":1,'), /Некорректный JSON/); // broken JSON → clear error
assert.throws(() => parseSharePayload('{"v":2,"type":"recipe","name":"X","items":[],"portions":null,"weight":null,"text":""}'), /версия/);
assert.throws(() => parseSharePayload('{"v":1,"type":"other"}'), /тип/);

const cat = mapCatalogImport(parseSharePayload(serializeCatalogShare([egg, { id: 'ing_w', name: 'Вода', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 0, nutrients: null }])), [egg]);
assert.equal(cat.additions[0].name, 'Вода'); assert.deepEqual(cat.updates[0], { id: egg.id, name: 'Яйцо', patch: { kcalPerPiece: 78, nutrients: { protein: 12.7, fat: 10.6, carbs: 0.7 } } }); // new → additions, existing → updates with internal keys
const eggInternal = { ...egg, nutrients: { protein: 12.7, fat: 10.6, carbs: 0.7 } }; // storage uses internal keys
assert.deepEqual(parseSharePayload(serializeRecipeShare({ ...recipe, items: [{ ingredientId: eggInternal.id, quantity: 3, unit: 'pc' }] }, new Map([[eggInternal.id, eggInternal]]))).items[0], ['Яйцо', 3, 'pc', 78, { p: 12.7, f: 10.6, c: 0.7 }]); // internal keys → external p/f/c on export
assert.deepEqual(mapCatalogImport(parseSharePayload('{"v":1,"type":"catalog","ingredients":[{"name":"Яйцо","mode":"perPiece","kcal":80,"n":{"p":13,"f":11,"c":1}}]}'), [egg]).updates[0].patch, { kcalPerPiece: 80, nutrients: { protein: 13, fat: 11, carbs: 1 } }); // external p/f/c → internal keys on import
const conflict = mapCatalogImport(parseSharePayload('{"v":1,"type":"catalog","ingredients":[{"name":"Яйцо","mode":"per100g","kcal":78}]}'), [egg]);
assert.equal(conflict.updates.length, 0); assert.ok(conflict.errors[0].includes('тип единицы')); // mode conflict → skipped

// FT-46 — bulk recipes payload (type "recipes") per AGENTS.md §12
const soup = { id: 'rec_soup', name: 'Суп', items: [{ ingredientId: egg.id, quantity: 1, unit: 'pc' }, { ingredientId: milk.id, quantity: 200, unit: 'ml' }], portions: 4, cookedWeightG: 800, processText: 'Варить 30 минут' };
assert.deepEqual(parseSharePayload(serializeAllRecipesShare([], ingredientsById)).recipes, []); // empty bulk payload is valid
const parsedBulk = parseSharePayload(serializeAllRecipesShare([recipe, soup], ingredientsById));
assert.equal(parsedBulk.type, 'recipes'); assert.equal(parsedBulk.recipes.length, 2); // envelope per §12
assert.deepEqual(parsedBulk.recipes[0], { name: 'Омлет', items: [['Яйцо', 3, 'pc', 78, { p: 12.7, f: 10.6, c: 0.7 }], ['Молоко', 50, 'ml', 52]], portions: 1, weight: null, text: 'Взбить, жарить 5 минут' }); // element = recipe payload minus v/type
assert.deepEqual(parsedBulk.recipes[1], { name: 'Суп', items: [['Яйцо', 1, 'pc', 78, { p: 12.7, f: 10.6, c: 0.7 }], ['Молоко', 200, 'ml', 52]], portions: 4, weight: 800, text: 'Варить 30 минут' }); // all recipes + nutrients kept
const bulkMapped = mapRecipesImport(parsedBulk, [egg, milk]);
assert.equal(bulkMapped.recipeDrafts.length, 2); assert.deepEqual(bulkMapped.toCreate, []); assert.deepEqual(bulkMapped.errors, []); // round trip: every recipe restored, nothing to create
assert.deepEqual(bulkMapped.recipeDrafts[1], { name: 'Суп', items: [{ name: 'Яйцо', quantity: 1, unit: 'pc' }, { name: 'Молоко', quantity: 200, unit: 'ml' }], portions: 4, cookedWeightG: 800, processText: 'Варить 30 минут' });

const borsch = parseSharePayload('{"v":1,"type":"recipes","recipes":[{"name":"Борщ","items":[["Свёкла",200,"g",80,{"p":0.8,"f":0,"c":9}]],"portions":null,"weight":null,"text":""},{"name":"Компот","items":[["Свёкла",100,"g",75]],"portions":null,"weight":null,"text":""}]}');
const bm = mapRecipesImport(borsch, [egg]); // unknown ingredient auto-created from the first recipe, reused by the second
assert.equal(bm.recipeDrafts.length, 2); assert.deepEqual(bm.errors, []);
assert.deepEqual(bm.toCreate, [{ name: 'Свёкла', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 80, nutrients: { protein: 0.8, fat: 0, carbs: 9 } }]); // first occurrence wins
assert.deepEqual(bm.recipeDrafts[1].items, [{ name: 'Свёкла', quantity: 100, unit: 'g' }]);

const badBulk = parseSharePayload('{"v":1,"type":"recipes","recipes":[42,{"name":""},{"name":"Ок","items":[["Яйцо",1,"pc",78],["Сыр",50,"g",null]],"portions":null,"weight":null,"text":""}]}');
const bbm = mapRecipesImport(badBulk, [egg]); // malformed elements skipped with clear errors; the good recipe is kept
assert.equal(bbm.recipeDrafts.length, 1); assert.deepEqual(bbm.toCreate, []);
assert.ok(bbm.errors[0].includes('неверным форматом')); assert.ok(bbm.errors[1].includes('без названия')); assert.ok(bbm.errors[2].includes('ккал'));

// FT-101: bulk import skips 0-item recipes and warns explicitly
const emptyBulk = parseSharePayload('{"v":1,"type":"recipes","recipes":[{"name":"Пусто","items":[],"portions":null,"weight":null,"text":""},{"name":"Битые","items":[["Яйцо","abc","pc",78]],"portions":null,"weight":null,"text":""},{"name":"Ок","items":[["Яйцо",1,"pc",78]],"portions":null,"weight":null,"text":""}]}');
const ebm = mapRecipesImport(emptyBulk, [egg]);
assert.equal(ebm.recipeDrafts.length, 1); assert.equal(ebm.recipeDrafts[0].name, 'Ок'); // only the recipe with a valid item stays
assert.equal(ebm.warnings.length, 2); assert.ok(ebm.warnings[0].includes('Пусто')); assert.ok(ebm.warnings[1].includes('Битые')); // one skip warning per 0-item recipe

assert.throws(() => parseSharePayload('{"v":1,"type":"recipes"}'), /массивом/); // missing recipes field → clear error
assert.throws(() => parseSharePayload('{"v":1,"type":"recipes","recipes":{"a":1}}'), /массивом/); // not an array → clear error

// FT-106: volume units (tsp/tbsp/cup) survive the export/import round trip
const oil = { id: 'ing_oil', name: 'Масло растительное', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 899, nutrients: null };
const oilRecipe = { ...recipe, id: 'rec_oil', name: 'Салат', items: [{ ingredientId: egg.id, quantity: 1, unit: 'pc' }, { ingredientId: oil.id, quantity: 1.5, unit: 'tbsp' }] };
const oilParsed = parseSharePayload(serializeRecipeShare(oilRecipe, new Map([[egg.id, egg], [oil.id, oil]])));
assert.deepEqual(oilParsed.items[1], ['Масло растительное', 1.5, 'tbsp', 899]); // decimal quantity + volume unit kept; kcal is per 100 g
const oilMapped = mapRecipeImport(oilParsed, [egg, oil]);
assert.deepEqual(oilMapped.recipeDraft.items[1], { name: 'Масло растительное', quantity: 1.5, unit: 'tbsp' }); // matched unit survives
assert.equal(oilMapped.errors.length, 0); assert.equal(oilMapped.warnings.length, 0);
const flourMapped = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"Тесто","items":[["Мука",200,"tsp",334]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.deepEqual(flourMapped.toCreate, [{ name: 'Мука', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 334, nutrients: null }]); // volume unit → per100g auto-create
const coercedTsp = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Яйцо",2,"tsp",78]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.equal(coercedTsp.warnings.length, 1); assert.equal(coercedTsp.recipeDraft.items[0].unit, 'pc'); // volume unit on a perPiece ingredient → coerced + warned
const ozErr = mapRecipeImport(parseSharePayload('{"v":1,"type":"recipe","name":"X","items":[["Соль",5,"oz",null]],"portions":null,"weight":null,"text":""}'), [egg]);
assert.equal(ozErr.recipeDraft.items.length, 0); assert.equal(ozErr.errors.length, 1); // crafted unit still rejected

