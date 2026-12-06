# CORE LINE — Architecture

Version: 1.0 (implementation blueprint)

---

## 1. Goals and constraints

- One static-ish web app, deployed on Vercel, playable end-to-end in a browser.
- Core gameplay must work with **no external services**; the online leaderboard is optional and gracefully degrades.
- 5,000 active enemies + 100 towers + 1,000 active projectiles at ≥45 FPS for 95% of frames, <5% frames >33 ms, interactive, stable memory.
- No per-entity timers or animation loops.
- Consistent behavior across 60/120/144 Hz displays.
- Full mobile/touch support; desktop is the primary stress target.
- 2D minimal flat vector rendering; keep a seam for a future 3D renderer.

---

## 2. Stack

| Layer               | Choice                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------ |
| App shell / routing | Next.js App Router (React + TypeScript)                                                    |
| Game engine         | Framework-free TypeScript modules; no React in the hot path                                |
| Rendering           | PixiJS 8 (WebGL) sprite batching + pre-rendered map texture; Canvas 2D diagnostic baseline |
| State/UI            | React for screens, overlays, HUD snapshots, leaderboard; engine owns simulation            |
| Audio               | Procedural WebAudio                                                                        |
| Database            | Neon Postgres (serverless driver) behind a Next API route                                  |
| Tests               | Vitest (engine), TypeScript typecheck, headless balance script                             |
| Deployment          | Vercel (Next.js + API route + env var)                                                     |

### Why Next.js

The user wants an online global leaderboard and suggested Next.js + a database. Next gives us a single deployable app: React shell, API route, and serverless-friendly DB access. The game itself is client-side and framework-independent; SSR is used only for the shell/metadata (the simulation cannot be server-rendered meaningfully). The canvas engine never imports React/Next, so the framework cannot interfere with the frame loop.

### Why PixiJS/WebGL (not Canvas 2D)

The P0 spike measured the naive Canvas 2D path at the required 5,000/100/1,000 scenario and it missed the 45 FPS floor on the validation machine (per-sprite draw calls/compositing dominated). A PixiJS/WebGL sprite pool reached the 144 Hz display cap on the same machine, so WebGL is the shipping renderer. Canvas 2D is retained as the Stress Lab's naive baseline for an honest before/after. PixiJS is MIT-licensed, batches sprites, and leaves the simulation framework-free. The renderer stays isolated behind a small interface; a future Three.js/instanced 3D renderer would not rewrite the simulation.

---

## 3. High-level diagram

```text
┌───────────────────────────── Browser ─────────────────────────────┐
│ Next.js App Router shell (React)                                  │
│  ├─ Screens/overlays/HUD (React, snapshot @ ~10 Hz)               │
│  ├─ Leaderboard client ── fetch ──► /api/leaderboard               │
│  │                                   │ (server)                   │
│  │                                   └─► Neon Postgres (optional) │
│  └─ GameShell (client component)                                  │
│       └─ CoreLineEngine (vanilla TS)                              │
│            ├─ fixed-step simulation (60 Hz)                        │
│            ├─ PixiJS/WebGL renderer (rAF, display rate)            │
│            ├─ input abstraction (mouse/keyboard/touch)            │
│            ├─ procedural WebAudio                                  │
│            └─ performance metrics / Stress Lab                     │
└───────────────────────────────────────────────────────────────────┘
```

The network boundary is limited to score reads/writes. No simulation data ever depends on it.

---

## 4. Repository layout (planned)

