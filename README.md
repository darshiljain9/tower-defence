# CORE LINE — Endless 2D Tower Defense

A polished, playable, browser-based tower defense game where the run never hard-caps: every 10th wave is a milestone, wave 50 is the Victory Milestone, and the game keeps going into an endless score chase. Build five distinct towers, upgrade them through five levels, adapt targeting, and defend the Core against a soft-scaling enemy escalation.

**Live demo:** not deployed yet. The production build is verified locally; add the deployed URL here after Vercel deployment. (Deployment is intentionally deferred per the current decision.)

---

## Quick start

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Next.js. The game is fully playable without a database or network connection. The online leaderboard is optional and falls back to a local top 10 if the API/database is unavailable.

Production build:

```bash
npm run build
npm run start
```

Tests and checks:

```bash
npm run typecheck
npm run test
npm run build
npm run balance   # headless balance simulation
# with a production server running on :3100:
BASE_URL=http://localhost:3100 npm run e2e
```

Stress Lab (deferred final measurements): `/stress` with `?enemies=5000&towers=100&projectiles=1000&renderer=webgl`. Use `renderer=canvas2d` for the naive baseline. Final load evidence is collected last and recorded in `NUMBERS.md`.

Neon Postgres leaderboard setup: see [BACKEND.md](./docs/BACKEND.md). Set `DATABASE_URL` in `.env.local` for local online scores, and in Vercel for the deployed leaderboard.

---

## The game

### Core loop

1. Build and upgrade towers on fixed pads around the path.
2. Start the next wave manually; unlimited build time is allowed between waves.
3. Towers auto-target and attack. Enemies follow one ground path toward the Core.
4. Kills award coins and score. Leaks damage Core integrity.
5. Clear wave 10, 20, 30, ... for milestone bonuses.
6. Clear wave 50 for the Victory Milestone, then continue endlessly or end the run and submit your score.
7. Game over when Core integrity reaches 0. Highest scores go to the global leaderboard (local fallback offline).

### Rules summary

- **Core integrity:** 20. Normal leaks deal 1, tanks 2, bosses 5. Milestones restore 1 integrity (up to max) and grant bonus coins/score.
- **Waves:** endless. Boss every 10th wave. Initial **Start game** gate, then automatic 2 s wave notices (toggle), speed 1x/2x/4x/8x, pause, restart.
- **Economy:** start with 300 coins. Kill rewards, wave-clear bonuses, and milestone bonuses fund towers and upgrades. Selling refunds 70% of total invested.
- **Towers:** Repeater (fast single-target), Cannon (splash), Snow Gun (slow support), Laser (ramping beam, armor pierce), Nuke (huge AoE, very long reload). Five upgrade levels each.
- **Targeting:** First, Strongest, or Weakest, selectable per tower.
- **Enemies:** Drone, Runner, Tank, Splitter, Healer, Boss. Ground only. Armor, splitting, healing, and slow resistance create counterplay.
- **Score:** kill score + wave-clear score + milestone score. Best score and best wave are stored locally; global top 10 is stored in Postgres when configured.
- **Victory state:** the brief-required victory state exists as the wave-50 Victory Milestone. It does not end the run; the player may continue into endless mode. Every 10th wave also produces a milestone state.

Detailed rules, numbers, curves, and balance targets live in [GAME_DESIGN.md](./docs/GAME_DESIGN.md).

---

## Controls

### Desktop

| Action                      | Input                                                                          |
| --------------------------- | ------------------------------------------------------------------------------ |
| Select tower type           | Click build-bar card or `1`–`5`                                                |
| Place tower                 | Click a highlighted build pad                                                  |
| Select a placed tower       | Click it                                                                       |
| Upgrade / sell              | Selected-tower panel, or `U` / `X`                                             |
| Cycle targeting             | Button in selected-tower panel, or `T`                                         |
| Start game                  | Start game button (nothing starts just by loading)                             |
| Start next wave             | Automatic after a 2 s notice (Settings toggle); manual button when auto is off |
| Pause / resume              | `Space` or pause button                                                        |
| Game speed                  | Speed button click or `F` cycles 1x → 2x → 4x → 8x                             |
| Mute                        | `M`                                                                            |
| Auto-pause on focus loss    | Settings button (default On)                                                   |
| Attack filler prop          | Click a tree/rock/crate/barrel once; nearby towers focus it until destroyed    |
| Cancel placement / deselect | Right click or `Esc`                                                           |
| Camera zoom                 | Mouse wheel, zoom buttons, or pinch                                            |
| Camera pan                  | Drag empty map space (when zoomed); pan is clamped                             |
| Reset camera                | Home button / camera reset control                                             |

