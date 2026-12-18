// Recipe form (FT-14 + FT-15): composition as text, validation, saving and edit mode.
// FT-109: inline item rows are gone; the composition editor screen edits the items.

import { el, clear } from "./dom.js";
import { isValidQuantity } from "../domain/validation.js";
import { listIngredients } from "../data/ingredientRepo.js";
import { getRecipe, addRecipe, updateRecipe } from "../data/recipeRepo.js";
import { generatePhotoId, processPhotoFile } from "../data/photo.js";
import { deletePhoto, getPhoto, putPhoto } from "../data/photoStore.js";
import { ceilUp, kcalPer100g, kcalPerServing, nutrientsPer100g, nutrientsPerServing, recipeTotalKcal, recipeTotalNutrients, roundToTenth } from "../domain/calculations.js";
import { setRecipeDraftSaver, clearRecipeDraftSaver } from "./router.js";

/** Display labels for unit codes (UI only; domain uses g/ml/pc/tsp/tbsp/cup).
 * FT-108: exported for the composition editor screen. */
export const UNIT_LABELS = Object.freeze({ pc: "шт", g: "г", ml: "мл", tsp: "ч.л.", tbsp: "ст.л.", cup: "стакан" });

/** Label for a unit code. @param {string} unit */
function unitLabel(unit) {
  return UNIT_LABELS[unit] ?? unit;
}

// FT-43: nutrient labels for the live preview — same wording as the recipe view.
const PREVIEW_NUTRIENT_LABELS = [
  ["protein", "Белки"],
  ["fat", "Жиры"],
  ["carbs", "Углеводы"],
];

/** Nutrient fragment to one decimal: «Белки 12.4 г · Жиры 9.8 г · Углеводы 2.1 г». @param {object} nut */
function nutrientText(nut) {
  return PREVIEW_NUTRIENT_LABELS.map(([key, label]) => `${label} ${roundToTenth(nut[key]) ?? 0} г`).join(" · ");
}

/** Navigate to a hash route. @param {string} hash e.g. "#/recipes" */
function navigate(hash) {
  window.location.hash = hash;
}

/** sessionStorage key for a form draft: shared for new recipes, per-recipe when editing (FT-38).
 * FT-108: exported for the composition editor screen, which writes the same draft.
 * @param {string|null} [recipeId] id of the recipe being edited; absent = new recipe */
export function draftKey(recipeId) {
  return recipeId ? `ft:recipe-form-draft:${recipeId}` : "ft:recipe-form-draft";
}

/** Read the stored form draft; null when absent or malformed (never crash on corrupted JSON).
 * FT-108: exported for the composition editor screen.
 * @param {string|null} [recipeId] id of the recipe being edited; absent = new recipe */
