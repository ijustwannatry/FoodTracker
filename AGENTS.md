\# AGENTS.md — FoodTracker 


\## 0. Verify repository state before anything else:
   - Run `git status --porcelain`. If the output is not empty, do NOT
     start the task. List the modified files and stop — a dirty tree
     means the previous session crashed mid-task.
   - Run `git log -1 --oneline`. The commit name must match the task
     marked "Last completed" in PROGRESS.md. If they disagree, report
     the mismatch and stop.

\## 1. Project Overview

FoodTracker is a browser-only web app for calorie counting of homemade recipes.

No backend, no external services. The user maintains a catalog of ingredients,

composes recipes, gets total kcal plus kcal per serving or per 100 g of the

finished dish, browses ingredient nutrition data, and exchanges recipes with

other people via JSON and QR codes. All data lives in the browser.



\## 2. Domain Rules (single source of truth — never re-derive from chat history)



\### Entities

Ingredient:

\- `id`: string, format `ing\_<random>`

\- `name`: string

\- `unitMode`: `"perPiece"` | `"per100g"`

\- `kcalPerPiece`: number >= 0, used only when `unitMode === "perPiece"`, else `null`

\- `kcalPer100g`: number >= 0, used only when `unitMode === "per100g"`, else `null`.

&#x20; The same value applies to milliliters (treated as kcal per 100 ml).

\- `nutrients`: `null` or object `{ protein, fat, carbs }`. Values are numbers >= 0

&#x20; or null. Semantics follow `unitMode`: per piece for `"perPiece"`, per 100 g/ml

&#x20; for `"per100g"`. The object is open for future keys (minerals etc.).

&#x20; Nutrients are display-only in v1; recipe-level nutrition totals are NOT computed.



Recipe:

\- `id`: string, format `rec\_<random>`

\- `name`: string

\- `items`: array of `{ ingredientId, quantity, unit }`, `unit` is `"g" | "ml" | "pc"`

\- `portions`: number >= 0 or `null`

\- `cookedWeightG`: number >= 0 or `null` (grams of finished dish)

\- `processText`: string (cooking instructions)

\- `createdAt`, `updatedAt`: timestamps



\### Rules

\- Piece-type ingredients (e.g. eggs) always use unit `"pc"`; per-100g ingredients

&#x20; use `"g"` or `"ml"` per recipe item.

\- Every numeric value may be zero (including kcal — example: water). Validation

&#x20; rejects only negative, non-finite, or non-numeric values.

\- Ingredient is the single source of truth. Recipes reference ingredients by id.

&#x20; Never store copied or precomputed kcal inside a recipe. Editing an ingredient

&#x20; automatically affects all recipes.

\- Recipe kcal is always computed on read/open, never cached or stored.

\- Ingredient deletion is not supported in v1 (protects recipe references).

&#x20; Edit only.

\- Calculations:

 - item kcal: unit `pc` → `quantity \* kcalPerPiece`; unit `g`/`ml` →

&#x20;   `quantity / 100 \* kcalPer100g`

&#x20; - total = sum of item kcal; missing ingredient reference → treat as 0 kcal,

&#x20;   never crash

&#x20; - per serving = `Math.ceil(total / portions)`, only if `portions > 0`

&#x20; - per 100 g = `Math.ceil(total / cookedWeightG \* 100)`, only if `cookedWeightG > 0`

&#x20; - if BOTH portions and cookedWeightG are filled → show per-100g value

&#x20;   (weight has priority)

&#x20; - displayed total = `Math.ceil(total)`

\- UI language: Russian. Code identifiers and comments: English.



\## 3. Approved Stack \& Libraries

\- Vanilla JavaScript, ES modules. No UI framework.

\- Vite as the only dev dependency (dev server + build).

\- Runtime dependencies: exactly two, both for QR features only: `qrcode` (generation) and `jsqr` (decoding). No other runtime dependency may be added without explicit user approval.



\## 4. Folder Structure

foodtracker/

├── index.html

├── package.json

├── .gitignore

├── PLAN.md

├── AGENTS.md

├── PROGRESS.md

├── test/

│ ├── domain.test.js

│ └── share.test.js

└── src/

├── main.js

├── styles.css

├── domain/

│ ├── units.js

│ ├── validation.js

│ └── calculations.js

├── data/

│ ├── storage.js

│ ├── ingredientRepo.js

│ ├── recipeRepo.js

│ └── seed.js

├── share/

│ ├── shareFormat.js

│ ├── promptText.js

│ └── qr.js

└── ui/

├── router.js

├── dom.js

├── recipeList.js

