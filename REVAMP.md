# Constellations — Revamp Architecture Document

## Overview

This document captures the architecture decisions, design system choices, and technical tradeoffs made during the revamp of the Constellations project from a 2020-era learning exercise into a polished, production-grade portfolio piece.

## Before: The Original (June 2020)

The original project was built as a Three.js learning exercise over 3 days. It worked, but carried the hallmarks of a first pass:

### Tooling
- **Webpack 4** with 3 config files (`webpack.common.js`, `webpack.dev.js`, `webpack.prod.js`)
- **node-sass** (deprecated, C++ binding dependency)
- **Babel** with preset-env and optional chaining plugin
- 15+ devDependencies for a single-page app
- Committed `dist/` folder to the repo (manual build-then-push workflow)

### Code Quality
- **`three.js`** (220 lines): monolithic file with all scene logic — planets, stars, asteroids, camera, animation loop, disposal
- **`scroll.js`** (217 lines): a copy of three.js with ~95% of the code commented out — an abandoned experiment that was never cleaned up
- **`canvas.js`** (37 lines): an unused class for a canvas example, never imported anywhere
- **`index.js`**: imported scroll.js (commented out), empty `main()` function
- No ES module structure, no separation of concerns

### HTML/CSS
- Bare HTML shell with inline nav instructions
- Raw image tags for social icons (`angellist.png`, `github.png`, etc.)
- BEM-ish CSS with hardcoded values, no variables
- No responsive design, no meta viewport handling beyond the basics

### Deployment
- Manual: run `npm run webpack:build`, then `git add/commit/push`
- GitHub Pages served from committed `dist/` on master

## After: The Revamp

### Tooling — Webpack to Vite

**Decision**: Replace Webpack 4 + Babel + node-sass + postcss with Vite.

**Why**: Vite provides native ES module dev server, zero-config production bundling, and handles CSS/assets out of the box. For a vanilla JS + Three.js project, Webpack's complexity was pure overhead.

**Tradeoffs considered**:
- **Keep Webpack, upgrade to 5?** — Still requires loader config boilerplate. Not worth the migration effort for what Vite gives us for free.
- **Parcel?** — Viable, but Vite has better ecosystem momentum and Three.js community adoption.
- **No bundler (importmaps)?** — Three.js npm imports make this impractical without a CDN shim.

**Result**:
- 3 config files → 1 (`vite.config.js`)
- 15+ devDependencies → 1 (`vite`)
- Build time: sub-second

### Code Architecture

**Decision**: Delete dead code, refactor into clean ES modules.

**Files removed**:
- `scroll.js` — 217 lines of commented-out dead code
- `canvas.js` — unused class, never imported
- `composer.json`, `index.php` — PHP artifacts from an earlier iteration
- `sources.txt` — reference links (moved to README)
- `postcss.config.js`, `webpack.*.js` — replaced by Vite

**Structure today** (December 2026). Files marked *pure* import neither Three.js nor the DOM, so the tests run them in Node.
```
scripts/
  build-sky.mjs      — Builds src/data/sky.json from the HYG and d3-celestial catalogs
  textures.py        — Resizes the spacecraft maps into public/textures/
  narration.py       — Trims and levels the recorded narration, times the subtitles (faster-whisper)
vite-plugins/
  absolute-og-image.js — Gives the link-preview image a full address in the build
public/
  textures/          — 18 maps for the close-ups (WebP, one PNG), loaded when a body is picked
  audio/narration/   — 43 narration clips for YOLO mode, loaded as the show plays
src/
  main.js            — Entry point: the panel, the list, the Sky / 3D switch, the time controls
  data/
    sky.json         — 8,724 stars and 88 constellations (CC BY-SA 4.0, see NOTICE.md)
    captions.json    — Subtitle timings for the narration, written by narration.py
  scripts/
    scene.js         — The sky: star, line and Milky Way shaders, camera, picking, labels,
                       planets and their trails, the frame loop; opens and closes the close-ups
    closeup.js       — A body's close-up: its own scene, camera and controls, in the body's radius;
                       loaded the first time a body is picked
    station.js       — The space station's close-up: its own scene, in metres, with Earth below;
                       loaded the first time the station is picked
    tiles.js         — Sharp ground for a close-up: fetches a map's tiles round the point in view
                       (NASA GIBS for Earth) into pictures that wrap round as the view moves
    visitors.js      — The faint craft that cross the sky in YOLO mode
    bloom.js         — The glow around bright things, drawn over the finished frame
    frames.js        — A frame loop that keeps running when the tab is hidden
    tour.js          — YOLO mode: the show, its card, narration and subtitles
    tour-music.js    — The music and sound effects, synthesised with the Web Audio API
    sky.js           — pure: sky maths (coordinates, colours, constellation facts)
    planets.js       — pure: the Sun, Moon, planets and dwarf planets on any date, 1800–2050
    bodies.js        — pure: shape, tilt, spin and moons for the close-ups
    station-data.js  — pure: the station's orbit and Earth's turn
    tour-stops.js    — pure: YOLO mode's stops and cards, in order
    look-keys.js     — pure: which keys turn the view and which belong to a focused control
  styles/
    main.css         — All styles with CSS custom properties
```

