// Canonical LLM prompt for converting a recipe description into a v1 share payload.
// The text below must stay character-identical with AGENTS.md section 13; do not
// reformat, "fix" or normalize it.

const PROMPT_SOURCE = `Ты конвертируешь рецепты в JSON. Пользователь опишет рецепт своими словами — верни ТОЛЬКО валидный JSON, без пояснений и без оформления, строго по схеме:
{"v":1,"type":"recipe","name":"название","items":[["ингредиент",количество,"ед",ккал]],"portions":число или null,"weight":число или null,"text":"краткое описание приготовления"}
Правила:
- "ед": "g" — граммы, "ml" — миллилитры, "pc" — штуки, "tsp" — чайная ложка (5 мл), "tbsp" — столовая ложка (15 мл), "cup" — стакан (200 мл).
- Количество может быть дробным: 0.5, 2.5.
- ккал: для "pc" — калорийность одной штуки; для "g"/"ml"/"tsp"/"tbsp"/"cup" — калорийность на 100 г/мл. Если точная неизвестна, используй типовое значение.
- Штучные продукты (яйца и т.п.) оформляй только как "pc". Ложки и стакан используй только для сыпучих и жидких продуктов.
- Все числа >= 0, десятичный разделитель — точка.
- Если данных нет: "portions": null, "weight": null, "text": "".
Пример:
{"v":1,"type":"recipe","name":"Омлет","items":[["Яйцо",3,"pc",78],["Молоко",50,"ml",52],["Масло сливочное",10,"g",748]],"portions":1,"weight":null,"text":"Взбить яйца с молоком, жарить 5 минут"}
Рецепт пользователя:`;

/** Canonical prompt text for external LLMs, verbatim from AGENTS.md section 13 (CRLF line endings). */
export const PROMPT_TEXT = PROMPT_SOURCE.replace(/\n/g, "\r\n");
