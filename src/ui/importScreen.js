// Import screen (route #/import): paste a v1 share payload (recipe or catalog JSON),
// parse it into a preview with matched/to-create/errors lists, then apply to storage.

import { el, render } from "./dom.js";
import { listIngredients, addIngredient, updateIngredient } from "../data/ingredientRepo.js";
import { addRecipe } from "../data/recipeRepo.js";
import { parseSharePayload, mapCatalogImport, mapRecipeImport, mapRecipesImport } from "../share/shareFormat.js";
import { PROMPT_TEXT } from "../share/promptText.js";
import { openCameraScanner, scanImageFile } from "./qrScanner.js";

/** Navigate to a hash route. @param {string} hash e.g. "#/recipes" */
function navigate(hash) {
  window.location.hash = hash;
}

/** Human-readable kcal label, e.g. "78 ккал/шт"; «Имя: ккал не указано» when kcal is null. */
function kcalLabel(entry) {
  const perPiece = entry.unitMode === "perPiece";
  const kcal = perPiece ? entry.kcalPerPiece : entry.kcalPer100g;
  if (kcal == null) return `${entry.name}: ккал не указано`;
  return `${entry.name}: ${kcal} ккал/${perPiece ? "шт" : "100 г"}`;
}

/** Error message if any nutrients value is negative or non-finite, else null. */
function nutrientsError(name, nutrients) {
  for (const [key, value] of Object.entries(nutrients ?? {})) {
    if (!(value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0))) return `«${name}»: неверное значение «${key}»`;
  }
  return null;
}

/**
 * FT-64 atomic-apply guard: names to create must be unique case-insensitively
 * among themselves and against the existing catalog (the repo uniqueness rule).
 * The first conflict aborts the whole import before any write happens.
 * @param {{ name: string }[]} entries entries that would be created
 * @returns {string|null} abort message, or null when all names are unique
 */
function nameConflictError(entries) {
  const existing = new Set(listIngredients().map((ing) => String(ing.name).trim().toLowerCase()));
  const seen = new Set();
  for (const entry of entries) {
    const key = String(entry.name).trim().toLowerCase();
    if (existing.has(key) || seen.has(key)) return `«${String(entry.name).trim()}»: дублирующее имя — импорт отменён, справочник не изменён`;
    seen.add(key);
  }
  return null;
}

/** One muted line of joined list text, or null when the list is empty. */
function joinedLine(label, texts) {
  if (!texts.length) return null;
  return el("p", "muted", `${label}: ${texts.join("; ")}`);
}

/** Error lines: one .form-error paragraph per message. @returns {HTMLElement[]} */
function errorLines(messages) {
  return messages.map((message) => el("p", "form-error", message));
}

/** Russian plural suffix for "рецепт": 1 -> "", 2-4 (not 12-14) -> "а", else "ов". Exported for tests (FT-98). @param {number} n */
export function recipePlural(n) {
  const last = n % 10;
  const tens = Math.floor(n / 10) % 10;
  if (last === 1 && tens !== 1) return "";
  if (last >= 2 && last <= 4 && tens !== 1) return "а";
  return "ов";
}

/** Import instruction (FT-121): two methods, each a numbered list of steps. */
const IMPORT_METHODS = [
  {
    title: "Через нейросеть",
    steps: [
      "Нажмите «Копировать промпт».",
      "Вставьте промпт в любой чат с нейросетью.",
      "Опишите рецепт своими словами.",
      "Скопируйте ответ нейросети — это JSON.",
      "Вставьте JSON в поле «Введите JSON».",
      "Нажмите «Разобрать»."
    ]
  },
  {
    title: "Через QR-код",
    steps: [
      "Отсканируйте QR-код рецепта: нажмите «Сканировать QR».",
      "Или загрузите скриншот или фото кода: нажмите «Загрузить фото QR»."
    ]
  }
];

/** FT-121: render the instruction as two numbered lists with method titles. @returns {HTMLElement[]} */
function instructionNodes() {
  return IMPORT_METHODS.flatMap((method) => [
    el("h2", "", method.title),
    el("ol", "import-steps", ...method.steps.map((step) => el("li", "", step)))
  ]);
}

