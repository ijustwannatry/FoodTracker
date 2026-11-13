// share.test.js — smoke tests for the v1 share format (FT-17)
import assert from 'node:assert/strict';
import { serializeRecipeShare, serializeCatalogShare, parseSharePayload, mapRecipeImport, mapCatalogImport } from '../src/share/shareFormat.js';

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

assert.throws(() => parseSharePayload('{"v":1,'), /Некорректный JSON/); // broken JSON → clear error
assert.throws(() => parseSharePayload('{"v":2,"type":"recipe","name":"X","items":[],"portions":null,"weight":null,"text":""}'), /версия/);
assert.throws(() => parseSharePayload('{"v":1,"type":"other"}'), /тип/);

const cat = mapCatalogImport(parseSharePayload(serializeCatalogShare([egg, { id: 'ing_w', name: 'Вода', unitMode: 'per100g', kcalPerPiece: null, kcalPer100g: 0, nutrients: null }])), [egg]);
assert.equal(cat.additions[0].name, 'Вода'); assert.deepEqual(cat.updates[0], { id: egg.id, name: 'Яйцо', patch: { kcalPerPiece: 78, nutrients: { p: 12.7, f: 10.6, c: 0.7 } } }); // new → additions, existing → updates
const conflict = mapCatalogImport(parseSharePayload('{"v":1,"type":"catalog","ingredients":[{"name":"Яйцо","mode":"per100g","kcal":78}]}'), [egg]);
assert.equal(conflict.updates.length, 0); assert.ok(conflict.errors[0].includes('тип единицы')); // mode conflict → skipped

console.log('share.test.js: OK');
