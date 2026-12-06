# CORE LINE — Performance Engineering

Version: 1.0 (design + measurement protocol; results in [NUMBERS.md](../NUMBERS.md))

---

## 1. Acceptance targets

Required stress scenario (simultaneously active):

- 5,000 enemies
- 100 towers
- 1,000 projectiles

Required during the stress scenario:

- ≥45 FPS for 95% of frames.
- <5% of frames longer than 33 ms.
- Game remains interactive (input, pause, speed, camera).
- Memory broadly stable during a complete 50-wave run.
- Rendering cost does not scale unnecessarily with objects outside the visible area (culling).
- Behavior consistent across display refresh rates.

Validation environment (record exact values in NUMBERS.md):

- CPU: 12th Gen Intel Core i7-12650H (10C/16T)
- GPU: NVIDIA GeForce RTX 3050 Laptop (4 GB) + Intel UHD Graphics
- RAM: 16 GB
- OS: Windows
- Browser: current Chrome/Edge (record version)
- Display: record resolution/refresh; test behavior at available refresh rates.

The 45 FPS number is a **floor**, not a cap. The renderer runs on `requestAnimationFrame` at the display's refresh rate; there is no artificial FPS cap. Simulation is fixed at 60 Hz for determinism.

Mobile is supported for normal play with a quality preset; the 5k/100/1k acceptance target is validated on desktop.

---

## 2. Architecture that makes the target feasible

### 2.1 No per-entity loops/timers

- One `requestAnimationFrame` driver.
- One fixed-step accumulator (60 Hz) advances all entities.
- Cooldowns/statuses are numeric timestamps/decrements checked in the shared step; no `setInterval`/`setTimeout`/RAF per tower, enemy, projectile, or effect.
- Spawn queues advance in simulation time.

### 2.2 Fixed timestep + uncapped rendering

- Simulation determinism and refresh-rate consistency: 30/60/144 Hz displays run the same 60 ticks per game-second.
- Render interpolation between previous/current positions keeps motion smooth at high refresh rates.
- Catch-up capped (max 8 steps/frame; drop backlog) to avoid spiral-of-death after stalls/tab switches.
- Speed 1x/2x/3x multiplies simulated time via extra fixed steps, capped.
- Auto-pause on hidden tab (Settings toggle, default On); reset accumulator on resume.

### 2.3 Data-oriented entity storage

- Enemies/projectiles: struct-of-arrays typed arrays, fixed capacities, free lists, generation counters.
- No per-spawn object allocation in hot loops.
- Iteration is linear over active slots; targets validated by slot+generation.
- Towers are few (~100 max), stored as small objects.

### 2.4 Spatial hash

- Uniform grid (~64 px cells) rebuilt each tick via reusable typed-array head/next buckets.
- Tower range queries, Cannon/Nuke splash, Snow AoE, Healer ally search use the hash.
- Avoids O(towers × enemies) and O(projectiles × enemies) scans.
- Towers query on fire/validation, not every tower every tick.
- Diagnostic linear-scan path exists only for before/after measurement.

### 2.5 Path LUT

- Polyline cumulative lengths + distance→position LUT (2–4 px sampling) and normals.
- Enemy movement is an O(1) lookup by path distance; no pathfinding/waypoint allocation.
- Lane offsets along the normal for visual readability (cosmetic only).

### 2.6 Pools and absence of hot-path allocations

- Projectiles, particles, floating text, and damage events use pools/caps.
- No array growth or closures per tick/entity.
- Event buffers are reused; UI snapshots are throttled.
- Memory remains broadly flat absent wave content growth.

### 2.7 Rendering

- PixiJS/WebGL renderer with pre-rendered procedural textures (enemy types, tower bases/turrets/levels).
- Static map/background rendered once to a texture; one sprite under the camera transform.
- Pooled Pixi sprites; Pixi batches visible sprites. No per-entity Canvas path/gradient/`shadowBlur`.
- Renderer resolution/DPR capped; quality preset can lower it on mobile.
- The Canvas 2D per-entity path is retained only as the Stress Lab's naive baseline.
- Viewport culling: visible world rect + margin; off-screen entities skipped.
- LOD:
  - Health bars only for damaged enemies; reduce/hide at high counts or far zoom.
  - Particle/damage-text caps and quality toggles.
  - Simplified visuals when zoomed out if needed.
- Draw order minimizes state changes: background → pads/range → towers → enemies → projectiles/beams → particles/text → DOM overlay.
- Laser beams are strokes for the small number of towers; Nuke telegraphs are cached shapes.
- No shadow blur, filters, or per-frame offscreen allocations.

### 2.8 DOM / React

- The engine is framework-free; React is not in the frame loop.
- HUD snapshots update ~10 Hz; no React render per simulation tick.
- No per-frame layout reads/writes; resize handled by `ResizeObserver`.
- CSS transforms/opacity for overlays; avoid layout thrash.
- `content-visibility`/fixed sizing for panels as appropriate.

