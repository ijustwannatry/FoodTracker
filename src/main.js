// Minimal bootstrap: renders the app heading into #app.
const app = document.querySelector('#app');

if (app) {
  const h1 = document.createElement('h1');
  h1.textContent = 'FoodTracker';
  app.append(h1);
}
