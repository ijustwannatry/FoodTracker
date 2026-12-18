// Bootstrap: seed the catalog on first run, then start the hash router with the app screens.
import { seedIfEmpty } from "./data/seed.js";
import { migrateLegacyPhotos, sweepOrphanPhotos } from "./data/recipeRepo.js";
import { el } from "./ui/dom.js";
import { startRouter } from "./ui/router.js";
import { renderRecipeScreen } from "./ui/recipeList.js";
import { renderIngredientCatalog } from "./ui/ingredientCatalog.js";
import { renderIngredientDetail } from "./ui/ingredientDetail.js";
import { renderRecipeForm } from "./ui/recipeForm.js";
import { renderCompositionEditor } from "./ui/compositionEditor.js";
import { renderRecipeView } from "./ui/recipeView.js";
import { renderImportScreen } from "./ui/importScreen.js";

try {
  seedIfEmpty(); // FT-68: first-run seeding from catalog-seed.json
} catch (err) {
  // FT-68: an invalid seed file must not crash the app — show the Russian
  // error on the body, since the router replaces #app content on every route.
  const errLine = el("p", "form-error");
  errLine.setAttribute("aria-live", "polite"); // FT-83: form errors are announced by screen readers
  document.body.prepend(errLine);
  errLine.textContent = err instanceof Error ? err.message : String(err);
}
await migrateLegacyPhotos(); // FT-50: move legacy embedded photos into IndexedDB before the UI starts
sweepOrphanPhotos(); // FT-94: best-effort cleanup of orphan photo blobs; never blocks startup

const app = document.querySelector("#app");

const screens = {
  recipes: () => renderRecipeScreen(),
  ingredients: () => renderIngredientCatalog(),
  ingredientDetail: (params) => renderIngredientDetail(params.id),
  recipeNew: () => renderRecipeForm(),
  recipeView: (params) => renderRecipeView(params.id),
  recipeEdit: (params) => renderRecipeForm(params.id),
  composition: () => renderCompositionEditor(),
  import: () => renderImportScreen(),
  notFound: () => [el("h1", "", "Маршрут не найден"), el("p", "muted", "Проверьте адрес в строке.")],
};

startRouter(app, screens);

// PWA: register the service worker in production builds only (keeps dev/HMR unaffected).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`); });
}
