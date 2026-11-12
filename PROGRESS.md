# PROGRESS

## Status

- Last completed: FT-3
- Next: FT-4
- Blockers: none

## Log

| Task | Description | Commit | Notes |
| :--- | :--- | :--- | :--- |
| FT-1 | Репозиторий и каркас проекта (Vite, index.html, main.js) | `FT-1-init-project-scaffold` | npm install/build/dev/test проверены; страница показывает «FoodTracker» |
| FT-2 | Единицы измерения и валидация чисел | `FT-2-add-units-and-validation` | units.js + validation.js; нули разрешены, отрицательные/нечисловые отклоняются |
| FT-3 | Ядро расчётов калорийности | `FT-3-add-calculations-core` | calculations.js: itemKcal/recipeTotalKcal/kcalPerServing/kcalPer100g/ceilUp; отсутствующий ингредиент → 0, порции/вес ≤ 0 или null → null. Примечание: пример «3 шт × 78 = 210» из плана арифметически неверен (3×78=234); реализация следует формуле из AGENTS.md §2 |

## Backlog

- Массовый экспорт всех рецептов одним JSON-файлом
- Расчёт БЖУ блюда по нутриентам ингредиентов (данные уже в схеме)