├── recipeView.js

├── recipeForm.js

├── ingredientCatalog.js

├── ingredientDetail.js

├── ingredientPicker.js

├── importScreen.js

├── shareModal.js

└── qrScanner.js



Do not create files outside this tree unless the task explicitly says so.



\## 5. Coding Conventions

\- ES modules, one module per file, named exports.

\- `domain/` and `share/` are pure: no DOM, no imports from `data/` or `ui/`.

\- `data/` may import `domain/`; no DOM.

\- `ui/` may import `domain/`, `data/`, `share/`.

\- camelCase for functions/variables, UPPER\_SNAKE for constants.

\- Small functions (\~30 lines max), early returns.

\- JSDoc on public functions of `data/`, `share/`. Comments only for non-obvious logic. No leftover `console.log`.



\## 6. Engagement Rules (strict)

\- One task from PLAN.md per iteration.

\- Start every session by reading ONLY `AGENTS.md` and `PROGRESS.md`.; Never scan the whole repository.

\- Before coding a task, read ONLY the files listed in that task.

\- Minimal diffs. Do not rewrite, reformat, or refactor code outside the current task.

\- If you spot a bug or improvement outside the current task: add it to the Backlog section of `PROGRESS.md`. Do not fix it.

\- Hard limit: 150 modified lines per task. If a task exceeds it, stop and propose a split.

\- Never modify `PLAN.md`. All status goes to `PROGRESS.md`.

\- Keep replies concise: no restating requirements, no long explanations.
\- Before every commit, run `git diff --shortstat` on the staged changes.
  If insertions + deletions exceed 150: DO NOT commit. Stop and propose
  a split (FT-<N>a / FT-<N>b with exact scope of each part), then wait
  for the user's decision. Never compress or rewrite code just to fit
  the limit.
\- The notify command is infrastructure, not a task. Run it EXACTLY once,
  verbatim as specified. If it fails or errors, do NOT retry, do NOT send
  test messages, do NOT investigate encodings or workarounds. Skip it,
  add one line about the failure to PROGRESS.md Notes, and continue the
  Stop Rule. The user maintains the notify script.


\## 7. Git Workflow

\- Repository lives in the project root (created in FT-1).

\- Commit after EVERY completed task.

\- The commit must include code changes AND the updated `PROGRESS.md` together.

\- Commit message format: `FT-<N>-<short-description>`, Latin, kebab-case at most 5 words. Example: `FT-3-add-calculations-core`.



\## 8. PROGRESS.md Protocol

Format:
# PROGRESS



\## Status

\- Last completed: FT-0 (none)

\- Next: FT-1

\- Blockers: none



\## Log

| Task | Description | Commit | Notes |

| :--- | :--- | :--- | :--- |



\## Backlog

\- Массовый экспорт всех рецептов одним JSON-файлом

\- Расчёт БЖУ блюда по нутриентам ингредиентов (данные уже в схеме)

Update Status and Log in every commit.



\## 9. Stop Rule

After committing:
1. Run EXACTLY once:
   node ../notify/notify.mjs "<commit message> - done"
   where <commit message> is the exact commit name (FT-<N>-<short-description>).
   The message MUST be pure ASCII: use a plain hyphen "-", never an em-dash,
   never Cyrillic or any other non-ASCII character.
   For checkpoint tasks append the block number, e.g. "FT-4-domain-tests - done block 1".
2. Output 3–5 lines: task ID, files changed, lines changed, next task.
Then STOP. Continue only on the user's explicit request.
If the completed task is marked as a checkpoint in PLAN.md, additionally
output a block summary: tasks done, what works now, how to verify manually.

The commit is the hard boundary of the iteration. After the commit is
created, no further file edits, no `git commit --amend`, no additional
changes in this session — regardless of anything you notice. Any problem
discovered after the commit (limit exceeded, missed file, defect) is
recorded in PROGRESS.md Backlog/Notes and reported via the notify script.
Fixes happen only in a later iteration, on the user's explicit request.


\## 10. Error Rule

If acceptance criteria fail after 3 attempts: stop, write the blocker into

PROGRESS.md Status, wait for the user. Do not continue silently and do not

rewrite the plan.

Also run exactly once: node ../notify/notify.mjs "FT-<N> - blocked - <short reason>"


\## 11. Session Start Protocol

1\. Read `AGENTS.md`, then `PROGRESS.md`.

2\. Determine the next task from Status.

3\. Read only that task's definition in `PLAN.md`.

4\. Read only the files listed in the task.

5\. Implement, verify acceptance criteria, update `PROGRESS.md`, commit, stop.