export function loadDraft(recipeId) {
  try {
    const raw = sessionStorage.getItem(draftKey(recipeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && Array.isArray(parsed.items) ? parsed : null;
  } catch (err) {
    return null;
  }
}

/** Read an input as a draft number: empty or invalid values become null. @param {HTMLInputElement} input */
function draftNumber(input) {
  const raw = input.value.trim();
  if (raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

/** FT-62: one Map of the catalog by id per loop — replaces per-row getIngredient
 * (each call JSON.parses the whole catalog, so per-row lookups were O(n²)).
 * @returns {Map<string, object>} */
function catalogById() {
  return new Map(listIngredients().map((ing) => [ing.id, ing]));
}

/** Validate composition items for saving: unknown ingredients are skipped, the first
 * invalid quantity becomes an error string (FT-109: items come from the draft state).
 * @param {Array<{ingredientId?: string, quantity?: number|null, unit?: string}>} sourceItems
 * @returns {{items: Array<{ingredientId: string, quantity: number, unit: string}>, error?: string}} */
function collectItems(sourceItems) {
  const items = [];
  const byId = catalogById(); // FT-62: one catalog read per loop instead of one per row
  for (const item of sourceItems) {
    if (!item) continue;
    const ing = byId.get(item.ingredientId);
    if (!ing) continue; // missing reference → skipped, never crash
    if (!isValidQuantity(item.quantity)) {
      return { items, error: `Некорректное количество в позиции «${ing.name}»` };
    }
    items.push({ ingredientId: item.ingredientId, quantity: item.quantity, unit: item.unit });
  }
  return { items };
}

/** Read an optional non-negative number input; empty means null, invalid value → error string.
 * @param {HTMLInputElement} input @param {string} label field label for the error text
 * @returns {{value?: number|null, error?: string}} */
function readOptionalNumber(input, label) {
  const raw = input.value.trim();
  if (raw === "") return { value: null };
  const num = Number(raw);
  if (!isValidQuantity(num)) return { error: `Некорректное значение поля «${label}»` };
  return { value: num };
}

/**
 * Render the recipe form screen. Create mode when recipeId is absent; edit mode
 * pre-fills name, composition and process text from an existing recipe (FT-15).
 * @param {string|null} [recipeId] id of a recipe to edit; absent = new recipe
 * @returns {Array<HTMLElement>} nodes for the router to render
 */
export function renderRecipeForm(recipeId) {
  const editing = Boolean(recipeId);
  const existing = recipeId ? getRecipe(recipeId) : null;
  if (editing && !existing) {
    return [el("h1", "", "Редактирование рецепта"), el("p", "muted", "Рецепт не найден — возможно, он был удалён.")];
  }

  // FT-38: unsaved form state survives navigation to the catalog via a sessionStorage draft.
  const draft = loadDraft(recipeId);
  // FT-83: make draft restoration visible; an empty draft (form left untouched) shows no hint.
  const draftHasContent = Boolean(draft) && Boolean(draft.name || (draft.items && draft.items.length) || draft.processText || draft.portions != null || draft.cookedWeightG != null);

  const nameInput = el("input", "recipe-name-input");
  nameInput.type = "text";
  nameInput.placeholder = "Название рецепта";
  if (draft) nameInput.value = draft.name ?? "";
  else if (existing) nameInput.value = existing.name;

  // FT-50: the recipe photo lives in IndexedDB "ft-photos"; the record stores only its id.
  const savedPhotoId = existing ? (existing.photoId ?? null) : null;
  let pendingPhoto = null; // new {full, thumb} blob picked from a file, not yet saved
  let deleteSaved = false; // user chose to drop the stored photo before saving
  let savedPhoto = null; // pixels of the stored photo, loaded for preview in edit mode
  let photoLoaded = !editing || !savedPhotoId; // create mode: nothing to load

  const fileInput = el("input", "recipe-photo-input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.hidden = true;

  const photoContent = el("div", "recipe-photo-content");

  /** Preview controls for a photo blob: image plus replace/delete buttons. @param {object} data PhotoData */
  function photoPreview(data, onDelete) {
    const img = el("img", "recipe-photo-preview");
    img.src = data.full;
    img.alt = "Фото блюда";
    const replaceBtn = el("button", "btn-secondary", "Заменить фото");
    replaceBtn.addEventListener("click", () => fileInput.click());
    const deleteBtn = el("button", "btn-secondary", "Удалить фото");
    deleteBtn.addEventListener("click", onDelete);
    return [img, replaceBtn, deleteBtn];
  }

  function renderPhotoRow() {
    clear(photoContent);
    if (pendingPhoto) {
      photoContent.append(...photoPreview(pendingPhoto, () => { pendingPhoto = null; renderPhotoRow(); }));
      return;
    }
    if (!deleteSaved && savedPhoto) {
      photoContent.append(...photoPreview(savedPhoto, () => { deleteSaved = true; renderPhotoRow(); }));
      return;
    }
    if (savedPhotoId && !photoLoaded) { // stored blob still being fetched from IndexedDB
      photoContent.append(el("p", "muted", "Фото загружается…"));
      return;
    }
    const addBtn = el("button", "btn-secondary", "Добавить фото");
    addBtn.addEventListener("click", () => fileInput.click());
    photoContent.append(addBtn);
  }

  if (savedPhotoId) { // FT-50: load the stored pixels for the preview after mount
    getPhoto(savedPhotoId).then((data) => {
      if (!photoContent.isConnected) return;
      savedPhoto = data ?? null; // absent blob keeps the id — picking a new photo replaces it
      photoLoaded = true;
      renderPhotoRow();
    }).catch(() => {
      if (photoContent.isConnected) {
        photoLoaded = true;
        renderPhotoRow();
      }
    });
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInput.value = "";
    try {
      pendingPhoto = await processPhotoFile(file);
      deleteSaved = false; // a new photo replaces the stored one, undoing a "delete" choice
    } catch (err) {
      showError(`Не удалось обработать фото: ${err.message}`);
      return;
    }
    renderPhotoRow();
  });

  renderPhotoRow();

  // FT-109: the composition is edited on the composition editor screen; the form
  // shows it as text. FT-38: a stored draft overrides the saved recipe's items.
  const sourceItems = draft ? draft.items : (existing ? existing.items : []);
  const compositionBlock = el("div", "items-table");

  /** Render the composition-as-text block: one line per item (name, quantity, unit). */
  function renderComposition() {
    clear(compositionBlock);
    if (sourceItems.length === 0) {
      compositionBlock.append(el("p", "muted item-empty", "Состав не задан"));
      return;
    }
    const byId = catalogById(); // FT-62: one catalog read per render
    for (const item of sourceItems) {
      if (!item) continue;
      const ing = byId.get(item.ingredientId);
      const name = ing ? ing.name : "Неизвестный ингредиент";
      const qtyText = item.quantity != null ? ` — ${item.quantity} ${unitLabel(item.unit)}` : "";
      compositionBlock.append(el("div", "item-row", el("span", "item-name recipe-name", name), el("span", "muted", qtyText)));
    }
  }
  renderComposition();

  // FT-43: live kcal + nutrient preview, recalculated on every item or quantity change.
  const previewBlock = el("div", "recipe-preview");

  /** Current value of an optional number input for the preview; empty or invalid → null. @param {HTMLInputElement} input */
  function inputValue(input) {
    const raw = input.value.trim();
    if (raw === "") return null;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }

  /** FT-43: recompute the dish totals from the current form state into previewBlock. */
  function updatePreview() {
    const items = [];
    const byId = catalogById(); // FT-62: one catalog read per preview instead of one per row
    for (const item of sourceItems) {
      if (!item) continue;
      const ing = byId.get(item.ingredientId);
      if (!ing) continue; // unknown items contribute nothing and never crash
      items.push({ ingredientId: item.ingredientId, quantity: item.quantity ?? 0, unit: item.unit });
    }
    const total = recipeTotalKcal({ items }, byId);
    const nutTotal = recipeTotalNutrients({ items }, byId);
    clear(previewBlock);
    previewBlock.append(el("p", "recipe-total", `Итого: ${ceilUp(total)} ккал · ${nutrientText(nutTotal)}`));
    const portions = inputValue(portionsInput);
    const weight = inputValue(weightInput);
    const perServing = kcalPerServing(total, portions);
    if (perServing !== null) previewBlock.append(el("p", "recipe-metric", `На порцию: ${perServing} ккал · ${nutrientText(nutrientsPerServing(nutTotal, portions))}`));
    const per100 = kcalPer100g(total, weight);
    if (per100 !== null) previewBlock.append(el("p", "recipe-metric", `На 100 г: ${per100} ккал · ${nutrientText(nutrientsPer100g(nutTotal, weight))}`));
  }

  const processText = el("textarea", "process-text");
  processText.rows = 6; // FT-30: process field twice as tall by default
  processText.placeholder = "Описание приготовления…";
  if (draft) processText.value = draft.processText ?? "";
  else if (existing) processText.value = existing.processText ?? "";

  const portionsInput = el("input", "portions-input");
  portionsInput.type = "number";
  portionsInput.min = "0";
  portionsInput.step = "any";
  portionsInput.inputMode = "decimal"; // FT-105: mobile keyboard offers a decimal point
  portionsInput.placeholder = "Порции (необязательно)";
  const initPortions = draft ? draft.portions : (existing ? existing.portions : null); // FT-38
  if (initPortions != null) portionsInput.value = String(initPortions);

  const weightInput = el("input", "weight-input");
  weightInput.type = "number";
  weightInput.min = "0";
  weightInput.step = "any";
  weightInput.inputMode = "decimal"; // FT-105: mobile keyboard offers a decimal point
  weightInput.placeholder = "Вес готового блюда, г (необязательно)";
  const initWeight = draft ? draft.cookedWeightG : (existing ? existing.cookedWeightG : null); // FT-38
  if (initWeight != null) weightInput.value = String(initWeight);

  // FT-43: the preview follows portions and weight too, so it always matches the saved recipe view.
  portionsInput.addEventListener("input", updatePreview);
  weightInput.addEventListener("input", updatePreview);
  updatePreview();

  const errorLine = el("p", "form-error");
  errorLine.setAttribute("aria-live", "polite"); // FT-83: form errors are announced by screen readers
  function showError(message) {
    errorLine.textContent = message;
  }

  let saving = false; // FT-50: save is async now — block double-click duplicates

  async function save() {
    if (saving) return;
    const name = nameInput.value.trim();
    if (!name) return showError("Название рецепта не может быть пустым.");
    const { items, error } = collectItems(sourceItems);
    if (error) return showError(error);
    const portions = readOptionalNumber(portionsInput, "Порции");
    if (portions.error) return showError(portions.error);
    const weight = readOptionalNumber(weightInput, "Готовое блюдо, г");
    if (weight.error) return showError(weight.error);

    saving = true;
    let photoId = savedPhotoId ?? null;
    const staleIds = []; // blobs to remove once the record is persisted
    let writtenPhotoId = null; // FT-63: pixels already persisted; removed again if the record save fails
    try {
      if (pendingPhoto) {
        const newId = generatePhotoId();
        await putPhoto(newId, pendingPhoto); // pixels persisted before the record is updated
        writtenPhotoId = newId;
        if (savedPhotoId) staleIds.push(savedPhotoId);
        photoId = newId;
      } else if (deleteSaved && savedPhotoId) {
        photoId = null;
        staleIds.push(savedPhotoId);
      }
      const data = { name, items, portions: portions.value, cookedWeightG: weight.value, processText: processText.value, photoId };
      if (editing) updateRecipe(recipeId, data);
      else addRecipe(data);
    } catch (err) {
      if (writtenPhotoId) deletePhoto(writtenPhotoId).catch(() => {}); // FT-63: a failed save must not leave an orphan blob
      saving = false;
      return showError(`Не удалось сохранить рецепт: ${err.message}`);
    }

    for (const staleId of staleIds) deletePhoto(staleId).catch(() => {}); // best-effort cleanup after persist
    clearRecipeDraftSaver(); // FT-38: no re-save after a successful save
    sessionStorage.removeItem(draftKey(recipeId)); // FT-38: clear the draft
    navigate("#/recipes");
  }

  const saveBtn = el("button", "", "Сохранить");
  saveBtn.addEventListener("click", save);
  const cancelBtn = el("button", "btn-secondary", "Отмена");
  cancelBtn.addEventListener("click", () => navigate("#/recipes"));
  // FT-108: opens the composition editor screen (route #/composition).
  // FT-109: list pictogram (unicode glyph, no new dependencies).
  const compositionBtn = el("button", "btn-secondary", "☰ Изменить состав");
  compositionBtn.addEventListener("click", () => navigate("#/composition"));
  const compositionBtnRow = el("div", "form-actions", compositionBtn);

  /** Serialize the current form state into the sessionStorage draft (FT-38). */
  function writeDraft() {
    sessionStorage.setItem(draftKey(recipeId), JSON.stringify({
      name: nameInput.value.trim(),
      items: sourceItems, // FT-109: the composition is edited on the editor screen; keep it as-is
      portions: draftNumber(portionsInput),
      cookedWeightG: draftNumber(weightInput),
      processText: processText.value,
    }));
  }

  // FT-38: the router calls this when leaving the form screen; every render re-registers it.
  setRecipeDraftSaver(writeDraft);

  return [
    el("h1", "", editing ? "Редактирование рецепта" : "Новый рецепт"),
    ...(draftHasContent ? [el("p", "muted", "Черновик восстановлен")] : []), // FT-83
    el(
      "div",
      "recipe-form",
      el("label", "form-field", "Название", nameInput),
      el("div", "form-field recipe-photo-row", el("span", "", "Фото"), fileInput, photoContent),
      compositionBlock,
      // FT-108: the composition editor opens from here; the unit info plate moved to it.
      compositionBtnRow,
      previewBlock,
      el("label", "form-field", "Порции", portionsInput),
      el("label", "form-field", "Готовое блюдо, г", weightInput),
      el("label", "form-field", "Приготовление", processText),
      errorLine,
      el("div", "form-actions", saveBtn, cancelBtn),
    ),
  ];
}
