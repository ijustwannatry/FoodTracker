// Minimal bootstrap: seeds the catalog on first run, then renders the app heading into #app.
import { seedIfEmpty } from "./data/seed.js";

const app = document.querySelector('#app');

seedIfEmpty();

if (app) {
  const h1 = document.createElement('h1');
  h1.textContent = 'FoodTracker';
  app.append(h1);
}
