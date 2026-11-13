# PROGRESS

## Status

- Last completed: FT-15
- Next: FT-16
- Blockers: none

## Log

| Task | Description | Commit | Notes |
| :--- | :--- | :--- | :--- |
| FT-1 | Репозиторий и каркас проекта (Vite, index.html, main.js) | `FT-1-init-project-scaffold` | npm install/build/dev/test проверены; страница показывает «FoodTracker» |
| FT-2 | Единицы измерения и валидация чисел | `FT-2-add-units-and-validation` | units.js + validation.js; нули разрешены, отрицательные/нечисловые отклоняются |
| FT-3 | Ядро расчётов калорийности | `FT-3-add-calculations-core` | calculations.js: itemKcal/recipeTotalKcal/kcalPerServing/kcalPer100g/ceilUp; отсутствующий ингредиент → 0, порции/вес ≤ 0 или null → null. Примечание: пример «3 шт × 78 = 210» из плана арифметически неверен (3×78=234); реализация следует формуле из AGENTS.md §2 |
| FT-4 | Смоук-тесты домена | `FT-4-add-domain-smoke-tests` | test/domain.test.js: штучный, г, мл, 0 ккал, qty=0, ceil порция/100г, отсутствующий ингредиент; npm test → pass |
| FT-5 | Хранилище: адаптер поверх localStorage | `FT-5-add-storage-adapter` | storage.js: StorageAdapter (JSDoc), LocalStorageAdapter (JSON, префикс `ft:`), синглтон `storage`; roundtrip идентичен, ключи с префиксом, битое значение → null; npm test → pass |
| FT-6 | Репозиторий ингредиентов | `FT-6-add-ingredient-repo` | ingredientRepo.js: list/get/add/update/findIngredientByName (точное имя после trim, case-sensitive); id `ing_...`; неактивный слот kcal принудительно null; нутриенты сохраняют будущие ключи; битый/пустой ввод бросает Error; данные переживают «перезагрузку» |
| FT-7 | Репозиторий рецептов | `FT-7-add-recipe-repo` | recipeRepo.js: list/get/add/update/delete; id `rec_...`; валидация name/items/quantity>=0/unit∈{g,ml,pc}/portions/cookedWeightG (null разрешена); processText по умолчанию ""; createdAt/updatedAt = Date.now(); update — merge + ревалидация + updatedAt; delete → true/false; CRUD и «перезагрузка» проверены смоуком; npm test → pass |
| FT-8 | Сид тестовых ингредиентов | `FT-8-add-seed-ingredients` | seed.js: SEED_INGREDIENTS (6 шт.: вода 0 ккал/100г, яйцо куриное на штуку с БЖУ, молоко, мука, масло, рис), `seedIfEmpty()` идемпотентен; main.js вызывает сид при старте; смоук: первый запуск создаёт 6, второй — без дублей; npm test → pass |
| FT-9 | UI-каркас: роутер, DOM-хелперы, базовые стили | `FT-9-add-ui-router-scaffold` | router.js (7 маршрутов + notFound), dom.js (el/clear/render), styles.css; main.js — заглушки экранов; npm build → ok |
| FT-10 | Экран компактного списка рецептов | `FT-10-add-recipe-list-screen` | recipeList.js: имя + ккал через `recipeTotalKcal` при отрисовке, «Открыть»/«Изменить», «Новый рецепт» → #/recipe/new, «Импорт из JSON» → #/import, пустое состояние с CTA; main.js подключён; стили строк/пустого состояния; npm test/build → ok |
| FT-11 | Экран справочника ингредиентов | `FT-11-add-ingredient-catalog-screen` | ingredientCatalog.js (черновик упавшей сессии завершён): общая форма createIngredientForm (переиспользуется в FT-12), список + добавление + инлайн-редактирование, клик по строке → #/ingredient/{id}; main.js подключён; стили формы. Исправлен рендер списка: строки теперь плоским `...spread` (черновик возвращал вложенный массив `.map()`, который `render` не расплющивал — при наличии ингредиентов список показывал «[object HTMLDivElement]»; аналогичный баг есть в FT-10, см. Backlog). Примечание: ~190 строк — превышение лимита 150 (§6) явльно одобрено пользователем одним коммитом |
| FT-12 | Карточка ингредиента | `FT-12-add-ingredient-detail-card` | ingredientDetail.js: маршрут #/ingredient/{id}; имя + тип + ккал (за штуку / на 100 г/мл); таблица Б/Ж/У с пометкой «не указано» при отсутствии; инлайн-редактирование через общую createIngredientForm из FT-11; кнопка «Назад к справочнику»; main.js подключён; стили таблицы. npm test/build → ok |
| FT-10 bugfix | Исправлен рендер списка рецептов | `FT-10-fix-recipe-list-render` | recipeList.js: строки теперь плоским `...spread`, как в FT-11 — при наличии рецептов список снова показывает карточки, а не «[object HTMLDivElement]». npm test/build → ok |
| FT-13 | Пикер ингредиентов для формы рецепта (переделка) | `FT-13-add-ingredient-picker-scaffold` | ingredientPicker.js: поиск по подстроке (listIngredients + filter), выбор существующего через onPick(id), быстрое создание через общую createIngredientForm («Добавить и выбрать») + addIngredient; null-safe отображение ккал («ккал не указано»). Переделан после сброса: предыдущая сессия закоммитила FT-13 дважды — второй коммит заменил рабочую реализацию битой (точное совпадение вместо подстроки, console.log + TODO-заглушка выбора, нет onPick), плюс был незакоммичен неполный черновик FT-14; всё после FT-10-fix сброшено. npm build/test → ok |
| FT-14 | Форма рецепта: каркас и таблица ингредиентов (часть 1) | `FT-14-add-recipe-form-scaffold` | recipeForm.js: поле названия, таблица позиций (имя/количество/единица), добавление через пикер (createIngredientPicker → onPick(id)), удаление позиции; единицы ограничены allowedUnitsFor (штучный → только «шт», на 100г → г/мл); поле процесса приготовления. main.js: #/recipe/new подключён к форме. styles.css: стили формы, строк позиций и пикера (из Backlog FT-13). Строки несут dataset.ingredientId для сохранения в FT-15. npm test/build → ok |
| FT-15 | Форма рецепта: валидация, сохранение, режим редактирования (часть 2) | `FT-15-complete-recipe-form` | recipeForm.js: валидация (пустое имя; количество < 0 или не число → ошибка без сохранения), сохранение через addRecipe/updateRecipe, edit mode — префилл имени/позиций/текста при #/recipe/{id}/edit, после сохранения возврат к списку. Мелкие правки вне списка файлов задачи (прецедент FT-14): main.js — маршрут recipeEdit подключён к форме; styles.css — .form-actions. Смоук: Омлет 3 яйца + 50 мл молока = 260 kcal в списке; изменение qty 3→4 → 338, порции/вес при обновлении сохраняются; просмотр рецепта ничего не меняет (updatedAt тот же); пустое имя и отрицательное количество отклоняются с сообщением; «Отмена» возвращает к списку без записи. npm test/build → ok |

## Backlog
- Массовый экспорт всех рецептов одним JSON-файлом
- Расчёт БЖУ блюда по нутриентам ингредиентов (данные уже в схеме)