```text
app/
  layout.tsx                  # metadata, shell, global CSS
  page.tsx                    # game page (renders client GameShell)
  api/leaderboard/route.ts    # GET/POST leaderboard
  globals.css
src/
  game/
    state.ts                  # GameState, lifecycle, snapshots
    loop.ts                   # fixed-step driver, pause/speed
    path.ts                   # polyline, arc-length LUT, lane offset
    enemies.ts                # SoA storage, spawn/death, statuses
    towers.ts                 # placement, upgrades, targeting, firing
    projectiles.ts            # pools, movement, impacts
    combat.ts                 # damage, armor, slow, heal, split
    economy.ts                # coins, rewards, sell/upgrade costs
    waves.ts                  # deterministic endless generator, boss/milestones
    spatialHash.ts            # reusable uniform grid
    pool.ts                   # free lists/generation helpers
    rng.ts                    # seeded RNG (deterministic waves, cosmetic RNG)
    format.ts                 # compact number formatting
  data/
    towerDefs.ts
    enemyDefs.ts
    waveDefs.ts
    balance.ts                # tuning constants in one place
  render/
    GameRenderer.ts           # PixiJS frame rendering, sprite pools, camera, overlays
    sprites.ts                # procedural sprite textures (optional vendored art later)
    background.ts             # map texture pre-render
    camera.ts                 # fit/zoom/pan, world↔screen
    particles.ts              # pooled effects
  ui/
    GameShell.tsx             # client mount point
    screens/                  # Title, Pause, Milestone, Victory, GameOver, HowToPlay
    hud/                      # HUD, build bar, tower panel, wave preview
    leaderboard/              # board UI, name entry
    settings/                 # mute, quality, metrics
  input/
    pointer.ts                # unified mouse/touch, gestures, drag threshold
    keyboard.ts
  audio/
    audio.ts                  # WebAudio unlock, SFX synthesis, mute
  perf/
    metrics.ts                # frame/sim/render/heap statistics
    stressLab.ts              # exact 5k/100/1k scenario, ramps, toggles
    naive.ts                  # diagnostic baseline rendering/targeting paths
  leaderboard/
    client.ts                 # API calls, timeout, local fallback
    local.ts                  # localStorage top 10
  persistence.ts              # namespaced localStorage helpers
tests/
  path.test.ts
  spatialHash.test.ts
  combat.test.ts
  economy.test.ts
  waves.test.ts
  loop.test.ts
  format.test.ts
  leaderboardValidation.test.ts
scripts/
  balance.ts                  # headless simulation with scripted strategies
  benchmark.mjs               # optional automated Stress Lab run
db/
  schema.sql
public/
  favicon.ico / icon.svg
.env.example
next.config.ts
tsconfig.json
package.json
vitest.config.ts
```

The engine modules under `src/game` must not import React, Next, DOM, or Canvas. They operate on plain data and are unit-testable in Node.

---

## 5. Client/server split and SSR

- `app/layout.tsx`: server component; metadata, root CSS.
- `app/page.tsx`: renders a small server shell and the client `GameShell`.
- `GameShell` (`'use client'`): mounts the canvas, React UI, and engine in `useEffect`; cleans up on unmount.
- The engine never runs during SSR. No `window`/`document` access at module top level in engine code.
- Leaderboard API (`app/api/leaderboard/route.ts`) runs on the server only. `DATABASE_URL` is server-only, never exposed to the client.
- The leaderboard client uses `fetch('/api/leaderboard', { signal: AbortSignal.timeout(...) })`; failures fall back to local storage.
- React state updates for HUD are throttled snapshots (target ~10 Hz). Engine → UI via subscription; UI → engine via command methods. No React render per simulation tick.

---

## 6. Simulation loop

### Fixed step + uncapped rendering

```ts
const STEP = 1 / 60; // seconds
const MAX_STEPS = 8; // catch-up cap
let accumulator = 0;
let last = performance.now();
let paused = false;
let speed = 1; // 1 | 2 | 3

function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;

  if (!paused) {
    accumulator += dt * speed;
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS) {
      simulate(STEP);
      accumulator -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) accumulator = 0; // drop the backlog; never spiral
  }

  const alpha = accumulator / STEP;
  render(alpha); // interpolation between previous and current positions
  requestAnimationFrame(frame);
}
```

- Rendering is scheduled by `requestAnimationFrame` and is **not capped** by the game; it follows the display refresh.
- Simulation is fixed at 60 Hz for determinism, balance consistency, and refresh-rate independence. 144 Hz displays render interpolated frames without changing game speed.
- Speed 2x/3x runs 2/3 simulation steps per elapsed second (via the accumulator), capped to avoid runaway catch-up.
- `visibilitychange` auto-pauses when the Settings toggle is on (default); the
  accumulator resets on resume to avoid a catch-up burst.
- All timers/cooldowns are stored as remaining seconds or absolute simulation time; no `setTimeout`/`setInterval` per entity.
- Wave spawn queues are advanced in simulation time (`tick` seconds), not wall-clock.

### Determinism

- Wave generation uses a fixed seed + wave number. Enemy spawn timing, composition, and stats are deterministic.
- Cosmetic randomness (particle spread, lane jitter visuals) uses a separate RNG and must not affect damage, targeting, or rewards.
- Fixed-step integration keeps movement/combat outcomes stable across refresh rates and devices (floating point differences aside).

---

## 7. Entity storage

### Why SoA + slots

At 5,000 enemies and 1,000 projectiles, per-entity class instances and per-tick allocations cause GC pressure. Structure-of-arrays typed arrays give predictable layout, fast iteration, and no allocation churn. Free lists allow slot reuse; generation counters invalidate stale references (projectile targets, spatial-hash entries, UI selection).

### Enemies (capacity ~6,000)

Parallel arrays, e.g.:

