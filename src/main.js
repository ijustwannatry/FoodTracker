// Bootstrap: seed the catalog on first run, then start the hash router with placeholder screens.
import { seedIfEmpty } from "./data/seed.js";
import { el } from "./ui/dom.js";
import { startRouter } from "./ui/router.js";
import { renderRecipeScreen } from "./ui/recipeList.js";
import { renderIngredientCatalog } from "./ui/ingredientCatalog.js";
import { renderIngredientDetail } from "./ui/ingredientDetail.js";
import { renderRecipeForm } from "./ui/recipeForm.js";

seedIfEmpty();

const app = document.querySelector("#app");

/** Placeholder screen; real screens arrive in FT-10+. @param {string} title heading text. */
function placeholder(title) {
  return () => [el("h1", "", title), el("p", "muted", "Экран появится в следующих задачах.")];
}

const screens = {
  recipes: () => renderRecipeScreen(),
  ingredients: () => renderIngredientCatalog(),
  ingredientDetail: (params) => renderIngredientDetail(params.id),
  recipeNew: () => renderRecipeForm(),
  recipeView: (params) => [el("h1", "", `Рецепт ${params.id}`), el("p", "muted", "Экран появится в следующих задачах.")],
  recipeEdit: (params) => [el("h1", "", `Редактирование ${params.id}`), el("p", "muted", "Экран появится в следующих задачах.")],
  import: placeholder("Импорт из JSON"),
  notFound: () => [el("h1", "", "Маршрут не найден"), el("p", "muted", "Проверьте адрес в строке.")],
};

startRouter(app, screens);
