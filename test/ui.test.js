// ui.test.js — UI helper coverage (FT-98): router.matchRoute and recipePlural.
// Node imports the UI modules without a DOM: module evaluation touches no DOM APIs.
import assert from "node:assert/strict";

import { matchRoute } from "../src/ui/router.js";
import { recipePlural } from "../src/ui/importScreen.js";

// --- matchRoute: known routes ---
assert.deepEqual(matchRoute(""), { name: "recipes", params: {} });
assert.deepEqual(matchRoute("#/recipes"), { name: "recipes", params: {} });
assert.deepEqual(matchRoute("#/import"), { name: "import", params: {} });
assert.deepEqual(matchRoute("#/recipe/new"), { name: "recipeNew", params: {} });
assert.deepEqual(matchRoute("#/recipe/rec_1"), { name: "recipeView", params: { id: "rec_1" } });
assert.deepEqual(matchRoute("#/recipe/rec_1/edit"), { name: "recipeEdit", params: { id: "rec_1" } });
assert.deepEqual(matchRoute("#/ingredient/%D0%AF"), { name: "ingredientDetail", params: { id: "Я" } });

// --- matchRoute: unknown routes return null ---
assert.equal(matchRoute("#/unknown"), null);
assert.equal(matchRoute("#/recipes/extra"), null);
assert.equal(matchRoute("#/recipe/a/b/c"), null);

// --- matchRoute: a malformed percent escape returns null (FP-16) ---
assert.equal(matchRoute("#/recipe/%E0%A4%A"), null);
assert.equal(matchRoute("#/ingredient/%"), null);
assert.equal(matchRoute("#/ingredient/%ZZ"), null);

// --- recipePlural: Russian plural forms ---
assert.equal(recipePlural(0), "ов");
assert.equal(recipePlural(1), "");
assert.equal(recipePlural(2), "а");
assert.equal(recipePlural(4), "а");
assert.equal(recipePlural(5), "ов");
assert.equal(recipePlural(11), "ов");
assert.equal(recipePlural(12), "ов");
assert.equal(recipePlural(14), "ов");
assert.equal(recipePlural(21), "");
assert.equal(recipePlural(22), "а");
assert.equal(recipePlural(101), "");
assert.equal(recipePlural(111), "ов");