```text
active: Uint8Array
generation: Uint16Array/Uint32Array
type: Uint8Array
x, y, prevX, prevY: Float32Array
hp, maxHp: Float32Array
speed, pathDist, laneOffset: Float32Array
armor: Float32Array
slowFactor: Float32Array
slowUntilTick: Float64Array
slotId: Uint32Array (stable id for target refs)
...
```

- Spawning takes a free slot, increments generation, initializes fields.
- Death marks inactive, awards rewards, pushes to free list after the tick (or immediately if safe).
- Iteration skips inactive slots. No object allocation per spawn.
- Target references are `{slot, generation}` values stored in projectile arrays; validate before applying damage.

### Projectiles (capacity ~2,500)

Parallel arrays for type, position, previous position, target slot/generation, speed, damage, splash, state, lifetime, etc. Free list + generation. Projectile counts in normal play are low; the Stress Lab fills 1,000 and maintains them.

### Towers (max ~100)

Towers are few; a small array of plain objects is acceptable and simpler to inspect. Each tower stores pad index, type, level, cooldown, range, target mode, current target ref (laser), accumulated ramp, invested coins, and visual tier. Do not allocate per-frame.

### Particles / floating text

Render-only pools with hard caps. They never affect simulation. At high counts/LOD they are skipped or reduced. Particle state uses simple arrays; no per-particle closures.

---

## 8. Path

- Path is a polyline of waypoints from spawn to Core.
- Precompute cumulative segment lengths and a distance→position LUT sampled every ~2–4 px, including direction and normal.
- Enemy movement: `pathDist += speed * slowMultiplier * dt`; position lookup via LUT index; lane offset applied along the path normal for visual separation.
- `pathDist >= totalLength` → leak: apply Core damage, remove enemy.
- No per-enemy pathfinding or waypoint array copies.
- Path length and sampling constants live in `path.ts`; the map data is static.

---

## 9. Spatial hash

- Uniform grid over the map (e.g., 64 px cells; ~32×20 cells).
- Rebuilt every simulation tick using a counting/head-next insertion scheme into reusable typed arrays (no `Map`/array-object churn).
- Stores active enemy slot indices per cell.
- Queries:
  - Tower range → candidate cells → distance check.
  - Cannon/Nuke splash → cells in radius → damage.
  - Snow slow AoE.
  - Healer ally search.
  - Splitter spawn placement (optional).
- Towers only query when ready to fire (and lasers validate their current target), not every tower every tick.
- A diagnostic “linear targeting” toggle bypasses the hash for baseline measurement (Stress Lab only).

---

## 10. Combat model

- Discrete hit damage: `max(1, rawDamage - armor × (1 - pierce))`; exact formula centralized in `combat.ts`. Continuous laser damage uses effective DPS minus `armor × (1 - pierce)` and keeps fractional tick damage (no per-frame floor).
  - Armor is flat reduction with a 1-damage floor.
  - Laser applies armor pierce (40–60%).
  - Nuke ignores falloff inside radius; Cannon uses center→edge falloff.
- Slow: strongest factor wins; duration refreshes; bosses apply 50% resistance to the slow amount.
- Healer: periodic query (~2 Hz) heals the lowest-HP allies in range; no per-enemy timers.
- Splitter: on death spawns 2 minis at the death position with fractions of HP/speed; respects concurrency; minis cannot split again.
- Rewards: centralized in `economy.ts`; kill coins/score scale with wave; wave/milestone bonuses; sell refunds.
- Leak: applies Core damage and removes the enemy; triggers warning/audio.
- Death and leak events feed render effects via a small event buffer (avoid per-event closures).

---

## 11. Waves and scoring

- `getWave(waveNumber)` is a pure deterministic function: composition groups, counts, spacing, HP/count/armor/speed modifiers, boss flag.
- Spawn queue entries hold `time`, `type`, `pathOffset/lane`, and optional modifiers; advanced against simulation time.
- Active-enemy concurrency cap 800 in normal play; the queue waits. Stress Lab uses a separate direct-spawn path for exactly 5,000.
- Boss every 10; milestone flag every 10; wave 50 victory flag.
- Wave clear → rewards → milestone overlay if applicable → prep state.
- Score: kill score + wave clear + milestone + victory bonus. Best score/wave persisted locally; run summary submitted to the leaderboard on end.
- Number formatting (K/M/B/T) in UI only; simulation uses numbers.

---

## 12. Rendering pipeline

### Canvas setup

- One `<canvas>` sized to the container; backing store scaled by a capped DPR (desktop max 2, mobile quality preset lower).
- Resize handled via `ResizeObserver`; recompute camera fit and canvas size; no per-frame layout reads.
- Context: `2d`, `alpha: false` (opaque playfield), `desynchronized: true` where supported.

