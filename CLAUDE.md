# Interface defaults

Use shadcn/ui Neutral as the default design system for this generator. Put shared tokens and native control styles in `ui.css`; put layout in `styles.css`. Prefer the existing button variants, field styles, sliders, native selects, checkboxes and disclosure sections for new controls. Preserve native keyboard behavior and visible focus states.

This is an offline HTML app: adapt shadcn/ui patterns to native elements and local CSS. Do not add React, a build step, a CDN, or runtime dependencies just to install registry components. Keep artboard colors and rendering parameters separate from interface tokens.

# Project map

Offline app: classic `<script>` tags in `index.html` (order matters), no modules, no build. Code is dense with long lines: `Grep` for the symbol and `Read` with `offset`/`limit` rather than whole files.

| File | Role |
|---|---|
| `src/field.js` | Settings schema (`groups`, defaults), `clean()` validation, ray descriptors, periodic clock, OKLCH palette. No GPU. |
| `src/renderer.js` | Kresty state adapter, ray aperture, GPU spectral/background compositor. |
| `src/grid.js` | Grid mode: symbol rasterizer, SVG export. |
| `src/traced.js` | Traced (strokes) mode and its SVG export. |
| `src/export.js` | PNG, VP9/WebM, H.264/MP4 at independent resolution. |
| `src/panel.js` | Basic/PRO section layout of controls. |
| `src/app.js` | UI wiring, numeric drafts, playback, dragging, presets; exposes `window.LightStudio`. |
| `index.html`, `styles.css`, `ui.css` | Markup, layout, shared tokens/controls. |
| `tests/*.test.cjs` | Node tests for field, panel, grid, traced. `tests/browser.cjs` is the headless smoke test. |

# Do not read or edit

- `src/kresty-engine.js` is generated (145 KB). Never hand-edit; regenerate with `npm run bundle-engine` (Node 24+).
- `vendor/kresty/` is an unchanged upstream snapshot. Read only when touching engine integration; see `NOTICE.md` (the licence is unconfirmed).
- `docs/archive/` and `docs/CHANGELOG.md` are history. Current behaviour lives in `README.md` and the code.
- `tests/output/` holds git-ignored screenshots.

# Commands

- `npm test`: unit tests, no browser. Run after changing `field`, `panel`, `grid`, `traced`.
- `npm run smoke`: headless Chrome (software WebGL) smoke test of all three modes; needs `playwright` resolvable (e.g. `NODE_PATH=<dir>/node_modules`) and Node on PATH (`~/.local/node-v24.22.3/bin`); run for any rendering or UI change. Exit code 1 on page errors.
- GPU appearance, export playback and performance need a manual look in the browser; say so rather than claiming they were verified.

# Conventions

- Saved presets must keep loading: legacy fields stay in state; do not rename or drop settings keys without a migration in `field.js`.
- UI text is Russian; code and comments are English.
- Prefer a mechanical, behaviour-neutral reformat as its own change before logic edits.
- Keep `README.md` as current state only; put history in `docs/CHANGELOG.md`.