### 2.9 Number formatting

- Simulation uses numbers; compact formatting (K/M/B/T) only for display; avoids expensive repeated string work in hot loops; floating text pooled and capped.

### 2.10 Mobile quality preset

- Lower DPR cap, reduced particle/health-bar LOD thresholds, fewer floating texts.
- Same simulation/gameplay; normal waves remain playable on typical phones.
- Stress Lab exposes the desktop acceptance scenario; mobile devices are not expected to maintain 5k entities.

---

## 3. Stress Lab

The in-game diagnostic tool used for optimization and the mandatory video evidence.

### 3.1 Scenario

- Exactly 5,000 active enemies, 100 towers, 1,000 active projectiles.
- Counts are maintained for a timed run (top-up, respawn, or immortal/high-HP enemies) so the scenario does not decay as entities die/leak.
- Towers are synthetic for the lab (may overlap/pad-limit bypass) and fire continuously.
- Projectiles are continuously replenished to 1,000.
- The player can still pan/zoom/pause/speed to demonstrate interactivity.

### 3.2 Ramp controls

- Enemy count steps: 0, 250, 500, 1,000, 2,000, 3,000, 4,000, 5,000 (and/or slider).
- Tower count steps: 0, 10, 25, 50, 75, 100.
- Projectile count steps: 0, 100, 250, 500, 750, 1,000.
- Purpose: find and show the baseline break point (where FPS drops below the floor) on camera, then show the optimized final limits.

### 3.3 Diagnostic toggles (do not affect default gameplay)

- **Renderer:** Canvas 2D naive per-entity vector draws (baseline) vs the PixiJS/WebGL sprite batches (optimized).
- **Culling on/off:** meaningful when zoomed in (off-screen entities still rendered).
- **Targeting:** the shipped game uses a spatial hash; a linear-scan toggle is not exposed yet.
- **Effects/LOD:** health bars are LOD-gated automatically; an explicit toggle is not exposed yet.
- **Quality/DPR:** optional for mobile/battery experiments.
- Each toggle can be flipped live during a stress run to show before/after deltas.

The baseline toggles are benchmark-only paths. They must not introduce per-entity timers; they still run in the single loop. Default game always uses the optimized path.

### 3.4 Metrics

- FPS (rolling average).
- 1% low FPS.
- Frame-time p50/p95/p99 (ms).
- Percentage of frames > 33 ms (and count/total).
- Simulation ms per tick (rolling average).
- Render ms per frame (rolling average).
- Active enemy/tower/projectile counts.
- JS heap (`performance.memory`, Chromium-only; label clearly) and peak.
- Optional draw-call estimate/visible entity count.
- Run duration and configuration.

Warm-up (~3 s) excluded; sample windows documented. Export JSON with hardware/browser/config/metrics to fill NUMBERS.md.

### 3.5 URL parameters (automation)

```text
?stress=1
&enemies=5000
&towers=100
&projectiles=1000
&duration=60
&mode=optimized | naive
&culling=1 | 0
&targeting=hash | linear
&effects=1 | 0
&autostart=1
```

The app should expose a result object (e.g., `window.__corelineStressResult`) and a copy/download button. Optional Playwright script can run headed Chrome, navigate, wait, and read the JSON.

---

## 4. Measurement protocol

1. Close unrelated heavy apps; plug in the laptop; use the dedicated GPU if available.
2. Use current Chrome/Edge stable; disable browser extensions for the run.
3. Record environment: CPU/GPU/RAM, OS, browser version, display resolution/refresh, power mode.
4. Open the deployed/local built app (production build; dev mode is not representative).
5. Stress Lab → set exact scenario → let it warm up 3 s → run 60 s.
6. Record metrics (screenshot + exported JSON).
7. For each optimization:
   - Baseline configuration (naive/culling off/linear/effects on) → run.
   - Switch one toggle → rerun.
   - Record before/after FPS/p95/%>33ms.
8. Repeat the final configuration 3 times; report median/representative run in NUMBERS.md.
9. For the final limit, ramp counts until the floor fails; record the failing configuration and the highest passing configuration.
10. Memory: sample JS heap at start, at milestone waves, and end of a 50-wave session (and a long stress/endless run); report trend, not just a single number.
11. Chrome DevTools Performance trace of the stress run for bottleneck evidence (long tasks, GC, rendering, scripting).
12. Refresh-rate consistency: run on available displays (e.g., 60 Hz and highest available). Verify game speed/distance/score behavior is consistent; rendering FPS naturally follows refresh. If only one display is available, document the fixed-step design + simulated frame-delta unit tests.

### Percentile method