### Camera

- Logical map 1700×900, generated per run from a seed
  (`mapGenerator.ts`); classic map available for deterministic tests.
- Default: fit map inside viewport with background fill.
- Zoom range 0.9–3 (relative to fit); pan clamped.
- `worldToScreen` / `screenToWorld`; input uses the same transform.
- Visible world rectangle computed each frame for culling.

### Static background

- Map, grid, path, pads, Core drawn once to a canvas, uploaded as a Pixi texture, and added to the world container.
- Per frame: one textured sprite under the camera transform.
- No per-frame path/grid line drawing.

### Sprites and Graphics

- Textures are built once at startup per type/tier:
  - Procedural baseline: enemy shapes (circle, triangle, square, diamond, plus, hexagon) with accent colors; tower bases/turrets with level pips.
  - Optional open-source polish pass: vendored CC0 PNGs normalized (scale, padding, anchor) into the same texture path. Source/license records go in `public/assets/LICENSES.md`; no runtime CDN.
- Pooled Pixi sprites are repositioned each frame; Pixi batches visible sprites. No per-entity Canvas path/gradient/shadow.
- Health bars, range circles, laser beams, and nuke telegraphs are Pixi Graphics in world space; health bars/effects are LOD-gated.
- The Canvas 2D Stress Lab baseline is separate diagnostic code and never used by the shipped game.

### Frame draw order

1. Background blit (camera transform).
2. Build pads/range previews/selection.
3. Towers.
4. Enemies (culling, LOD health bars).
5. Projectiles/beams/telegraphs.
6. Particles and floating text (capped).
7. Canvas-space overlays (if any).
8. DOM HUD (separate, throttled).

### Culling and LOD

- Cull entities outside visible world rect + margin.
- Health bars: only damaged enemies; hide/reduce when enemy count is high or when zoomed far out.
- Damage text/particles: count thresholds/quality setting.
- At low zoom, skip small decorative sprites if needed.
- The Stress Lab includes culling on/off and effects on/off toggles for measurement.

### Render interpolation

- Simulation updates previous/current transforms for enemies/projectiles.
- Renderer uses `x = prevX + (x - prevX) * alpha` so motion is smooth at 144 Hz while simulation remains 60 Hz.
- Laser/beam endpoints interpolate from the current target position; acceptable without previous state.

### HUD / React

- React renders screens, overlays, build bar, selected tower panel, leaderboard.
- Engine exposes a snapshot `{core, coins, wave, score, phase, enemiesRemaining, boss, selectedTower, ...}`.
- HUD subscribes and updates at ~10 Hz (or on discrete events). No React update per rAF.
- Buttons dispatch engine commands (`placeTower`, `upgrade`, `sell`, `startWave`, `setSpeed`, `togglePause`, `setTargeting`).
- Layout is CSS; responsive breakpoints and safe-area insets; DOM is not queried per frame.

---

## 13. Input

- Unified Pointer Events for mouse/touch/pen.
- `touch-action: none` on the canvas to prevent browser gestures while playing; page scroll handled by the app layout.
- Gestures:
  - Tap: place/select/deselect (with drag threshold to distinguish pan).
  - One-finger drag on empty map: pan when zoomed.
  - Two-finger pinch: zoom about the midpoint.
  - Wheel: zoom.
  - Buttons for camera reset/zoom (accessibility).
- Pad picking: screen→world transform, then nearest pad within radius; ghost/range preview.
- Keyboard: 1–5, Space, N, F, U, X, T, M, Esc; ignored while typing in name inputs.
- React UI buttons call the same command layer as keyboard/pointer input.
- Mobile build bar: tap card then pad; selected-tower bottom sheet; no hover required.

---

## 14. Audio

- `AudioContext` created/unlocked on first pointer/keyboard gesture.
- Procedural synthesis (oscillators/noise envelopes) for shots, impacts, booms, leaks, UI, milestones, plus a low-volume ambient BGM loop.
- Optional polish pass: CC0 `.ogg`/`.wav` SFX downloaded and vendored under `public/assets/audio/`, decoded once into `AudioBuffer`s; licenses in `public/assets/LICENSES.md`.
- Rate-limited/throttled per sound class (e.g., repeater ticks) to avoid audio spam at 100 towers.
- Master mute persisted; volume fixed (no mixer UI).
- No runtime external audio requests; missing/failed assets fall back to procedural SFX or silence.
- Audio failure is non-fatal.

---

## 15. Leaderboard

### Server

