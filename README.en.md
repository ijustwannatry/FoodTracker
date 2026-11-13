# FoodTracker 🍲

Calorie counting for homemade recipes — right in your browser. No account, no server: all data stays local in your browser.

[Русский](README.md) · English

## Features

- **Ingredient catalog** — calories per piece (egg) or per 100 g/ml, plus protein/fat/carbs
- **Recipes from the catalog** — total kcal and a "per serving" or "per 100 g of finished dish" metric; edit an ingredient and every recipe recalculates automatically
- **Recipe sharing** — export as JSON or QR code; import from text, scan with the camera or from a photo
- **AI assistant hint** — built-in prompt: describe a recipe in words, send it to any LLM and import the JSON it returns
- **PWA** — install on phone/desktop and work offline (manifest + service worker)

## Quick start

```bash
npm install      # dependencies: vite, qrcode, jsqr
npm run dev      # development mode → http://localhost:5173
npm test         # domain and share-format tests
npm run build    # production build into dist/
npm run preview  # local preview of the built app
```

## How it works

- On first launch a starter catalog is created automatically (water, egg, milk, flour, butter, rice).
- Zero calories is a valid value (water); only negative and non-numeric values are rejected.
- Data lives in your browser's `localStorage` (`ft:ingredients`, `ft:recipes`) and is never sent anywhere.

## Install as an app

- **Desktop** (Chrome/Edge): browser menu → "Install FoodTracker".
- **Phone**: open the page over HTTPS, then use "Add to Home Screen" / "Install app".
- Camera QR scanning requires HTTPS and getUserMedia support; if no camera is available — upload a photo of the QR code instead.

## Publishing on GitHub Pages

1. Create a repository and push the project: `git remote add origin <url> && git push -u origin master`.
2. Build the app (`npm run build`) and copy the contents of `dist/` into a `docs/` folder at the repo root.
3. On GitHub: Settings → Pages → Source: **Deploy from a branch** → branch `master` (or your main branch), folder `/docs`.
4. The site will be available at `https://<username>.github.io/<repo>/` — substitute your own username and repository name.

To update the site: repeat step 2 (commit + push) — Pages redeploys automatically.

## Share format (v1)

```json
{"v":1,"type":"recipe","name":"Omelette","items":[["Egg",3,"pc",78],["Milk",50,"ml",52]],"portions":1,"weight":null,"text":"Whisk, fry for 5 minutes"}
```

Units: `g` — grams, `ml` — millilitres, `pc` — pieces. Kcal: per piece for `pc`; per 100 g/ml for `g`/`ml`.

## Project structure

```
src/domain   pure logic: units, validation, calorie calculations
src/data     storage (localStorage) and ingredient/recipe repositories
src/share    share format, QR codes (qrcode/jsqr), AI prompt hint
src/ui       screens: recipe list, form, view, catalog, import, QR scanner
test         domain and share-format tests (node --test)
```

No license is specified — add a `LICENSE` file if you plan to share the code publicly.
