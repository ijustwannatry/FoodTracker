// Recipe form (FT-14 + FT-15): item table, validation, saving and edit mode.

import { el, clear } from "./dom.js";
import { allowedUnitsFor } from "../domain/units.js";
import { isValidQuantity } from "../domain/validation.js";
import { getIngredient, listIngredients } from "../data/ingredientRepo.js";
import { getRecipe, addRecipe, updateRecipe } from "../data/recipeRepo.js";
import { generatePhotoId, processPhotoFile } from "../data/photo.js";
import { deletePhoto, getPhoto, putPhoto } from "../data/photoStore.js";
import { ceilUp, kcalPer100g, kcalPerServing, nutrientsPer100g, nutrientsPerServing, recipeTotalKcal, recipeTotalNutrients, roundToTenth } from "../domain/calculations.js";
import { createIngredientPicker } from "./ingredientPicker.js";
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

/** Option element carrying the unit code as its value. @param {string} unit */
function unitOption(unit) {
  const opt = document.createElement("option");
  opt.value = unit;
  opt.textContent = unitLabel(unit);
  return opt;
}

/** Unit select limited to the units allowed by the ingredient's mode. @param {object} ing */
function createUnitSelect(ing) {
  const select = el("select", "item-unit");
  for (const unit of allowedUnitsFor(ing.unitMode)) select.append(unitOption(unit));
  return select;
}

/** One recipe item row: name, quantity input, restricted unit select, delete button.
 * @param {object} ing ingredient the row is built from
 * @param {(row: HTMLElement) => void} onRemove called after the row is removed
 * @param {{quantity?: number, unit?: string}|null} [preset] stored values to pre-fill (edit mode)
 */
function createItemRow(ing, onRemove, preset = null) {
  const qty = el("input", "item-qty");
  qty.type = "number";
  qty.min = "0";
  qty.step = "any";
  qty.inputMode = "decimal"; // FT-105: mobile keyboard offers a decimal point
  // FT-61: an empty or invalid quantity is visually distinct from a valid one.
  const syncQtyHighlight = () => {
    const raw = qty.value.trim();
    qty.classList.toggle("qty-invalid", raw === "" || !isValidQuantity(Number(raw)));
  };
  qty.addEventListener("input", syncQtyHighlight);

  const unitSelect = createUnitSelect(ing);
  const removeBtn = el("button", "item-remove", "Удалить");
  const row = el(
    "div",
    "item-row",
    el("span", "item-name recipe-name", ing.name),
    qty,
    unitSelect,
    removeBtn,
  );
  row.dataset.ingredientId = ing.id;

  if (preset) {
    if (Number.isFinite(preset.quantity)) qty.value = String(preset.quantity);
    // FP-13: check options by value loop, not a CSS selector — a crafted unit must not throw.
    if (preset.unit) {
      const hasOption = [...unitSelect.options].some((opt) => opt.value === preset.unit);
      if (!hasOption) unitSelect.append(unitOption(preset.unit));
      unitSelect.value = preset.unit;
    }
  }
  syncQtyHighlight(); // initial state — edit-mode presets may carry a valid quantity

  removeBtn.addEventListener("click", () => {
    row.remove();
    onRemove(row);
  });
  return row;
}

