// Minimal hash router: maps location.hash to a screen and renders it into the app root.

import { render } from "./dom.js";

/** @typedef {{ name: string; params: Record<string, string> }} Route */

const decode = (segment) => decodeURIComponent(segment);

// FT-37: entry point for the ingredient screens - last rendered route outside the
// ingredient family; the catalog "back" button returns there.
const INGREDIENT_ROUTES = new Set(["ingredients", "ingredientDetail"]);
let entryPointHash = "#/recipes";

/** Normalize a location hash to a routable one (empty or bare "#" -> main screen). @param {string} [hash] */
function canonicalHash(hash) { return (hash === "" || hash === "#") ? "#/recipes" : hash; }

/**
 * Match a location hash against the known route table.
 * @param {string} [hash] value of location.hash, e.g. "#/recipe/rec_1/edit".
 * @returns {Route|null} matched route; null for unknown hashes. Empty hash maps to "recipes".
 */
export function matchRoute(hash) {
  const path = String(hash || "").replace(/^#/, "");
  if (path === "" || path === "/") return { name: "recipes", params: {} };
  if (path === "/recipes") return { name: "recipes", params: {} };
  if (path === "/ingredients") return { name: "ingredients", params: {} };
  if (path === "/import") return { name: "import", params: {} };
  if (path === "/recipe/new") return { name: "recipeNew", params: {} };

  let m = path.match(/^\/ingredient\/([^/]+)$/);
  if (m) return { name: "ingredientDetail", params: { id: decode(m[1]) } };

  m = path.match(/^\/recipe\/([^/]+)\/edit$/);
  if (m) return { name: "recipeEdit", params: { id: decode(m[1]) } };

  m = path.match(/^\/recipe\/([^/]+)$/);
  if (m) return { name: "recipeView", params: { id: decode(m[1]) } };

  return null;
}

/**
 * Start the hash router and render the initial route immediately.
 * @param {HTMLElement} root container to render into (#app).
 * @param {Record<string, (params) => Node|Node[]>} screens screen map keyed by route name; "notFound" is used for unknown hashes.
 */
export function startRouter(root, screens) {
  const update = () => {
    const route = matchRoute(window.location.hash);
    if (route && !INGREDIENT_ROUTES.has(route.name)) entryPointHash = canonicalHash(window.location.hash);
    const screen = (route && screens[route.name]) || screens.notFound;
    const content = screen(route ? route.params : {});
    render(root, ...(Array.isArray(content) ? content : [content]));
  };

  window.addEventListener("hashchange", update);
  if (!window.location.hash || window.location.hash === "#") {
    window.location.replace("#/recipes");
  }
  update();
}

/** Entry-point hash for the ingredient screens (FT-37): where their back button returns. @returns {string} */
export function catalogEntryHash() { return entryPointHash; }
