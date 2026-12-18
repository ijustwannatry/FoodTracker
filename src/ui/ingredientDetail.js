// Ingredient detail card (route #/ingredient/{id}): view kcal + nutrients, inline edit via the shared form from FT-11.

import { el, render } from "./dom.js";
import { catalogEntryHash } from "./router.js";
import { countIngredientUsage, deleteIngredient, getIngredient, updateIngredient } from "../data/ingredientRepo.js";
import { createIngredientForm } from "./ingredientCatalog.js";
import { serializeCatalogShare } from "../share/shareFormat.js";
import { openShareModal } from "./shareModal.js";
import { openConfirmModal } from "./warningModal.js";

const NUTRIENT_ROWS = [
  ["protein", "Белки"],
  ["fat", "Жиры"],
  ["carbs", "Углеводы"],
];

/** Navigate to a hash route. @param {string} hash e.g. "#/ingredients" */
function navigate(hash) { window.location.hash = hash; }

/** kcal summary line for the unit mode; «ккал не указано» when absent. @param {object} ing */
function kcalText(ing) {
  const value = ing.unitMode === "perPiece" ? ing.kcalPerPiece : ing.kcalPer100g;
  if (value == null) return "ккал не указано";
  return ing.unitMode === "perPiece" ? `${value} ккал за штуку` : `${value} ккал на 100 г/мл`;
}

/** Nutrients table; absent values shown as «не указано». @param {object|null} nutrients */
function nutrientTable(nutrients) {
  const rows = NUTRIENT_ROWS.map(([key, label]) => {
    const value = nutrients && nutrients[key] != null ? `${nutrients[key]} г` : "не указано";
    return el("tr", "", el("td", "", label), el("td", "", value));
  });
  return el("table", "ing-table", el("tbody", "", ...rows));
}

/** Re-render the card screen into #app after an in-screen action. @param {string} id @param {boolean} [editing] */
function updateScreen(id, editing = false) {
  render(document.querySelector("#app"), ...renderIngredientDetail(id, editing));
}

/** Confirm-modal heading for deletion; singular form at N = 1, «Удалить ингредиент из справочника?» when unused. @param {number} n affected recipes */
function deleteWarningTitle(n) {
  if (n === 0) return "Удалить ингредиент из справочника?";
  if (n === 1) return "Ингредиент используется в 1 рецепте и будет удалён из него";
  return `Ингредиент используется в ${n} рецептах и будет удалён из них`;
}

/** View mode: name, type, kcal, nutrients table, actions. @param {object} ing ingredient */
function viewMode(ing) {
  const editBtn = el("button", "", "Изменить"); // FT-75: one verb across all screens
  editBtn.addEventListener("click", () => updateScreen(ing.id, true));
  // Single-ingredient catalog payload (AGENTS.md §12); the share modal provides QR + copy button.
  const exportBtn = el("button", "btn-secondary", "Экспорт JSON");
  exportBtn.addEventListener("click", () => openShareModal(`Ингредиент: ${ing.name}`, serializeCatalogShare([ing])));
  // FT-53: guarded deletion — the confirm modal shows how many recipes lose their items (AGENTS.md §2).
  const deleteBtn = el("button", "btn-danger", "Удалить");
  deleteBtn.addEventListener("click", () => {
    openConfirmModal(deleteWarningTitle(countIngredientUsage(ing.id)), [
      { label: "Удалить", className: "btn-danger", onClick: () => { deleteIngredient(ing.id); navigate("#/ingredients"); } },
      { label: "Отмена" },
    ]);
  });
  // FT-100: the back button returns to the entry point (§2 navigation rule),
  // not always to the catalog: the entry point is the main screen or the recipe.
  const backBtn = el("button", "btn-secondary", "Назад");
  backBtn.addEventListener("click", () => navigate(catalogEntryHash()));
  return [
    el("h1", "", ing.name),
    el("p", "muted", `${ing.unitMode === "perPiece" ? "Штучный ингредиент" : "На 100 г/мл"} · ${kcalText(ing)}`),
    nutrientTable(ing.nutrients),
    el("div", "screen-actions", editBtn, exportBtn, deleteBtn, backBtn),
  ];
}

/** Edit mode: shared pre-filled form + cancel. @param {object} ing ingredient being edited */
function editMode(ing) {
  const data = { name: ing.name, unitMode: ing.unitMode, kcalPerPiece: ing.kcalPerPiece, kcalPer100g: ing.kcalPer100g, nutrients: ing.nutrients };
  const form = createIngredientForm(data, (patch) => { try { updateIngredient(ing.id, patch); updateScreen(ing.id); } catch (error) { return error.message; } });
  const cancelBtn = el("button", "btn-secondary", "Отмена");
  cancelBtn.addEventListener("click", () => updateScreen(ing.id));
  return [el("h1", "", `Редактирование: ${ing.name}`), form, el("div", "screen-actions", cancelBtn)];
}

/** Render the ingredient detail card. @param {string} id @param {boolean} [editing] inline edit mode when set; @returns {Node[]} nodes for #app */
export function renderIngredientDetail(id, editing = false) {
  const ing = getIngredient(id);
  if (!ing) {
    // FT-100: same entry-point rule as the view mode back button.
    const backBtn = el("button", "btn-secondary", "Назад");
    backBtn.addEventListener("click", () => navigate(catalogEntryHash()));
    return [el("h1", "", "Ингредиент не найден"), el("p", "muted", "Проверьте адрес в строке."), el("div", "screen-actions", backBtn)];
  }
  return editing ? editMode(ing) : viewMode(ing);
}
