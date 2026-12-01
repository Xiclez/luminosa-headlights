# Luminosa Headlight Restoration — prototype

Static site (HTML + CSS + JS, no build step). Bilingual EN/ES, online booking with deposit (demo), and an owner dashboard preview.

- `index.html`, `styles.css`, `app.js` — the site
- `assets/` — images (work gallery from @luminosaheadlights, share image)
- `build.py` — optional: bundles everything into `publish/index.html` (single file)

Deploy: import this repo in Vercel (Framework preset: **Other**, no build command). Every push to `main` redeploys.

Prices, deposit and fog-light add-on live in `CONFIG` at the top of `app.js`.