/** Row placeholder for an item whose ingredient is missing from the catalog. */
function unknownItemRow() {
  return el(
    "div",
    "item-row",
    el("span", "item-name recipe-name", "Неизвестный ингредиент"),
    el("span", "muted", "(не редактируется)"),
  );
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

/** Read item rows into recipe items, reporting the first invalid quantity as an error string.
 * Rows without a known ingredient are skipped (missing reference → never crash).
 * @returns {{items: Array<{ingredientId: string, quantity: number, unit: string}>, error?: string}} */
function collectItems(itemsTable) {
  const items = [];
  const byId = catalogById(); // FT-62: one catalog read per loop instead of one per row
  for (const row of itemsTable.querySelectorAll(".item-row")) {
    const ingId = row.dataset.ingredientId;
    if (!ingId || !byId.get(ingId)) continue;
    const raw = row.querySelector(".item-qty").value.trim();
    const quantity = Number(raw);
    if (raw === "" || !isValidQuantity(quantity)) {
      const name = row.querySelector(".item-name")?.textContent ?? "";
      return { items, error: `Некорректное количество в позиции «${name}»` };
    }
    items.push({ ingredientId: ingId, quantity, unit: row.querySelector(".item-unit").value });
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
 * pre-fills name, item rows and process text from an existing recipe (FT-15).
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

  const emptyHint = el("p", "muted item-empty", "Позиций пока нет — выберите ингредиент ниже.");
  const itemsTable = el("div", "items-table");
  if (!existing || existing.items.length === 0) itemsTable.append(emptyHint);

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
    for (const row of itemsTable.querySelectorAll(".item-row")) {
      const ingId = row.dataset.ingredientId;
      if (!ingId) continue;
      const ing = byId.get(ingId);
      if (!ing) continue; // unknown rows contribute nothing and never crash
      items.push({ ingredientId: ingId, quantity: Number(row.querySelector(".item-qty").value), unit: row.querySelector(".item-unit").value });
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

  itemsTable.addEventListener("input", updatePreview);
  itemsTable.addEventListener("change", updatePreview);

  function addItem(ingId, preset = null) {
    const ing = getIngredient(ingId);
    if (ing && itemsTable.querySelector(`.item-row[data-ingredient-id="${ingId}"]`)) return; // one row per ingredient
    emptyHint.remove();
    if (ing) {
      itemsTable.append(createItemRow(ing, () => {
        if (!itemsTable.querySelector(".item-row")) itemsTable.append(emptyHint);
        updatePreview(); // FT-43: row removed — recalculate the preview
        const search = itemsTable.closest(".recipe-form")?.querySelector(".picker-search");
        if (search) search.dispatchEvent(new Event("input")); // re-sync picker toggles
      }, preset));
    } else {
      itemsTable.append(unknownItemRow());
    }
  }

  /** Ingredient ids present in the items table, for picker highlighting. @returns {Array<string>} */
  function selectedIds() {
    return [...itemsTable.querySelectorAll(".item-row")].map((row) => row.dataset.ingredientId).filter(Boolean);
  }

  /** Remove an item row via "−"; only while its quantity input is empty (FT-27). @returns {boolean} */
  function removeItem(ingId) {
    const row = [...itemsTable.querySelectorAll(".item-row")].find((r) => r.dataset.ingredientId === ingId);
    if (!row || row.querySelector(".item-qty")?.value.trim() !== "") return false;
    row.remove();
    if (!itemsTable.querySelector(".item-row")) itemsTable.append(emptyHint);
    return true;
  }

  /** Whether the item row's quantity input is filled in (FT-28). @param {string} ingId */
  function isQuantityFilled(ingId) {
    const row = [...itemsTable.querySelectorAll(".item-row")].find((r) => r.dataset.ingredientId === ingId);
    return Boolean(row && row.querySelector(".item-qty")?.value.trim() !== "");
  }

  /** Remove an item row unconditionally, after the warning modal confirms (FT-28). @param {string} ingId */
  function forceRemove(ingId) {
    const row = [...itemsTable.querySelectorAll(".item-row")].find((r) => r.dataset.ingredientId === ingId);
    if (!row) return;
    row.remove();
    if (!itemsTable.querySelector(".item-row")) itemsTable.append(emptyHint);
  }

  // FT-38: a stored draft overrides the saved recipe's items when present.
  const sourceItems = draft ? draft.items : (existing ? existing.items : []);
  for (const item of sourceItems) addItem(item.ingredientId, { quantity: item.quantity ?? null, unit: item.unit });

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
    const { items, error } = collectItems(itemsTable);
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
  const compositionBtn = el("button", "btn-secondary", "Изменить состав");
  compositionBtn.addEventListener("click", () => navigate("#/composition"));
  const compositionBtnRow = el("div", "form-actions", compositionBtn);

  /** Serialize the current form state into the sessionStorage draft (FT-38). */
  function writeDraft() {
    const items = [];
    const byId = catalogById(); // FT-62: one catalog read per loop instead of one per row
    for (const row of itemsTable.querySelectorAll(".item-row")) {
      const ingId = row.dataset.ingredientId;
      if (!ingId || !byId.get(ingId)) continue; // rows without a known ingredient can't be restored
      items.push({ ingredientId: ingId, quantity: draftNumber(row.querySelector(".item-qty")), unit: row.querySelector(".item-unit").value });
    }
    sessionStorage.setItem(draftKey(recipeId), JSON.stringify({
      name: nameInput.value.trim(),
      items,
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
      itemsTable,
      // FT-108: the composition editor opens from here; the unit info plate moved to it.
      compositionBtnRow,
      previewBlock,
      // FT-43: every picker mutation recalculates the live preview.
      createIngredientPicker({
        onPick: (ingId) => { addItem(ingId); updatePreview(); },
        getSelectedIds: selectedIds,
        onRemove: (ingId) => { const removed = removeItem(ingId); if (removed) updatePreview(); return removed; },
        isQuantityFilled,
        forceRemove: (ingId) => { forceRemove(ingId); updatePreview(); },
      }),
      el("label", "form-field", "Порции", portionsInput),
      el("label", "form-field", "Готовое блюдо, г", weightInput),
      el("label", "form-field", "Приготовление", processText),
      errorLine,
      el("div", "form-actions", saveBtn, cancelBtn),
    ),
  ];
}