/** Render the import screen. @returns {Node[]} nodes for #app */
export function renderImportScreen() {
  const input = el("textarea", "import-textarea");
  input.id = "import-json-input";
  input.rows = 8;
  const resultSlot = el("div");
  // FT-74: errors rendered into the persistent slot are announced politely
  resultSlot.setAttribute("aria-live", "polite");
  let preview = null; // null | {error: string} | recipe | catalog | recipes preview

  /** Replace the result slot with the current state: hint, error or preview plus apply button. */
  function paint() {
    if (!preview) return render(resultSlot, el("p", "muted", "После нажатия «Разобрать» здесь появится предпросмотр."));
    if (preview.error) return render(resultSlot, ...errorLines([preview.error]));

    const nodes = [];
    if (preview.kind === "recipe") {
      const draft = preview.recipeDraft;
      nodes.push(el("h2", "", `Рецепт «${draft.name}»`), el("p", "muted", `Позиций: ${draft.items.length}`));
      nodes.push(...[joinedLine("Совпали с справочником", preview.matched), joinedLine("Будут созданы", preview.toCreate.map(kcalLabel)), joinedLine("Предупреждения", preview.warnings)].filter(Boolean));
      nodes.push(...errorLines(preview.errors));
      if (!draft.items.length) { nodes.push(el("p", "muted", "Валидных позиций не осталось — создать рецепт нельзя.")); }
      else nodes.push(applyButton("Создать рецепт", applyRecipe));
    } else if (preview.kind === "catalog") {
      nodes.push(el("h2", "", "Справочник ингредиентов"), el("p", "muted", `Новых: ${preview.additions.length}, обновлений: ${preview.updates.length}`));
      nodes.push(...[joinedLine("Будут добавлены", preview.additions.map(kcalLabel)), joinedLine("Обновятся", preview.updates.map((u) => u.name))].filter(Boolean));
      nodes.push(...errorLines(preview.errors));
      if (!preview.additions.length && !preview.updates.length) { nodes.push(el("p", "muted", "Добавлять и обновлять нечего.")); }
      else nodes.push(applyButton("Импортировать справочник", applyCatalog));
    } else {
      // Bulk import (type "recipes"): recipe count + ingredient and error summary.
      const creatable = preview.recipeDrafts.length; // FT-101: mapRecipesImport already skips 0-item recipes
      nodes.push(el("h2", "", `Импорт рецептов: ${preview.recipeDrafts.length}`));
      nodes.push(...[joinedLine("Будут созданы", preview.toCreate.map(kcalLabel)), joinedLine("Предупреждения", preview.warnings)].filter(Boolean));
      nodes.push(...errorLines(preview.errors));
      if (!creatable) { nodes.push(el("p", "muted", "Валидных позиций не осталось — создать рецепты нельзя.")); }
      else nodes.push(applyButton(`Создать ${creatable} рецепт${recipePlural(creatable)}`, applyRecipes));
    }
    render(resultSlot, ...nodes);
  }

  /** A button wired to an action; shared by both preview branches. */
  function applyButton(label, action) {
    const btn = el("button", "btn-secondary", label);
    btn.addEventListener("click", () => action());
    return btn;
  }

  /** Create missing ingredients all-or-nothing, resolve item ids, add the recipe as new and open it. */
  function applyRecipe() {
    try {
      const badEntry = preview.toCreate.find((entry) => nutrientsError(entry.name, entry.nutrients));
      if (badEntry) throw new Error(nutrientsError(badEntry.name, badEntry.nutrients));
      const conflict = nameConflictError(preview.toCreate);
      if (conflict) throw new Error(conflict);
      for (const entry of preview.toCreate) addIngredient(entry);
      const idByName = new Map(listIngredients().map((ing) => [ing.name.trim(), ing.id]));
      const items = [];
      for (const item of preview.recipeDraft.items) {
        const ingredientId = idByName.get(item.name);
        if (!ingredientId) continue; // defensive: every draft name is resolvable by construction
        items.push({ ingredientId, quantity: item.quantity, unit: item.unit });
      }
      if (!items.length) throw new Error("Валидных позиций не осталось — рецепт не создан");
      const draft = preview.recipeDraft;
      const recipe = addRecipe({ name: draft.name, items, portions: draft.portions, cookedWeightG: draft.cookedWeightG, processText: draft.processText });
      navigate(`#/recipe/${recipe.id}`);
    } catch (error) { fail(String(error.message ?? error)); }
  }

  /** Create missing ingredients all-or-nothing, then add each recipe that kept at least one valid item. */
  function applyRecipes() {
    try {
      const badEntry = preview.toCreate.find((entry) => nutrientsError(entry.name, entry.nutrients));
      if (badEntry) throw new Error(nutrientsError(badEntry.name, badEntry.nutrients));
      const conflict = nameConflictError(preview.toCreate);
      if (conflict) throw new Error(conflict);
      for (const entry of preview.toCreate) addIngredient(entry);
      const idByName = new Map(listIngredients().map((ing) => [ing.name.trim(), ing.id]));
      let created = 0;
      for (const draft of preview.recipeDrafts) {
        const items = [];
        for (const item of draft.items) {
          const ingredientId = idByName.get(item.name);
          if (!ingredientId) continue; // defensive: every draft name is resolvable by construction
          items.push({ ingredientId, quantity: item.quantity, unit: item.unit });
        }
        if (!items.length) continue; // all of this recipe's items errored — nothing to create
        addRecipe({ name: draft.name, items, portions: draft.portions, cookedWeightG: draft.cookedWeightG, processText: draft.processText });
        created += 1;
      }
      if (!created) throw new Error("Валидных позиций не осталось — рецепты не созданы");
      navigate("#/recipes");
    } catch (error) { fail(String(error.message ?? error)); }
  }

  /** Apply catalog additions and updates to the ingredient repository. */
  function applyCatalog() {
    try {
      const bad = [...preview.additions.map((e) => [e.name, e.nutrients]), ...preview.updates.map((u) => [u.name, u.patch.nutrients])].find(([n, x]) => nutrientsError(n, x));
      if (bad) throw new Error(nutrientsError(bad[0], bad[1]));
      const conflict = nameConflictError(preview.additions);
      if (conflict) throw new Error(conflict);
      for (const entry of preview.additions) addIngredient(entry);
      for (const update of preview.updates) updateIngredient(update.id, update.patch);
      navigate("#/ingredients");
    } catch (error) { fail(String(error.message ?? error)); }
  }

  /** Show a parse/apply failure inline without losing the pasted text. */
  function fail(message) {
    preview = { error: message };
    paint();
  }

  /** Parse the textarea content into a preview; failures become an inline error. */
  function doParse() {
    try {
      const payload = parseSharePayload(input.value);
      const ingredients = listIngredients();
      if (payload.type === "recipe") preview = { kind: "recipe", ...mapRecipeImport(payload, ingredients) };
      else if (payload.type === "recipes") preview = { kind: "recipes", ...mapRecipesImport(payload, ingredients) };
      else preview = { kind: "catalog", ...mapCatalogImport(payload, ingredients) };
      paint();
    } catch (error) { fail(String(error.message ?? error)); }
  }

  /** Put decoded QR text into the textarea and run the parser to show a preview. */
  function feedText(text) {
    input.value = text;
    doParse();
  }

  const backBtn = el("button", "btn-secondary", "Назад");
  backBtn.addEventListener("click", () => navigate("#/recipes"));

  const copyStatus = el("p", "muted");
  copyStatus.style.display = "none";
  // FT-74: copy status is announced to screen readers
  copyStatus.setAttribute("aria-live", "polite");
  const copyBtn = el("button", "btn-secondary", "Копировать промпт");
  copyBtn.addEventListener("click", async () => {
    copyStatus.style.display = ""; // FT-74: region visible before text changes so aria-live announces it
    try {
      await navigator.clipboard.writeText(PROMPT_TEXT);
      copyStatus.textContent = "Промпт скопирован в буфер обмена.";
    } catch (error) {
      copyStatus.textContent = "Не удалось скопировать: буфер обмена доступен только на localhost или HTTPS.";
    }
  });

  const scanBtn = el("button", "btn-secondary", "Сканировать QR");
  scanBtn.addEventListener("click", () => openCameraScanner(feedText));

  const fileInput = el("input", "");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.style.display = "none";
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    scanImageFile(file, (text, loadFailed) => {
      fileInput.value = ""; // allow re-selecting the same file
      // FT-120: load failures and decode failures get distinct messages.
      if (text) feedText(text);
      else if (loadFailed) fail("Не удалось загрузить изображение. Проверьте файл.");
      else fail("QR-код не найден. Попробуйте другое изображение или сканируйте камерой.");
    });
  });

  const photoBtn = el("button", "btn-secondary", "Загрузить фото QR");
  photoBtn.addEventListener("click", () => fileInput.click());

  const parseBtn = el("button", "", "Разобрать");
  parseBtn.addEventListener("click", doParse);

  // FT-74: visible label for the JSON textarea
  const inputLabel = el("label", "import-label", "Введите JSON");
  inputLabel.setAttribute("for", input.id);

  paint();
  return [
    el("h1", "", "Импорт из JSON"),
    el("div", "screen-actions", backBtn),
    el("div", "import-block", ...instructionNodes()),
    el("div", "import-block",
      el("h2", "", "Текст JSON"),
      copyBtn,
      copyStatus,
      inputLabel,
      input,
      el("div", "form-actions", parseBtn)),
    el("div", "import-block",
      el("h2", "", "QR-код"),
      el("div", "form-actions", scanBtn, photoBtn, fileInput)),
    resultSlot
  ];
}