\## 12. Share Format v1



Recipe payload:

{"v":1,"type":"recipe","name":"Омлет","items":\[\["Яйцо",3,"pc",78],\["Молоко",50,"ml",52,{"p":2.9,"f":3.3,"c":4.7}]],"portions":1,"weight":null,"text":"Взбить, жарить 5 минут"}

- Item tuple: `\[name, quantity, unit, kcal]` or `\[name, quantity, unit, kcal, {"p":..,"f":..,"c":..}]`

&#x20; (nutrients element is optional).

\- `kcal`: per piece for `"pc"`, per 100 g/ml for `"g"`/`"ml"`.

\- `portions`, `weight`, `text` may be null / empty string.



Catalog payload:
{"v":1,"type":"catalog","ingredients":\[{"name":"Яйцо","mode":"perPiece","kcal":78,"n":{"p":12.7,"f":10.6,"c":0.7}}]}

- `mode` is `"perPiece"` or `"per100g"`; `n` is optional.



Import rules:

\- Ingredient matching: exact name equality after trim, case-sensitive

&#x20; (per user requirement).

\- Recipe import: matched names use the existing ingredient id; if the imported

&#x20; unit conflicts with the ingredient `unitMode`, coerce the unit to the

&#x20; ingredient's allowed default and mark it as a warning. Unmatched names are

&#x20; auto-created from the payload; kcal is required for auto-creation — items

&#x20; without kcal go to the error list and are skipped. The recipe is always

&#x20; created as a new one.

\- Catalog import: new names are added; existing names get kcal/nutrients

&#x20; updated when present in the payload.

\- Invalid JSON, unknown `v`, or unknown `type` → show an error message,

&#x20; change nothing.



QR rules:

\- Generation: `qrcode` package, error correction level M, rendered as dataURL.

\- Payload > 1500 chars → show a warning that scanning may be unreliable.

\- Payload > 2500 chars → do not render QR, offer text copy only.

\- Scanning: `jsqr` on camera frames via `getUserMedia` (requires secure

&#x20; context: localhost or HTTPS) plus fallback decoding of an uploaded image

&#x20; file. Always stop camera tracks when the scanner closes.



\## 13. LLM Prompt Hint (canonical text)

`src/share/promptText.js` must export EXACTLY this string, verbatim:
Ты конвертируешь рецепты в JSON. Пользователь опишет рецепт своими словами — верни ТОЛЬКО валидный JSON, без пояснений и без оформления, строго по схеме:

{"v":1,"type":"recipe","name":"название","items":\[\["ингредиент",количество,"ед",ккал]],"portions":число или null,"weight":число или null,"text":"краткое описание приготовления"}

Правила:

"ед": "g" — граммы, "ml" — миллилитры, "pc" — штуки.

ккал: для "pc" — калорийность одной штуки; для "g"/"ml" — калорийность на 100 г/мл. Если точная неизвестна, используй типовое значение.

Штучные продукты (яйца и т.п.) оформляй только как "pc".

Все числа >= 0, десятичный разделитель — точка.

Если данных нет: "portions": null, "weight": null, "text": "".

Пример:

{"v":1,"type":"recipe","name":"Омлет","items":\[\["Яйцо",3,"pc",78],\["Молоко",50,"ml",52],\["Масло сливочное",10,"g",748]],"portions":1,"weight":null,"text":"Взбить яйца с молоком, жарить 5 минут"}

Рецепт пользователя:


The hint intentionally does not request nutrients to keep QR payloads small.

The format still accepts the optional nutrients element on import.



\## 14. Manual Test Checklist (for FT-22 and any verification)

1\. Create ingredient with 0 kcal (water) — saves and is usable.

2\. Piece-type ingredient (egg) in a recipe — total is correct.

3\. Change ingredient kcal → open recipe → total recalculated.

4\. Quantity 0 is accepted and gives 0 kcal.

5\. Only portions filled → kcal per serving shown, rounded up.

6\. Only cooked weight filled → kcal per 100 g shown, rounded up.

7\. Both filled → per-100 g value shown.

8\. Neither filled → only total shown.

9\. First launch seeds the catalog; second launch creates no duplicates.

10\. Data survives page reload.

11\. Ingredient card shows kcal and nutrients; "не указано" when absent.

12\. Round trip: export a recipe → copy text → import it → totals match.

13\. Import with unknown ingredient name auto-creates that ingredient.

14\. QR: generated code decodes back via scanner or uploaded photo;

&#x20;   >1500 chars shows warning; >2500 refuses QR.

15\. Prompt hint copy button yields text identical to AGENTS.md §13.