### Mobile / touch

- Tap a tower card, then tap a pad to build.
- Tap a placed tower to open the bottom-sheet tower panel (upgrade, sell, targeting).
- Pinch to zoom; one-finger drag on empty map space to pan; tap empty space to deselect.
- Large touch targets (44px+), safe-area padding, responsive HUD and build bar.
- Landscape is required for the main play layout. A rotate gate appears in portrait;
  the game attempts the browser orientation lock when supported, with a portrait fallback.

---

## Tech stack

- **App shell / API:** Next.js App Router (React + TypeScript), deployed on Vercel.
- **Game engine / rendering:** a framework-free TypeScript simulation plus a PixiJS (WebGL) renderer. The 60 Hz simulation and render loop live outside React; React only renders menus, overlays, HUD snapshots, and leaderboard UI. A Canvas 2D path is retained only as the naive Stress Lab baseline.
- **Database:** Neon Postgres via `@neondatabase/serverless` for the online top-10 leaderboard. Optional; gameplay never depends on it.
- **Audio:** procedural WebAudio SFX for combat/UI events plus a procedural ambient BGM loop;
  master mute and persisted settings. No runtime audio CDN. An optional CC0 SFX pass can be
  added later without changing gameplay.
- **Assets:** CC0 Kenney Tower Defense (Top-Down) tiles are vendored under
  `public/assets/kenney-td/` for enemies, tower weapons, bullets, and hit/explosion effects;
  procedural textures remain the fallback. License record: `public/assets/LICENSES.md`.
  No runtime CDN or required asset network calls.
- **Tests:** Vitest for pure engine logic; TypeScript typecheck; production build; headless balance script.

The game itself is client-side. Server-side rendering is used for the app shell/metadata and the API route; the simulation is deliberately not SSR.

---

## Architecture

