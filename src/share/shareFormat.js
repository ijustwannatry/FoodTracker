// shareFormat.js — pure serialization/parsing of the v1 share format (AGENTS.md §12).
import { allowedUnitsFor } from '../domain/units.js';

const okNum = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const NUTRIENT_KEYS = [['protein', 'p'], ['fat', 'f'], ['carbs', 'c']];
/** Stored nutrients (protein/fat/carbs, p/f/c tolerated) → v1 share {p,f,c}, or null when absent. */
function exportNutrients(n) {
  if (!n || typeof n !== 'object') return null;
  const out = {}; for (const [inner, ext] of NUTRIENT_KEYS) { const v = n[inner] ?? n[ext]; if (typeof v === 'number' && Number.isFinite(v)) out[ext] = v; }
  return Object.keys(out).length ? out : null;
}
/** Share payload nutrients ({p,f,c}, internal keys tolerated) → stored {protein,fat,carbs}, or null when absent. */
function importNutrients(n) {
  if (!n || typeof n !== 'object') return null;
  const out = {}; for (const [inner, ext] of NUTRIENT_KEYS) { const v = n[inner] ?? n[ext]; if (typeof v === 'number' && Number.isFinite(v)) out[inner] = v; }
  return Object.keys(out).length ? out : null;
}
const lookup = (m, id) => (m instanceof Map ? m.get(id) : m[id]);
// FT-106: known unit codes come from the domain layer, not a hardcoded list.
const KNOWN_UNITS = new Set([...allowedUnitsFor('perPiece'), ...allowedUnitsFor('per100g')]);

// Item tuples for the v1 share format; items with missing ingredients are skipped.
function itemTuples(items, ingredientsById) {
  const tuples = [];
  for (const it of items ?? []) {
    const ing = lookup(ingredientsById, it.ingredientId);
    if (!ing) continue;
    const kcal = it.unit === 'pc' ? ing.kcalPerPiece : ing.kcalPer100g;
    const tuple = [ing.name, it.quantity, it.unit, okNum(kcal) ? kcal : null];
    const n = exportNutrients(ing.nutrients); if (n) tuple.push(n);
    tuples.push(tuple);
  }
  return tuples;
}

// Single-recipe payload body without the v/type envelope keys.
function recipeShareBody(recipe, ingredientsById) {
  return { name: recipe.name, items: itemTuples(recipe.items, ingredientsById), portions: okNum(recipe.portions) ? recipe.portions : null, weight: okNum(recipe.cookedWeightG) ? recipe.cookedWeightG : null, text: typeof recipe.processText === 'string' ? recipe.processText : '' };
}

/** Serialize a recipe into the v1 share payload string; items with missing ingredients are skipped. */
export function serializeRecipeShare(recipe, ingredientsById) {
  return JSON.stringify({ v: 1, type: 'recipe', ...recipeShareBody(recipe, ingredientsById) });
}

/** Serialize all recipes into one v1 bulk payload (type "recipes"); each element is a recipe body without the v/type keys. */
export function serializeAllRecipesShare(recipes, ingredientsById) {
  const list = [];
  for (const r of recipes ?? []) if (r && typeof r === 'object') list.push(recipeShareBody(r, ingredientsById));
  return JSON.stringify({ v: 1, type: 'recipes', recipes: list });
}

/** Serialize the ingredient catalog into the v1 share payload string. */
export function serializeCatalogShare(ingredients) {
  const list = ingredients.map((ing) => {
    const e = { name: ing.name, mode: ing.unitMode };
    if (okNum(ing.kcalPerPiece)) e.kcal = ing.kcalPerPiece; else if (okNum(ing.kcalPer100g)) e.kcal = ing.kcalPer100g;
    const n = exportNutrients(ing.nutrients); if (n) e.n = n;
    return e;
  });
  return JSON.stringify({ v: 1, type: 'catalog', ingredients: list });
}

/** Parse a share payload string and validate the envelope; throws Error with a clear message on invalid data. */
export function parseSharePayload(text) {
  let p; try { p = JSON.parse(String(text).trim()); } catch (e) { throw new Error('Некорректный JSON: ' + e.message); }
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Ожидается JSON-объект');
  if (p.v !== 1) throw new Error('Неподдерживаемая версия формата: v=' + String(p.v));
  if (p.type === 'recipe') {
    if (typeof p.name !== 'string' || !p.name.trim()) throw new Error('Не указано название рецепта');
    if (!Array.isArray(p.items)) throw new Error('Поле items должно быть массивом'); return p;
  }
  if (p.type === 'catalog') { if (!Array.isArray(p.ingredients)) throw new Error('Поле ingredients должно быть массивом'); return p; }
  if (p.type === 'recipes') { if (!Array.isArray(p.recipes)) throw new Error('Поле recipes должно быть массивом'); return p; }
  throw new Error('Неизвестный тип полезной нагрузки: ' + String(p.type));
}

