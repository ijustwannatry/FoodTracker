// Recipe form, part 1 (FT-14): scaffold and item table.
// Validation, saving and edit mode arrive in FT-15.

import { el } from "./dom.js";
import { allowedUnitsFor } from "../domain/units.js";
import { getIngredient } from "../data/ingredientRepo.js";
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

/** One recipe item row: name, quantity input, restricted unit select, delete button. @param {(row: HTMLElement) => void} onRemove */
function createItemRow(ing, onRemove) {
  const qty = el("input", "item-qty");
  qty.type = "number";
  qty.min = "0";
  qty.step = "any";

  const removeBtn = el("button", "item-remove", "Удалить");
  const row = el(
    "div",
    "item-row",
    el("span", "item-name recipe-name", ing.name),
    qty,
    createUnitSelect(ing),
    removeBtn,
  );
  row.dataset.ingredientId = ing.id;

  removeBtn.addEventListener("click", () => {
    row.remove();
    onRemove(row);
  });
  return row;
}

/**
 * Render the new-recipe form screen (part 1): name field, item table with
 * picker-driven rows and mode-restricted units, process text. Saving arrives in FT-15.
 * @returns {Array<HTMLElement>} nodes for the router to render
 */
export function renderRecipeForm() {
  const nameInput = el("input", "recipe-name-input");
  nameInput.type = "text";
  nameInput.placeholder = "Название рецепта";

  const emptyHint = el("p", "muted item-empty", "Позиций пока нет — выберите ингредиент ниже.");
  const itemsTable = el("div", "items-table", emptyHint);

  function addItem(ingId) {
    const ing = getIngredient(ingId);
    if (!ing) return; // unknown id: skip, never crash
    emptyHint.remove();
    itemsTable.append(createItemRow(ing, () => {
      if (!itemsTable.querySelector(".item-row")) itemsTable.append(emptyHint);
    }));
  }

  const processText = el("textarea", "process-text");
  processText.rows = 3;
  processText.placeholder = "Описание приготовления…";

  return [
    el("h1", "", "Новый рецепт"),
    el(
      "div",
      "recipe-form",
      el("label", "form-field", "Название", nameInput),
      itemsTable,
      createIngredientPicker(addItem),
      el("label", "form-field", "Приготовление", processText),
    ),
  ];
}