**Key refactoring decisions**:
- **The scene split once the close-ups arrived.** The March 2026 revamp kept one scene module because everything in it shared one `scene`, `camera` and `renderer`. A close-up broke that: a planet is drawn in units of its own radius and the space station in metres, while the sky's stars sit 1,000 units out, so each close-up got its own scene, camera and controls, drawn over the sky, and shares only the renderer. `scene.js` still owns the sky and decides which close-up is open. YOLO mode (`tour.js`) is outside the scene on purpose: it moves the camera only through the same calls the list and the Sky / 3D switch use, so the show can never reach a state the page can't.
- **The close-ups load when first picked; YOLO mode does not.** `closeup.js` and `station.js` are fetched with `import()` the first time a body or the station is picked, and the turn towards it waits for them. YOLO mode stays in the main bundle on purpose: the page's music (`tour-music.js`) plays from the first click anywhere, and Safari lets the narrator speak later only if its first `play()` runs inside the YOLO click itself, which an `await import()` would break. The split saved 12.7 KB gzipped (4%), because three.js and the star catalog are most of the bundle.
- **Pure modules for everything the tests check.** The astronomy (`sky.js`, `planets.js`, `bodies.js`, `station-data.js`) and the tour's script (`tour-stops.js`) touch neither Three.js nor the DOM, so 79 tests run them in Node with no browser and no extra dependencies.
- **Assets the code loads at run time sit in `public/`** and are addressed from `import.meta.env.BASE_URL`, so they keep their names and are fetched only when needed; the share image is imported through `index.html` so Vite hashes it.

### Frontend Design — the real sky (December 2026)

The March 2026 revamp kept the 2020 scene: textured planets, ships, asteroids and a random star field, with a serif "observatory HUD". In December 2026 it was rebuilt around real data, because a portfolio piece called *constellations* should show real constellations.

**What changed**:
- **Data, not decoration.** 8,724 naked-eye stars from HYG v4.1 at their measured positions and distances, and the 88 IAU constellations from d3-celestial, joined by `scripts/build-sky.mjs` into one 385 KB JSON file (150 KB gzipped). Serpens comes in two pieces in both catalogs and is merged, so the count is 88.
- **One idea to show.** The Sky / 3D switch moves each star from the sky sphere out to its true distance. The figure you picked turns side-on and visibly falls apart, which is the point of the page.
- **Removed:** the ships, the made-up planets, WASD flying, the speed slider and auto-rotate. They were keyboard-only or invented, and the page is meant to be accurate and to work the same on a phone.
- **Honest about the model.** The Milky Way band is drawn by a shader in galactic coordinates, not photographed; the page and the README say so. The README's "How accurate is it?" table lists what is measured, converted, conventional or modelled.

**Rendering**:
- All stars are one `THREE.Points` draw. Each star carries both positions (sky and space) and the shader mixes them by one uniform, so the switch is a single tween. In 3D, a star's size comes from m = M + 5 log₁₀(d / 10 pc) measured from the camera, so stars brighten as you approach them.
- Constellation lines use the same two-position trick, plus a per-segment index so a picked figure draws itself stroke by stroke.
- Picking measures the pointer's distance to every projected line segment on screen (18px for a mouse, 32px for touch), so a thin line is still easy to tap.
- The panel covers part of the screen, so the projection is shifted with `camera.setViewOffset` to centre the view in the open sky beside or above it. Labels and picking use the same projection, so they follow without extra code.