/** Map a parsed recipe payload onto the catalog → {recipeDraft, matched, toCreate, errors, warnings}. */
export function mapRecipeImport(payload, ingredients) {
  const byName = new Map(ingredients.map((i) => [String(i.name).trim(), i]));
  const draftItems = [], matched = new Set(), createMap = new Map(), errors = [], warnings = [];
  const seen = new Set(); // FT-95 (FP-7): one item per name inside a recipe (§2)
  for (const t of payload.items ?? []) {
    if (!Array.isArray(t) || t.length < 4 || typeof t[0] !== 'string' || !t[0].trim()) { errors.push('Позиция с неверным форматом пропущена'); continue; }
    const name = t[0].trim();
    if (!okNum(t[1])) { errors.push(`«${name}»: количество не указано или неверно`); continue; }
    if (!KNOWN_UNITS.has(t[2])) { errors.push(`«${name}»: неизвестная единица «${String(t[2])}»`); continue; }
    if (t[3] != null && !okNum(t[3])) { errors.push(`«${name}»: неверное значение ккал`); continue; }
    if (seen.has(name)) { warnings.push(`«${name}»: дубликат — позиция пропущена`); continue; }
    seen.add(name);
    const ex = byName.get(name);
    if (!ex) {
      if (t[3] == null) { errors.push(`«${name}»: не указано ккал — позиция пропущена`); continue; }
      const mode = t[2] === 'pc' ? 'perPiece' : 'per100g';
      if (!createMap.has(name)) createMap.set(name, { name, unitMode: mode, kcalPerPiece: t[2] === 'pc' ? t[3] : null, kcalPer100g: t[2] === 'pc' ? null : t[3], nutrients: importNutrients(t[4]) });
      draftItems.push({ name, quantity: t[1], unit: t[2] });
    } else {
      matched.add(name);
      let u = t[2]; const allowed = allowedUnitsFor(ex.unitMode);
      if (!allowed.includes(u)) { warnings.push(`«${name}»: единица «${u}» заменена на «${allowed[0]}»`); u = allowed[0]; }
      draftItems.push({ name, quantity: t[1], unit: u });
    }
  }
  return { recipeDraft: { name: payload.name.trim(), items: draftItems, portions: okNum(payload.portions) ? payload.portions : null, cookedWeightG: okNum(payload.weight) ? payload.weight : null, processText: typeof payload.text === 'string' ? payload.text : '' }, matched: [...matched], toCreate: [...createMap.values()], errors, warnings };
}

/** Map a parsed bulk-recipes payload onto the catalog → { recipeDrafts, toCreate, errors, warnings }; first occurrence wins for auto-created ingredients; recipes with 0 valid items are skipped with a warning (FT-101). */
export function mapRecipesImport(payload, ingredients) {
  const drafts = [], createMap = new Map(), errors = [], warnings = [];
  for (const r of payload.recipes ?? []) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) { errors.push('Рецепт с неверным форматом пропущен'); continue; }
    if (typeof r.name !== 'string' || !r.name.trim()) { errors.push('Рецепт без названия пропущен'); continue; }
    const label = `«${r.name.trim()}»: `;
    if (!Array.isArray(r.items)) { errors.push(label + 'Поле items должно быть массивом — рецепт пропущен'); continue; }
    const m = mapRecipeImport({ name: r.name, items: r.items, portions: r.portions, weight: r.weight, text: r.text }, [...ingredients, ...createMap.values()]);
    // FT-99: item-level messages already contain the ingredient name;
    // the recipe label would duplicate the name layer. Push them as-is.
    for (const e of m.errors) errors.push(e);
    for (const w of m.warnings) warnings.push(w);
    for (const c of m.toCreate) if (!createMap.has(c.name)) createMap.set(c.name, c);
    // FT-101: a recipe with 0 valid items is skipped and warned explicitly.
    if (!m.recipeDraft.items.length) { warnings.push(label + 'Рецепт пропущен — нет валидных позиций'); continue; }
    drafts.push(m.recipeDraft);
  }
  return { recipeDrafts: drafts, toCreate: [...createMap.values()], errors, warnings };
}

/** Map a parsed catalog payload onto the existing catalog → {additions, updates, errors}. */
export function mapCatalogImport(payload, ingredients) {
  const byName = new Map(ingredients.map((i) => [String(i.name).trim(), i]));
  const additionsMap = new Map(), updates = [], errors = [];
  for (const e of payload.ingredients ?? []) {
    if (!e || typeof e !== 'object' || typeof e.name !== 'string' || !e.name.trim()) { errors.push('Запись с неверным именем пропущена'); continue; }
    const name = e.name.trim();
    if (e.mode !== 'perPiece' && e.mode !== 'per100g') { errors.push(`«${name}»: неизвестный тип «${String(e.mode)}»`); continue; }
    if (e.kcal != null && !okNum(e.kcal)) { errors.push(`«${name}»: неверное значение ккал`); continue; }
    const ex = byName.get(name), kcal = okNum(e.kcal) ? e.kcal : null;
    if (!ex) { if (!additionsMap.has(name)) additionsMap.set(name, { name, unitMode: e.mode, kcalPerPiece: e.mode === 'perPiece' ? kcal : null, kcalPer100g: e.mode === 'per100g' ? kcal : null, nutrients: importNutrients(e.n) }); continue; }
    if (ex.unitMode !== e.mode) { errors.push(`«${name}»: тип единицы отличается от справочника — запись пропущена`); continue; }
    const patch = {};
    if (kcal != null) patch[e.mode === 'perPiece' ? 'kcalPerPiece' : 'kcalPer100g'] = kcal;
    const n = importNutrients(e.n); if (n) patch.nutrients = n;
    if (Object.keys(patch).length) updates.push({ id: ex.id, name, patch });
  }
  return { additions: [...additionsMap.values()], updates, errors };
}
