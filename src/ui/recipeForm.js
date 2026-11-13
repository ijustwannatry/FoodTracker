// Recipe form (FT-14 + FT-15): item table, validation, saving and edit mode.

import { el } from "./dom.js";
import { allowedUnitsFor } from "../domain/units.js";
import { isValidQuantity } from "../domain/validation.js";
import { getIngredient } from "../data/ingredientRepo.js";
import { getRecipe, addRecipe, updateRecipe } from "../data/recipeRepo.js";
import { createIngredientPicker } from "./ingredientPicker.js";

/** Display labels for unit codes (UI only; domain uses g/ml/pc). */
const UNIT_LABELS = Object.freeze({ pc: "шт", g: "г", ml: "мл" });

/** Label for a unit code. @param {string} unit */
function unitLabel(unit) {
  return UNIT_LABELS[unit] ?? unit;
}

/** Option element carrying the unit code as its value. @param {"g"|"ml"|"pc"} unit */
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
    if (preset.unit && !unitSelect.querySelector(`option[value="${preset.unit}"]`)) unitSelect.append(unitOption(preset.unit));
    if (preset.unit) unitSelect.value = preset.unit;
  }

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

/** Read item rows into recipe items, reporting the first invalid quantity as an error string.
 * Rows without a known ingredient are skipped (missing reference → never crash).
 * @returns {{items: Array<{ingredientId: string, quantity: number, unit: string}>, error?: string}} */
function collectItems(itemsTable) {
  const items = [];
  for (const row of itemsTable.querySelectorAll(".item-row")) {
    const ingId = row.dataset.ingredientId;
    if (!ingId || !getIngredient(ingId)) continue;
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

  const nameInput = el("input", "recipe-name-input");
  nameInput.type = "text";
  nameInput.placeholder = "Название рецепта";
  if (existing) nameInput.value = existing.name;

  const emptyHint = el("p", "muted item-empty", "Позиций пока нет — выберите ингредиент ниже.");
  const itemsTable = el("div", "items-table");
  if (!existing || existing.items.length === 0) itemsTable.append(emptyHint);

  function addItem(ingId, preset = null) {
    const ing = getIngredient(ingId);
    emptyHint.remove();
    if (ing) {
      itemsTable.append(createItemRow(ing, () => {
        if (!itemsTable.querySelector(".item-row")) itemsTable.append(emptyHint);
      }, preset));
    } else {
      itemsTable.append(unknownItemRow());
    }
  }

  if (existing) {
    for (const item of existing.items) addItem(item.ingredientId, { quantity: item.quantity, unit: item.unit });
  }

  const processText = el("textarea", "process-text");
  processText.rows = 3;
  processText.placeholder = "Описание приготовления…";
  if (existing) processText.value = existing.processText ?? "";

  const errorLine = el("p", "form-error");
  function showError(message) {
    errorLine.textContent = message;
  }

  function save() {
    const name = nameInput.value.trim();
    if (!name) return showError("Название рецепта не может быть пустым.");
    const { items, error } = collectItems(itemsTable);
    if (error) return showError(error);
    try {
      if (editing) updateRecipe(recipeId, { name, items, processText: processText.value });
      else addRecipe({ name, items, portions: null, cookedWeightG: null, processText: processText.value });
    } catch (err) {
      return showError(`Не удалось сохранить рецепт: ${err.message}`);
    }
    navigate("#/recipes");
  }

  const saveBtn = el("button", "", "Сохранить");
  saveBtn.addEventListener("click", save);
  const cancelBtn = el("button", "", "Отмена");
  cancelBtn.addEventListener("click", () => navigate("#/recipes"));

  return [
    el("h1", "", editing ? "Редактирование рецепта" : "Новый рецепт"),
    el(
      "div",
      "recipe-form",
      el("label", "form-field", "Название", nameInput),
      itemsTable,
      createIngredientPicker(addItem),
      el("label", "form-field", "Приготовление", processText),
      errorLine,
      el("div", "form-actions", saveBtn, cancelBtn),
    ),
  ];
}
