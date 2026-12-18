// Ingredient catalog screen: list + add/edit form. The form builder is a shared
// function also used by FT-12 (detail card). Row click opens #/ingredient/{id}.

import { el, render } from "./dom.js";
import { catalogEntryHash } from "./router.js";
import { listIngredients, getIngredient, addIngredient, updateIngredient } from "../data/ingredientRepo.js";
import { isValidKcal, isValidNutrient } from "../domain/validation.js";
import { openShareModal } from "./shareModal.js";
import { serializeCatalogShare } from "../share/shareFormat.js";

const NUTRIENT_FIELDS = [
  ["protein", "Белки"],
  ["fat", "Жиры"],
  ["carbs", "Углеводы"],
];

/** Navigate to a hash route. @param {string} hash e.g. "#/ingredients" */
function navigate(hash) { window.location.hash = hash; }

/** kcal caption for a unit mode. @param {"perPiece"|"per100g"} mode */
function kcalHint(mode) { return mode === "perPiece" ? "ккал за штуку" : "ккал на 100 г (мл)"; }

/** Parse an optional kcal input: empty → null, number >= 0 otherwise, NaN when invalid. @param {string} value */
function parseKcal(value) {
  const text = String(value).trim();
  if (text === "") return null;
  const num = Number(text);
  return isValidKcal(num) ? num : NaN;
}

/** Parse an optional nutrient input: empty → null, number >= 0 otherwise, NaN when invalid. @param {string} value */
function parseNutrient(value) {
  const text = String(value).trim();
  if (text === "") return null;
  const num = Number(text);
  return isValidNutrient(num) ? num : NaN;
}

/** Show an inline form error. @param {HTMLElement} node @param {string} message */
function showFormError(node, message) {
  node.textContent = message;
  node.classList.add("visible");
}

/** Radio input of the unitMode group. @param {"perPiece"|"per100g"} value @param {boolean} checked */
function modeRadio(value, checked) {
  const node = el("input");
  node.type = "radio"; node.name = "unitMode"; node.value = value; node.checked = checked;
  return node;
}

/** Labeled form field. @param {Node|string} caption @param {HTMLElement} input */
function field(caption, input) {
  return el("label", "form-field", caption, input);
}

/**
 * Build the ingredient add/edit form (shared with FT-12 detail card).
 * @param {{name?: string, unitMode?: "perPiece"|"per100g", kcalPerPiece?: number|null, kcalPer100g?: number|null, nutrients?: object|null}} initial values; {} for add mode
 * @param {(data: {name: string, unitMode: "perPiece"|"per100g", kcalPerPiece: number|null, kcalPer100g: number|null, nutrients: object|null}) => (string|undefined)} onSubmit called with parsed validated data; returning a string shows it as the inline form error
 * @param {string} [submitLabel] submit button text (default «Сохранить»)
 * @param {{label: string, className?: string, validate?: boolean, onClick: (data: object) => (string|undefined)}[]} [extraActions] FT-110: extra buttons after the submit button; each onClick receives the validated data and may return a string error. FT-114: validate: false skips collect() (e.g. «Отмена»)
 * @returns {HTMLElement} the form node
 */