**Design system**:
- **Type**: Newsreader 500 for the title and headings, IBM Plex Mono 400 for everything else. Only those two weights load.
- **Colour**: void `#05060a`, starlight `#ece8df`, and amber `#ffb547` used only for the picked constellation, the active view and the main button.
- **Surfaces**: one flat, opaque panel with a 1px border; no shadows, no scanlines or grids. One starlight focus ring on every control. Hovers only apply under `(hover: hover) and (pointer: fine)`, and touch screens get touch wording and 40px tap targets.
- **Motion**: camera flights and the figure drawing honour `prefers-reduced-motion` in JavaScript, because the CSS media query does not reach a WebGL canvas.

**Tradeoffs**:
- **No framework** — still a single view with a handful of controls.
- **Data in the bundle** rather than fetched — one request, and the 150 KB gzipped is smaller than the 3D models it replaced.
- **GSAP** is still listed in `package.json` but nothing imports it, so it is not in the bundle. Removing it changes the lockfile, so it waits for the next dependency update.

### Deployment — GitHub Pages via Actions

**Decision**: GitHub Pages with a GitHub Actions CI/CD pipeline.

**Why not Vercel or Render?**
- This is a static site — no SSR, no API routes, no server logic.
- GitHub Pages is free, zero-config for static hosting, and the deployment lives alongside the code.
- Portfolio diversity: using Vercel for frontend apps, Render for full-stack, and GitHub Pages for static visualizations shows deliberate tool selection rather than defaulting to one platform.

**Pipeline**:
- Push to `master` triggers build
- Vite builds to `dist/`
- `actions/upload-pages-artifact` + `actions/deploy-pages` handle deployment
- Concurrency group prevents overlapping deploys

**Tradeoff**: GitHub Pages doesn't support server-side redirects or edge functions. Not relevant for this project, but worth noting.

**Update, 2026-12-12**: hosting moved to Vercel, which deploys on every push to `master`. alextong.me serves the app at `/constellations` through a proxy, and the redirect GitHub Pages couldn't do (this host's root to that page) is now in `vercel.json`. The Pages workflow is gone; CI still runs the tests and the build.

### What Was Kept

- **The name and the idea** — a sky you can turn around in, now with the real stars.
- **OrbitControls** — still the right model: in the sky view the camera sits at the Sun and drag turns it; in 3D it orbits the Sun or the picked figure.
- **Vite, the GitHub Pages pipeline and the tests' runner** — unchanged.
- **favicon.ico**.

The 2020 3D models, textures, custom font and GIFs were deleted. Images came back later only where they are data: maps made from spacecraft photographs for the Moon, the planets, Pluto and Charon (`public/textures/`, about 16 MB, most of it Earth's), each loaded when its body is picked.

## Security

- Secret scanning and push protection enabled on the GitHub repository
- `.gitignore` updated to exclude `dist/`, `node_modules/`, `.DS_Store`
- No secrets, API keys, or credentials in the codebase
- All dependencies are actively maintained (Three.js, Vite; GSAP is listed but unused)

## Metrics

| Metric | Before | After |
|--------|--------|-------|
| Config files | 5 | 1 |
| devDependencies | 15 | 1 |
| Dead code files | 3 | 0 |
| Lines of commented-out code | ~200 | 0 |
| Build toolchain | Webpack 4 + Babel + node-sass + PostCSS | Vite |
| Deployment | Manual build + commit dist/ | Auto CI/CD on push |
| Bundle size (JS, gzipped) | ~130KB (unoptimized) | 311 KB at first load (977 KB minified), Dec 2026, plus 11 KB for the first body close-up and 11 KB for the station's. Built module by module: three.js 127 KB, the star catalog 150 KB, the app's own code 33 KB at first load |
| Other assets loaded | 3 textures + 14 3D models (~14 MB) | Two web fonts up front. Then only on demand: a body's map when it is picked (18 files, about 16 MB in all, 13 MB of it Earth's under the space station), NASA's tiles of the ground under the station as it flies (about 2 MB when it opens; not on phones) and the narration as YOLO mode plays (43 clips, about 8 MB) |
| Responsive | No | Yes |
| Accessibility | None | Semantic HTML, aria-labels, contrast |