See [ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the full design. In short:

- Fixed 60 Hz simulation with an accumulator and render interpolation. Rendering runs at the display's native `requestAnimationFrame` rate; there is **no FPS cap**.
- Data-oriented entity storage: struct-of-arrays typed arrays, free lists and generation counters for enemies/projectiles.
- Spatial hash grid for tower targeting, splash, chain, healing, and nuke queries.
- Precomputed path distance→position LUT; enemies move by path distance.
- Object pools for projectiles/effects; no per-tick allocations in hot paths.
- PixiJS sprite pools and a pre-rendered map texture; Pixi batches visible sprites; camera viewport culling; health-bar/effects LOD.
- Single simulation/render loop; no per-entity timers or animation loops.
- Next API route validates and stores scores in Postgres; client falls back to localStorage on failure.

---

## Rendering approach

Minimal flat 2D, top-down, rendered with PixiJS/WebGL:

- Light playfield, ink path, saturated flat accents, system fonts, no gradients/glow/shadows. This is both the chosen art direction and a performance choice.
- The map (path, pads, grid, Core) is drawn once to a canvas texture; the camera transforms a Pixi world container over it.
- Enemies and towers are pooled Pixi sprites (procedural textures today; vendored open-source sprites can feed the same path); Pixi batches them into few draw calls. Health bars, range previews, laser beams, and nuke telegraphs are Pixi Graphics in world space.
- Camera supports fit-to-map, wheel/pinch zoom, and clamped pan. Entities outside the visible viewport plus a margin are culled.
- Health bars/effects use LOD; normal gameplay caps active enemies at 800. The separate Stress Lab can run 5,000 without touching the React UI.
- HUD is DOM/CSS; in-game values are pushed in throttled snapshots (~10 Hz), not React state updates at 60 Hz.
- The Canvas 2D stress path is a diagnostic baseline only; it is not the shipped renderer.

---

## Performance

Acceptance scenario (desktop validation; mobile normal-play quality is separate):

- 5,000 active enemies
- 100 towers
- 1,000 active projectiles
- Maintain at least 45 FPS for 95% of frames
- Fewer than 5% of frames may exceed 33 ms
- Remain interactive
- Stable memory across a complete 50-wave run (and long endless runs)
- Rendering cost must not scale unnecessarily for entities outside the visible area
- Behavior consistent across refresh rates

Targets and techniques:

- **No artificial FPS cap.** Render at display refresh; fixed 60 Hz sim with interpolation keeps game speed identical on 30/60/144 Hz displays.
- **No per-entity loops.** One rAF driver, fixed simulation steps, capped catch-up.
- **WebGL batching:** PixiJS pools and batches visible sprites; the map is one pre-rendered texture. No per-entity vector tessellation/shadow blur in the shipped path.
- **Culling:** viewport + margin, especially meaningful when zoomed in.
- **Spatial hash:** avoids per-tower O(enemies) scans.
- **Pools/typed arrays:** no GC churn in the hot loop; fixed capacities.
- **DOM throttle:** HUD snapshots at ~10 Hz; no layout thrash per frame.
- **LOD:** health bars, particles, damage text, and effects reduce or disappear at high counts.
- **DPR cap and mobile quality preset.**

The **Stress Lab** reproduces the exact 5k/100/1k scenario, maintains the counts, shows live FPS/p50/p95/p99/1%-low/%frames>33ms/sim-ms/render-ms/JS heap, toggles the Canvas 2D baseline vs the PixiJS/WebGL renderer, and toggles culling. It also copies a JSON report for [NUMBERS.md](./NUMBERS.md). URL parameters allow deterministic automation. Measured 60 s WebGL run: **143.85 FPS average, p95 7.1 ms, 0% >33 ms** on the validation machine (see `NUMBERS.md` for the baseline and remaining gaps).

Measurement method, baseline-vs-optimized controls, and reproduction steps: [PERFORMANCE.md](./docs/PERFORMANCE.md). Measured results: [NUMBERS.md](./NUMBERS.md).

---

## Online leaderboard (optional, graceful fallback)

- Global top 10 stored in Postgres, accessed through `/api/leaderboard` (GET top scores, POST a completed run).
- Player enters a 3–16 character name when submitting at game over, on End Run, or at the Victory Milestone.
- Server validates types/ranges and parameterizes SQL. Scores are client-authoritative, so this is a demo-grade leaderboard, not a competitive anti-cheat system (documented in `docs/BACKEND.md`).
- If the database/API is unavailable, the game keeps running and the leaderboard UI uses a local top 10 from `localStorage`. No gameplay state depends on the network.
- This satisfies the brief's "playable from start to finish without external services": the game loop and all mechanics work offline; only the optional global score persistence uses the DB.

Setup, schema, API contract, and security notes: [BACKEND.md](./docs/BACKEND.md).

## Asset credits

Enemy, tower-weapon, bullet, and hit-effect art uses the CC0 **Kenney Tower Defense (Top-Down)** pack from [kenney.nl](https://kenney.nl/assets/tower-defense-top-down). Selected files are vendored locally under `public/assets/kenney-td/`; see [LICENSES.md](./public/assets/LICENSES.md). All other visuals and the procedural BGM/SFX are generated in-code.

---

## Deployment

The repo includes `vercel.json` (Next.js framework/build/install commands) and
`.nvmrc` (Node 22). The intended deployment is Vercel:

1. Push the project to `https://github.com/darshiljain9/tower-defence` (or use the Vercel CLI).
2. Import the repo in Vercel. Framework preset: Next.js; config comes from `vercel.json`.
3. Add `DATABASE_URL` (Neon connection string) in Project Settings → Environment Variables.
4. Deploy. Run the SQL in [BACKEND.md](./docs/BACKEND.md) once against the database.
5. Open the deployed URL, play, finish/end a run, submit a score, verify the global leaderboard.

Without `DATABASE_URL`, the deployment still works; the leaderboard falls back to local storage. The game is client-side and can be played immediately after the page loads.

---

## Design decisions (all major choices)

| Decision          | Choice                                                                                                                     | Why                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game mode         | Endless, wave-based survival with milestones every 10 waves; wave 50 is the Victory Milestone                              | User wants an infinite score chase; the brief requires victory and game-over states. A wave-50 victory milestone satisfies both without hard-capping the run. |
| Session flow      | Auto-start waves after a 2 s incoming notice; Settings can switch to manual Start wave                                     | Keeps pacing snappy while still allowing a planning break for players who prefer manual control.                                                              |
| Victory/game over | Wave-50 Victory Milestone overlay + continue endless or End run & submit; Core 0 = defeat; score submitted at run end      | Endless longevity plus the brief's required states; victory scores can be submitted too.                                                                      |
| Player health     | Core integrity 20; leak damage by type; milestone restores 1 (max 20)                                                      | Readable stakes; milestones reward survival without trivializing leaks.                                                                                       |
| Economy           | Start 300 coins; kill rewards, wave bonuses, milestone bonuses; sell refunds 70%; five limited upgrade levels              | Coins from kills create the requested economy; limited levels keep balance tractable with soft enemy scaling.                                                 |
| Scaling           | Wave-based soft scaling: low-base exponential HP, controlled count/armor/speed growth, boss every 10                       | Endless without abrupt walls; limited tower levels remain viable but the run eventually ends.                                                                 |
| Towers            | Repeater, Cannon, Snow Gun, Laser, Nuke                                                                                    | Five mechanically distinct roles: single-target DPS, splash, slow support, ramping armor-piercing beam, rare mega-AoE. Exceeds the 3-tower requirement.       |
| Upgrades          | 5 levels per tower; per-level damage/rate/range/special growth; visuals change by tier                                     | "Reasonable upgrades" with a readable ceiling; supports 50+ waves without infinite numbers.                                                                   |
| Targeting         | First / Strongest / Weakest per tower                                                                                      | Adds player agency and counterplay (e.g., healers/tanks) without new mechanics.                                                                               |
| Enemies           | Drone, Runner, Tank, Splitter, Healer, Boss; ground only                                                                   | Six distinct behaviors; no air path to keep the path/coverage model clear (explicit user decision).                                                           |
| Map               | Procedurally generated each run: seeded winding path + ~30 vacant pads near it; `?seed=classic` for deterministic tests    | User wants a fresh path/pad layout every run; path-adjacent pads make coverage choices readable and keep replay value high.                                   |
| Art               | Minimal flat 2D, light playfield; vendored CC0 Kenney TD tiles for enemies/weapons/bullets/hits + procedural fallback      | User asked for open-source enemies/weapons and visible shots/hit animation; local CC0 assets keep offline play intact. No runtime CDN.                        |
| Stack             | Next.js App Router shell + React UI + framework-free TypeScript simulation + PixiJS/WebGL renderer                         | User wants an online DB leaderboard/Next; the simulation stays framework-free. React never runs the game loop.                                                |
| Rendering         | PixiJS/WebGL sprite batching + pre-rendered map texture, culling, LOD                                                      | P0 spike showed Canvas 2D per-sprite drawing missing the 5k floor; WebGL batching hit the display cap. The Canvas 2D path remains a diagnostic baseline.      |
| Simulation        | Fixed 60 Hz + interpolation; render uncapped at display refresh                                                            | Determinism/refresh-rate consistency; no artificial FPS cap.                                                                                                  |
| Entity data       | SoA typed arrays, free lists/generations, pools                                                                            | Predictable performance and stable memory at 5k entities.                                                                                                     |
| Targeting queries | Uniform spatial hash rebuilt each tick                                                                                     | Avoids O(towers × enemies) scans; simple and fast at these counts.                                                                                            |
| Path              | Single polyline with precomputed distance→position LUT                                                                     | Fast, deterministic movement; supports thousands of enemies.                                                                                                  |
| Stress tooling    | In-game Stress Lab with exact counts, ramp controls, Canvas 2D baseline vs PixiJS/WebGL optimized toggles, metrics, export | Directly supports the mandatory video: find the baseline break point, show the renderer/optimization delta, record final limits.                              |
| Leaderboard       | Online global top 10 via Next API + Neon; local top 10 fallback                                                            | User wants highest score among players; fallback keeps the game fully playable offline.                                                                       |
| Audio             | Procedural WebAudio SFX per event + procedural ambient BGM; master mute, persisted preference                              | User requested sound per event and BGM. Procedural synthesis keeps the game offline and avoids an audio asset/licensing blocker.                              |
| Mobile            | Full touch + responsive layout, pinch/pan, bottom sheets, quality preset                                                   | Explicit user request; desktop remains the stress-performance target.                                                                                         |
| Persistence       | `localStorage` for settings, best score/wave, local leaderboard, name                                                      | No accounts; survives reloads. No mid-run save (non-goal).                                                                                                    |
| Number display    | Compact K/M/B/T formatting                                                                                                 | Endless scaling produces large values; keeps UI readable.                                                                                                     |
| 3D                | Not in scope now; simulation/render separation leaves a renderer seam                                                      | 3D is feasible later (Three.js/instancing) but too risky for the one-day test; user asked to keep 2D.                                                         |
| External services | None required for gameplay; optional DB only for the global leaderboard                                                    | Meets the brief's offline-playability requirement.                                                                                                            |

---

## Non-goals

- No multiplayer, accounts, authentication, matchmaking, or chat.
- No mid-run save/resume; no cloud saves.
- No air enemies, hand-authored campaign maps, map editor, or branching campaign. Each run generates a fresh path/pad layout.
- No 3D rendering in this version (see future work).
- No touch-first portrait redesign; mobile is fully supported but desktop is the primary stress target.
- No runtime CDNs, analytics, or required network calls. Vendored CC0 open-source assets
  (with license records) are allowed and planned for the polish pass.
- No competitive anti-cheat for the leaderboard; scores are client-authoritative.
- No localisation.

---

## Known limitations

- The online leaderboard is demo-grade: client scores can be forged. Server validation and basic rate limiting reduce trivial abuse but cannot prove a run. See `docs/BACKEND.md`.
- The 5,000/100/1,000 stress acceptance is measured on desktop. Mobile is supported for normal play, not for the extreme stress scenario.
- Endless balancing is asymptotic: every run eventually ends; the target is a smooth, leaderboard-worthy curve rather than mathematical immortality.
- The global leaderboard requires a Neon database and `DATABASE_URL`; without it, only local scores are available.
- The demo video is recorded by the candidate (face + English), using the runbook in `docs/DEMO.md`.

---

## Project structure (planned)

```text
app/
  layout.tsx                 # shell, metadata, fonts
  page.tsx                   # game page (client shell)
  api/leaderboard/route.ts   # GET/POST global scores
  globals.css
src/
  game/                      # pure TS simulation (no React)
    state.ts, loop.ts, path.ts, enemies.ts, towers.ts,
    waves.ts, combat.ts, economy.ts, spatialHash.ts, pool.ts, rng.ts
  data/                      # tower/enemy/wave tuning tables
  render/                    # PixiJS renderer, sprites, camera, effects
  ui/                        # React components, HUD, panels, screens
  input/                     # pointer/touch/keyboard abstraction
  audio/                     # procedural WebAudio
  perf/                      # metrics, stress lab, naive toggles
  leaderboard/               # client API + local fallback
tests/                       # Vitest engine tests
scripts/                     # headless balance + optional benchmark automation
db/schema.sql                # leaderboard schema
public/                      # favicon / static-only assets
README.md                    # required deliverable + design decisions
NUMBERS.md                   # required optimization results (repo root)
docs/
  README.md                  # docs index
  GAME_DESIGN.md
  ARCHITECTURE.md
  PERFORMANCE.md
  DEMO.md
  BACKEND.md
  PLAN.md
```

---

## Testing

- `npm run typecheck` — strict TypeScript.
- `npm run test` — Vitest: path LUT, spatial hash, combat/armor/slow/split/heal, economy/sell, wave determinism, state transitions, number formatting, leaderboard validation.
- `npm run balance` — headless simulated runs with scripted strategies: sanity-check that wave 50 is reachable, no impossible early wall, and late scaling terminates runs.
- Manual QA: all screens/states, desktop + mobile touch, pause/restart/speed, camera, 50-wave run, Stress Lab, memory sampling, online/offline leaderboard.
- Production build and deployment smoke test.

---

## AI usage note

AI tools were used in design, implementation, tests, and documentation. All design decisions, trade-offs, performance techniques, and measurement methods are documented in this repository (README + linked docs), as required by the brief. Performance numbers in NUMBERS.md are recorded from actual Stress Lab runs, not generated.

## Future work

- Optional 3D renderer (Three.js, orthographic/isometric camera, instanced enemies/projectiles) behind the existing renderer interface; simulation stays 2D.
- Online leaderboard anti-cheat/run verification.
- Additional maps, enemy modifiers/elites, and daily challenges.
- Cloud saves/accounts, if ever desired.