export function createIngredientForm(initial = {}, onSubmit, submitLabel = "Сохранить", extraActions = []) {
  const unitMode = initial.unitMode === "perPiece" ? "perPiece" : "per100g";
  const kcalInitial = unitMode === "perPiece" ? (initial.kcalPerPiece ?? "") : (initial.kcalPer100g ?? "");

  const nameInput = el("input");
  nameInput.value = initial.name ?? "";
  const pieceRadio = modeRadio("perPiece", unitMode === "perPiece");
  const weightRadio = modeRadio("per100g", unitMode !== "perPiece");

  const kcalCaption = el("span", "", `Калорийность — ${kcalHint(unitMode)}`);
  const kcalInput = el("input");
  kcalInput.type = "number"; kcalInput.min = "0"; kcalInput.step = "any";
  kcalInput.value = String(kcalInitial);
  for (const radio of [pieceRadio, weightRadio]) {
    radio.addEventListener("change", () => {
      kcalCaption.textContent = `Калорийность — ${kcalHint(pieceRadio.checked ? "perPiece" : "per100g")}`;
    });
  }

  const nutrientInputs = {};
  for (const [key] of NUTRIENT_FIELDS) {
    const input = el("input");
    input.type = "number"; input.min = "0"; input.step = "any";
    const value = initial.nutrients ? initial.nutrients[key] : null;
    input.value = value == null ? "" : String(value);
    nutrientInputs[key] = input;
  }

  const errorEl = el("p", "form-error");
  errorEl.setAttribute("aria-live", "polite"); // FT-75: form errors are announced by screen readers
  const submitBtn = el("button", "", submitLabel);
  submitBtn.type = "submit";
  // FT-117: submit and extra buttons share one row (.form-actions), not separate rows.
  const actions = el("div", "form-actions", submitBtn);

  const form = el(
    "form",
    "ing-form",
    field("Название", nameInput),
    // FT-54: unit-mode row follows the recipe-form scheme — caption left, controls right.
    el("div", "form-field", el("span", "", "Единица"), el("div", "form-row", el("label", "", pieceRadio, "за штуку"), el("label", "", weightRadio, "на 100 г/мл"))),
    field(kcalCaption, kcalInput),
    ...NUTRIENT_FIELDS.map(([key, label]) => field(`${label}, г`, nutrientInputs[key])),
    errorEl,
    actions,
  );

  /** Validate the fields and build the data object. @returns {{error?: string, data?: object}} */
  const collect = () => {
    const name = nameInput.value.trim();
    if (name === "") return { error: "Укажите название ингредиента." };

    const activeMode = pieceRadio.checked ? "perPiece" : "per100g";
    const kcal = parseKcal(kcalInput.value);
    if (kcal !== null && !isValidKcal(kcal)) return { error: "Калорийность: число >= 0 (ноль допустим)." };

    const nutrients = {};
    for (const [key] of NUTRIENT_FIELDS) {
      const value = parseNutrient(nutrientInputs[key].value);
      if (Number.isNaN(value)) return { error: "Белки/жиры/углеводы: числа >= 0 или пустые поля." };
      nutrients[key] = value;
    }

    return {
      data: {
        name,
        unitMode: activeMode,
        kcalPerPiece: activeMode === "perPiece" ? kcal : null,
        kcalPer100g: activeMode === "per100g" ? kcal : null,
        nutrients: Object.values(nutrients).every((v) => v === null) ? null : nutrients,
      },
    };
  };

  /** Validate, then run the handler; a returned string shows as the inline error (FT-40). @param {(data: object) => (string|undefined)} handler */
  const run = (handler) => {
    const result = collect();
    if (result.error) return showFormError(errorEl, result.error);
    const message = handler(result.data);
    if (typeof message === "string") showFormError(errorEl, message); // FT-40: repo rejection shown inline
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run(onSubmit);
  });
  // FT-110: extra action buttons share the same validation path as the submit button.
  // FT-114: validate: false skips collect(), so «Отмена» closes without an error.
  for (const action of extraActions) {
    const btn = el("button", action.className ?? "", action.label);
    btn.type = "button";
    btn.addEventListener("click", () => {
      if (action.validate === false) action.onClick();
      else run(action.onClick);
    });
    actions.appendChild(btn);
  }

  return form;
}

/** kcal caption for a catalog row; «ккал не указано» when absent. @param {object} ing */
function rowKcalText(ing) {
  const value = ing.unitMode === "perPiece" ? ing.kcalPerPiece : ing.kcalPer100g;
  if (value == null) return "ккал не указано";
  return ing.unitMode === "perPiece" ? `${value} ккал/шт` : `${value} ккал/100 г`;
}

/** One catalog row: the row itself is a button opening the detail card (FT-66,
 * recipeList pattern — keyboard accessible); «Изменить» is a sibling, because
 * nested buttons are invalid. */
function ingredientRow(ing) {
  const editBtn = el("button", "", "Изменить");
  editBtn.addEventListener("click", () => updateScreen(ing.id));
  const row = el(
    "button",
    "recipe-row",
    el("div", "recipe-row-info", el("span", "recipe-name", ing.name), el("span", "muted", rowKcalText(ing))),
  );
  row.addEventListener("click", () => navigate(`#/ingredient/${ing.id}`));
  return el("div", "catalog-row", row, editBtn);
}

/** Re-render the catalog screen into #app after an in-screen action. @param {string|null} [editingId] */
function updateScreen(editingId = null) {
  render(document.querySelector("#app"), ...renderIngredientCatalog(editingId));
}

