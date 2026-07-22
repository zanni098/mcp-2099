# MCP-2099 // SYS_ADMIN_VIEW

> **Engineering, Supercharged.** A hyper-real, retro-futuristic developer-platform interface for the year 2099 — cinematic, grid-based, and driven by custom WebGL shaders.

## About

MCP-2099 is a concept build of what a developer platform's control surface might look like in the year 2099: Awwwards-level, grid-based, holographic, and unapologetically maximalist in its use of custom GLSL. It's a real, running application — not a mockup — built from a single creative brief (see [`PROMPT.md`](PROMPT.md)) into six fully working screens:

- **Cinematic Loader** — a full-screen WebGL boot overlay: a pulsing holographic instrument ring with data-artifact tick marks over a "digital void" background of radial ripples and scanlines, while a kernel-init sequence decodes through scrambled text (`INITIALIZING_KERNEL` → `SYSTEM_READY`) before fading out.
- **Interface (hero)** — a procedural 3D data-globe with sine-wave "breathing" vertex displacement and scanline-interference glow, parallaxed against a starfield, under massive tracking-tight gradient typography.
- **Neural Net ("Sentient Core")** — the centerpiece: a spiky, writhing AI core displaced with 3D simplex noise and colored by a branching-vein fragment shader simulating neural firing, orbited by 400 physically-repelling particles that light up on hover.
- **Mission Control (Dashboard)** — a bento-grid instrument panel: a dot-matrix global node map, live SVG network/CPU/memory charts, and a security grid with live threat counters, staggered in with GSAP.
- **Logs** — an auto-scrolling live terminal streaming simulated `[INFO]` / `[WARN]` / `[SEC]` / `[SYS]` server events.
- **Protocol** — neon-accented documentation cards for the encryption layer, smart contract, and handshake sequence.

Every color lives once as a CSS variable and is mirrored as hex for WebGL, so the whole app — DOM and 3D scenes alike — repaints instantly when you flip the theme toggle.

## Stack

| Layer      | Tech                                                         |
| ---------- | ------------------------------------------------------------- |
| Framework  | React 19 + TypeScript                                        |
| Build      | Vite 6                                                       |
| Styling    | Tailwind CSS v3 (CSS-variable design tokens, theme-aware)    |
| 3D / WebGL | Three.js + React Three Fiber v9 + drei, custom GLSL shaders  |
| Motion     | GSAP 3 + `@gsap/react`                                        |
| Icons      | lucide-react                                                  |
| Routing    | react-router-dom v7                                          |

## Getting started

```bash
npm install
npm run dev      # http://localhost:5273
```

```bash
npm run build    # type-check (tsc -b) + production bundle
npm run preview  # serve the production build
```

## Routes

| Path         | Screen                                                          |
| ------------ | ----------------------------------------------------------------- |
| `/`          | **Interface** — hero with procedural 3D data-globe + starfield    |
| `/neural`    | **Neural Net** — the interactive "Sentient Core" visualizer       |
| `/protocol`  | **Protocol** — encryption-layer & smart-contract specs            |
| `/logs`      | **Logs** — live-streaming system terminal                         |
| `/dashboard` | **Mission Control** — bento-grid data interface (`INITIALIZE`)    |

## Architecture

```
src/
├── main.tsx                  # ThemeProvider + Router + App
├── App.tsx                   # loader gate, nav/footer chrome, routes
├── index.css                 # design tokens (CSS vars) + shared component/utility classes
├── theme/ThemeProvider.tsx   # dark/light context, persisted to localStorage
├── lib/
│   ├── tokens.ts             # hex palette for WebGL (mirrors the CSS vars)
│   ├── three-utils.ts        # GLSL chunks (3D simplex noise, fbm) + math helpers
│   └── useScramble.ts        # text-decode scramble hook
├── components/
│   ├── chrome/{Navbar,Footer}.tsx
│   └── loader/CinematicLoader.tsx
└── pages/{Interface,NeuralNet,Protocol,Logs,Dashboard}Page.tsx
```

### Design tokens

Colors live once as CSS variables in `index.css` (`--bg`, `--orange`, `--blue`, …) and are consumed by Tailwind (`bg-bg`, `text-orange`, …). Because WebGL can't read CSS variables, the same palette is mirrored as hex in `lib/tokens.ts` and read by 3D scenes via `useTokens()`, so the whole app — DOM and WebGL alike — repaints instantly on theme toggle.

### Shaders

All GLSL is inlined. Scenes share the 3D simplex-noise / fBm chunks from `lib/three-utils.ts` and follow one consistent raw-`<shaderMaterial>` pattern (memoized uniforms, `useFrame`-driven time + theme-color uniforms) for type-safety under React 19 + TS.

## The brief

This project was generated from a single natural-language creative/technical brief. The full, unedited prompt is kept in [`PROMPT.md`](PROMPT.md) for reference.

---

_Concept build. Palette: Cyber-Black `#050505` · Neon Orange `#ff4d00` · Neon Blue `#00f3ff`._