- Keep a rolling ring buffer of rAF frame times (e.g., 1,800 frames / 30 s) plus the full run array for the report.
- Percentiles computed by sorting a copy (outside the hot loop) or a quantile estimate; report the method.
- `%>33ms` = count(frameTime > 33.0) / totalFrames × 100.
- 1% low = the 99th percentile frame time (i.e., worst 1% frames); display as FPS or frame time, clearly labelled.
- Exclude warm-up frames and tab-hidden gaps (>250 ms) from stats.

---

## 5. Baseline vs optimized (what "before/after" means)

The project preserves the initial naive implementation path as diagnostic toggles, so before/after can be reproduced live:

| Area             | Baseline (naive)                                     | Optimized (default)                            | Expected effect                               |
| ---------------- | ---------------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| Entity rendering | Canvas 2D per-entity vector paths, expensive effects | PixiJS/WebGL batched sprite pool + map texture | Large render-time reduction                   |
| Culling          | Draw everything, including off-screen                | Viewport culling + margin                      | Large gain when zoomed in; avoids wasted work |
| Targeting        | Linear scan of all enemies per query                 | Uniform spatial hash                           | Large gain at high counts                     |
| Effects          | All particles/health bars/floating text              | LOD/caps/quality thresholds                    | Medium render/GC gain                         |
| HUD              | Frequent DOM updates                                 | Throttled snapshots                            | Avoids layout/reflow cost                     |
| Storage          | Object-per-entity / allocations                      | SoA + free lists + pools                       | Lower GC, stable memory                       |
| DPR              | Full device DPR                                      | Capped DPR (quality)                           | Fill-rate reduction on high-DPI/mobile        |

Some architectural choices (SoA, fixed step, pools) are not runtime toggles; they are documented techniques and measured via the baseline implementation created in P0. Toggleable optimizations are the headline video rows.

---

## 6. Memory stability

Goal: no unbounded growth during a complete 50-wave run (and long endless runs).

- Fixed-capacity typed arrays and pools; reuse slots.
- No closures/objects created per tick/per entity; event buffers reused.
- React HUD updates throttled; no unbounded lists of DOM nodes (floating text is canvas-only and pooled).
- Leaderboard/local scores capped at 10; settings small.
- Clean up on restart: reset arrays/pools/queues, drop listeners/timers; no accumulating engine instances on restart.
- Heap sampling via Chromium `performance.memory`; record start/mid/end and note GC sawtooth. For a stronger check, Chrome DevTools Memory timeline over the run.
- The Stress Lab can run a long endurance mode for additional evidence.

---

## 7. Refresh-rate independence

- Game speed, spawn timing, cooldowns, slow durations, projectiles, and score are driven by fixed simulation steps (60 Hz), not rAF deltas directly.
- Rendering uses interpolation; at 144 Hz, frames without a simulation step render interpolated positions.
- Input commands are applied at defined safe points between simulation steps.
- Auto-pause/reset accumulator on visibility changes (default On) prevents catch-up bursts.
- Unit test: feed 30/60/144 Hz frame-delta patterns into the loop and assert equal simulation step counts per simulated second and equal entity travel outcomes.
- Manual: run on available 60 Hz and high-refresh displays; compare wave timing/behavior, not raw FPS.

---

## 8. Known bottlenecks and responses

| Bottleneck           | Why it matters at scale                                 | Response                                                   |
| -------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Per-entity drawing   | 5k enemies + 1k projectiles + effects → many draw calls | Sprite caches, no per-entity path/blur, culling, LOD       |
| Target queries       | Towers × enemies naive = ~500k checks/volley            | Spatial hash, query only when firing                       |
| Projectile collision | 1k projectiles × enemy checks                           | Homing target refs; splash via hash; no all-pairs          |
| Movement/path        | 5k enemies per tick                                     | LUT position, SoA iteration, fixed step                    |
| Allocations/GC       | Spawns/deaths/particles at high rate                    | Pools, free lists, typed arrays, event buffers             |
| DOM/React HUD        | Re-render/layout every frame                            | Throttled snapshots, no per-frame DOM                      |
| Canvas fill rate     | High DPR/large sprites                                  | DPR cap, small sprites, culling, quality preset            |
| Boss/nuke effects    | Burst particles/kills                                   | Caps, pooled effects, damage batching, LOD                 |
| Mobile               | weaker GPU/thermal                                      | Quality preset, DPR/effects reductions; normal play target |

---

## 9. Results and reporting

- All measured results go to [NUMBERS.md](../NUMBERS.md) with environment, configuration, sample duration, and method.
- Do not report targets as measured values. TBD until an actual run.
- The demo video must derive numbers live from the Stress Lab (see DEMO.md); NUMBERS.md should match those runs.

---

## 10. Quick reproduction

```bash
npm install
npm run build
npm run start
# open http://localhost:3000/?stress=1&enemies=5000&towers=100&projectiles=1000&duration=60&autostart=1
```

Use the UI to toggle naive rendering/culling/targeting/effects and export the JSON after each run. For the deployed version, append the same query string to the Vercel URL.