/** Collapsible add-form section (FT-80): hidden by default, opened by a
 * toggle button — same pattern as the picker inline form. The form is built
 * lazily on first open; after a successful add the whole screen re-renders,
 * so the form comes back hidden and empty.
 * @param {(data: object) => (string|undefined)} onSubmit passed through to createIngredientForm
 * @returns {[HTMLElement, HTMLElement]} [toggle button, hidden form wrapper] */
function collapsibleAddForm(onSubmit) {
  const toggle = el("button", "", "+ Добавить ингредиент");
  const wrap = el("div", "catalog-add");
  wrap.style.display = "none";
  let built = false;
  toggle.addEventListener("click", () => {
    if (!built) {
      // FT-118: «Отмена» collapses the form — the same action as the toggle.
      // validate: false (FT-114 path): no collect(), no error on empty fields.
      const cancel = { label: "Отмена", className: "btn-secondary", validate: false, onClick: () => { wrap.style.display = "none"; } };
      wrap.append(createIngredientForm({}, onSubmit, "Добавить", [cancel]));
      built = true;
    }
    wrap.style.display = wrap.style.display === "none" ? "" : "none";
    if (wrap.style.display !== "none") wrap.scrollIntoView({ block: "nearest" }); // FT-79 pattern
  });
  return [toggle, wrap];
}

/** Inline edit mode: pre-filled form + cancel button. @param {object} ing ingredient being edited */
function editView(ing) {
  const data = { name: ing.name, unitMode: ing.unitMode, kcalPerPiece: ing.kcalPerPiece, kcalPer100g: ing.kcalPer100g, nutrients: ing.nutrients };
  const form = createIngredientForm(data, (patch) => { try { updateIngredient(ing.id, patch); updateScreen(); } catch (error) { return error.message; } });
  const backBtn = el("button", "btn-secondary", "Назад");
  backBtn.addEventListener("click", () => navigate(catalogEntryHash()));
  const cancelBtn = el("button", "btn-secondary", "Отмена");
  cancelBtn.addEventListener("click", () => updateScreen());
  return [el("h1", "", `Редактирование: ${ing.name}`), form, el("div", "screen-actions", cancelBtn, backBtn)];
}

/** List mode: collapsible add form + catalog rows. @returns {Node[]} */
function listView() {
  const ingredients = listIngredients();
  // FT-80: the add form is collapsed by default — the list is the main content.
  const [addToggle, addWrap] = collapsibleAddForm((data) => { try { addIngredient(data); updateScreen(); } catch (error) { return error.message; } });
  const backBtn = el("button", "btn-secondary", "Назад");
  backBtn.addEventListener("click", () => navigate(catalogEntryHash()));
  const exportBtn = el("button", "btn-secondary", "Экспорт справочника");
  exportBtn.addEventListener("click", () => openShareModal("Экспорт справочника", serializeCatalogShare(ingredients)));
  // FT-112: .screen-actions-main makes the bar a fixed bottom bar on phones (FT-103 pattern).
  const head = [el("h1", "", "Справочник ингредиентов"), el("div", "screen-actions screen-actions-main", exportBtn, backBtn)];
  // FT-75: the empty catalog uses the same .empty-state block as the recipe list.
  if (ingredients.length === 0) return [...head, addToggle, addWrap, el("div", "empty-state", el("p", "muted", "Справочник пуст — добавьте первый ингредиент."))];

  // FT-78: display-only name filter — storage is never modified by the filter.
  const searchInput = el("input", "list-filter");
  searchInput.type = "search";
  searchInput.placeholder = "Поиск ингредиента…";
  const rowsNode = el("div", "list-body");
  const renderRows = () => {
    const query = searchInput.value.trim().toLowerCase();
    const visible = query === "" ? ingredients : ingredients.filter((ing) => ing.name.toLowerCase().includes(query));
    if (visible.length === 0) {
      render(rowsNode, el("div", "empty-state", el("p", "muted", "Ничего не найдено")));
      return;
    }
    render(rowsNode, ...visible.map(ingredientRow));
  };
  searchInput.addEventListener("input", renderRows);
  renderRows();
  return [...head, searchInput, addToggle, addWrap, rowsNode];
}

/** Render the ingredient catalog screen. @param {string|null} [editingId] inline edit mode when set; @returns {Node[]} nodes for #app */
export function renderIngredientCatalog(editingId = null) {
  if (editingId) {
    const ing = getIngredient(editingId);
    if (ing) return editView(ing);
  }
  return listView();
}