- `GET /api/leaderboard?limit=10` → `{ entries: [{name, score, wave, kills, createdAt}] }`
- `POST /api/leaderboard` body `{name, score, wave, kills}` → insert, return rank/entry.
- Neon Postgres via `@neondatabase/serverless`; `DATABASE_URL` env only.
- Parameterized SQL; server-side validation (name 3–16 allowed chars, integer ranges, plausible score/wave bounds); basic best-effort rate limiting.
- If `DATABASE_URL` is missing/unavailable → 503; client falls back.

### Client

- Fetch top scores on leaderboard/end screens with a short timeout; show loading/error/offline states.
- On run end, submit if online; always store in local top 10; if the API fails, keep local and show “saved locally”.
- Local top 10 and best score/wave in `localStorage`.
- Player name stored locally; editable at submission.
- The game loop never awaits the network.

### Security caveats

- Scores are client-authoritative; a forged request can submit an impossible score. Validation bounds/rate limits reduce abuse but do not prove legitimacy. Documented as demo-grade; future work could add signed runs/server verification.

---

## 16. Persistence

Namespaced keys, e.g.:

```text
coreline.settings.v1      -> {muted, quality, showMetrics}
coreline.profile.v1       -> {name}
coreline.best.v1          -> {score, wave, kills, date}
coreline.localTop.v1      -> [{name, score, wave, kills, date}]
```

- No mid-run state persistence.
- Corrupt/invalid JSON is ignored and replaced with defaults.
- Reset settings/leaderboard option (optional).

---

## 17. Performance instrumentation & Stress Lab

### Metrics

- rAF frame-time ring buffer; compute FPS average, 1% low, p50/p95/p99 frame time, % frames > 33 ms.
- `performance.now()` timing around simulation and rendering (EMA/rolling).
- Entity counts, active projectiles, waves; simulation step count.
- JS heap via `performance.memory` (Chromium only; label as such).
- Snapshot export as JSON; `?stress=...` URL params for automation.

### Stress scenario

- Exactly 5,000 active enemies, 100 towers, 1,000 active projectiles.
- Counts maintained for a timed duration (top-up/respawn; immortal or high-HP enemies as needed) so the measurement stays at the specified load.
- Ramp controls (e.g., 0/500/1k/2k/3k/5k enemies; towers; projectiles) to find the baseline break point on camera.
- Optimization toggles:
  - Naive Canvas 2D per-entity vector rendering vs the optimized PixiJS/WebGL sprite renderer.
  - Culling on/off (use zoom to make it meaningful; report visible counts).
  - Targeting is a spatial hash in the shipped game; a linear-scan toggle is not exposed in the current lab.
  - Health-bar LOD is automatic; an explicit effects toggle is not exposed yet.
- The lab is diagnostic-only; default gameplay always uses the optimized path. The baseline paths still obey “no per-entity timers”.
- Optional query params: `?stress=1&enemies=5000&towers=100&projectiles=1000&duration=60&mode=naive|optimized&autostart=1`.

---

## 18. Testing and debuggability

- Engine is pure TS and Node-testable. Vitest covers path LUT, spatial hash correctness, armor/slow/split/heal math, economy, wave determinism, state transitions, number formatting; optional API validation tests.
- `npm run balance`: headless runs with scripted build strategies; validates wave 50 reachability and late-run termination; prints curves for tuning.
- Debug flags (dev-only/hidden): add coins, skip wave, spawn specific enemy, toggle invincibility, force milestone, show hitboxes/paths.
- Optional Playwright smoke test for page load, start, place tower, start wave, pause, restart; mobile viewport/gesture sanity.
- Chrome DevTools performance profiles and the in-game Stress Lab are the source of recorded numbers in NUMBERS.md.

---

## 19. 3D seam (future)

- Simulation is 2D (x, y, path distance); a 3D renderer only needs the same snapshot/entity positions.
- Renderer interface: `initialize(canvas)`, `resize`, `render(state, alpha, camera)`, `dispose`.
- A future Three.js renderer can use an orthographic/isometric camera with instanced meshes; no game-logic rewrite. Not in this scope.

---

## 20. Deployment and operations

- Vercel: Next.js preset; `DATABASE_URL` environment variable; DB schema applied once.
- No runtime external dependencies for gameplay; the leaderboard API is optional.
- Static assets are local; fonts use system stacks; baseline audio/art is procedural.
  Optional CC0 open-source art/audio is vendored locally with `public/assets/LICENSES.md`;
  no external runtime asset requests.
- The build must succeed without `DATABASE_URL` (leaderboard shows offline/local; game works).
- Environment example documented in `.env.example` and BACKEND.md.
