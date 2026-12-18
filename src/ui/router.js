// Minimal hash router: maps location.hash to a screen and renders it into the app root.

import { render } from "./dom.js";

/** @typedef {{ name: string; params: Record<string, string> }} Route */

/**
 * Route result for an id segment. A malformed percent escape returns null, so
 * matchRoute falls through to the notFound screen instead of throwing (FP-16).
 * @param {string} name route name
 * @param {string} segment raw (still encoded) path segment
 * @returns {{ name: string; params: { id: string } }|null}
 */
function idRoute(name, segment) {
  try {
    return { name, params: { id: decodeURIComponent(segment) } };
  } catch {
    return null;
  }
}

// FT-37: entry point for the ingredient screens - last rendered route outside the
// ingredient family; the catalog "back" button returns there.
// FT-108: the composition editor joins the list - its back button returns to the
// recipe form too, so its route must not overwrite the entry point.
const INGREDIENT_ROUTES = new Set(["ingredients", "ingredientDetail", "composition"]);
let entryPointHash = "#/recipes";

// FT-38: recipe-form routes; their unsaved state is persisted to sessionStorage on leave.
const FORM_ROUTES = new Set(["recipeNew", "recipeEdit"]);
let recipeDraftSaver = null;

/** Register the draft saver of the currently rendered recipe form (FT-38). @param {() => void} saver */
export function setRecipeDraftSaver(saver) { recipeDraftSaver = saver; }

/** Drop the registered draft saver, e.g. after a successful save (FT-38). */
export function clearRecipeDraftSaver() { recipeDraftSaver = null; }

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
  if (path === "/composition") return { name: "composition", params: {} };
  if (path === "/recipe/new") return { name: "recipeNew", params: {} };

  let m = path.match(/^\/ingredient\/([^/]+)$/);
  if (m) return idRoute("ingredientDetail", m[1]);

  m = path.match(/^\/recipe\/([^/]+)\/edit$/);
  if (m) return idRoute("recipeEdit", m[1]);

  m = path.match(/^\/recipe\/([^/]+)$/);
  if (m) return idRoute("recipeView", m[1]);

  return null;
}

/**
 * Start the hash router and render the initial route immediately.
 * @param {HTMLElement} root container to render into (#app).
 * @param {Record<string, (params) => Node|Node[]>} screens screen map keyed by route name; "notFound" is used for unknown hashes.
 */
export function startRouter(root, screens) {
  let prevRoute = null; // FT-38: previous route, to detect leaving a recipe form screen
  const scrollMemory = new Map(); // FT-83: hash -> scrollY, restores position on a round trip
  let prevHash = "";

  const update = () => {
    scrollMemory.set(prevHash, window.scrollY); // FT-83: remember the scroll of the route being left
    const route = matchRoute(window.location.hash);
    if (route && !INGREDIENT_ROUTES.has(route.name)) entryPointHash = canonicalHash(window.location.hash);
    if (prevRoute && FORM_ROUTES.has(prevRoute.name) && recipeDraftSaver) { // FT-38: persist draft on leave
      const saver = recipeDraftSaver;
      recipeDraftSaver = null;
      try { saver(); } catch (err) { /* a failed save must not block navigation */ }
    }
    const screen = (route && screens[route.name]) || screens.notFound;
    const content = screen(route ? route.params : {});
    render(root, ...(Array.isArray(content) ? content : [content]));
    prevRoute = route;
    prevHash = window.location.hash;
    const savedScroll = scrollMemory.get(prevHash); // FT-83: restore the position when returning to a route
    if (savedScroll !== undefined) window.scrollTo(0, savedScroll);
  };

  window.addEventListener("hashchange", update);
  if (!window.location.hash || window.location.hash === "#") {
    window.location.replace("#/recipes");
  }
  update();
}

/** Entry-point hash for the ingredient screens (FT-37): where their back button returns. @returns {string} */
export function catalogEntryHash() { return entryPointHash; }
