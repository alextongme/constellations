# constellations

[![CI](https://github.com/alextongme/constellations/actions/workflows/ci.yml/badge.svg)](https://github.com/alextongme/constellations/actions/workflows/ci.yml)

An interactive 3D space visualization built with Three.js. Explore stars, planets, and asteroids in your browser.

**[Live Demo](https://alextongme.github.io/constellations/)**

![The constellations scene: textured planets, asteroids and a star field, with camera coordinates in the corner](./src/images/constellations.png)

## Features

- Full-viewport 3D scene with 1000+ stars, textured planets, and drifting asteroids
- Orbit controls — drag to rotate, scroll or pinch to zoom
- Fly through the scene with WASD or the arrow keys, or hold the on-screen ▲ ▼ buttons on a phone or tablet, with a speed slider in the corner
- Observatory-style HUD overlay with live camera coordinates
- Auto-deploys via GitHub Actions

## Tech Stack

- **Three.js** — 3D rendering, orbit controls, texture mapping
- **Vite** — build tooling, dev server, asset pipeline
- **GitHub Pages** — hosting via Actions CI/CD
- Vanilla JS, CSS custom properties, no framework

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Tests

```bash
npm test
```

15 tests on Node's built-in test runner, no extra dependencies. They cover the star-placement math, check that every 3D model and texture the scene uses exists and is loaded once, and check that `index.html` has every element the scripts look up. CI runs them and the build on each push.

## Architecture

See [REVAMP.md](./REVAMP.md) for detailed architecture decisions and technical tradeoffs from the project revamp.

## License

[MIT](./LICENSE)
