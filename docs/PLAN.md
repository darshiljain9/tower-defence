# PLAN — execution order

The **product first, load testing last**. Load/stress measurement is a final
verification step (P5), not a gate that blocks content work. Renderer choice is
already settled; only final evidence is deferred.

## 0. Current state

- Docs/brief analysis: complete.
- Next.js/React/TS/Vitest scaffold + production build: complete.
- Fixed-step loop + frame metrics utilities: complete, tested.
- P0 renderer spike: **complete**. Canvas 2D per-sprite path failed at 5k
  (≈9–26 FPS on the validation machine); PixiJS/WebGL sprite batching reached
  the display cap (~139–144 FPS). Decision: ship PixiJS/WebGL; keep the Canvas
  2D path only as a diagnostic baseline in the Stress Lab.
- P1 engine foundation, P2 content/endless generation, P3 playable UI/audio/
  leaderboard, and P4 functional tests are **complete**.
- Final Stress Lab run is **complete**: 5k/100/1k WebGL = 143.85 FPS, p95 7.1
  ms, 0% >33 ms over 60 s; Canvas 2D baseline = 1.70 FPS. Baseline/optimized
  ramps and a rendered 50-wave memory run (debug survivability) are recorded in
  `NUMBERS.md`.
- Automated AI playthrough (accelerated fixed ticks): cleared the wave-50
  Victory Milestone, continued endless, reached wave 67 with score **219,017**
  and 6,157 kills before defeat. No runtime errors.
- Visual combat feedback: tracer/shell/snow/impact/death/blast/leak effects are
  emitted by `GameState` and drawn by the Pixi renderer, using vendored CC0
  Kenney tiles for bullets, muzzle/impact flashes, and explosions.
- CC0 Kenney Tower Defense tiles now provide tower base/turret visuals (levels),
  enemy variants, bullets, and hit effects; procedural textures remain fallback.
- Battlefields are generated per run (random winding path + ~30 vacant pads);
  `?seed=classic` keeps deterministic test coordinates.
- Per-event procedural SFX + procedural ambient BGM; Settings includes persisted
  auto-pause-on-focus-loss (default On) and auto-start waves (default On; manual
  Start Wave when disabled).
- Initial Start game gate: opening the page does not start a wave. Speed button
  cycles 1x → 2x → 4x → 8x. Destructible filler props focus nearby towers on a
  single click and can open a new pad when cleared.
- Review fixes: laser continuous damage no longer floors every tick; victory and
  pause offer End run & submit; leaderboard body-size/rate-limit hardening;
  docs aligned with validation; rendered 50-wave memory evidence recorded.
- AI playthrough on the current random-map build: wave 67, score 219,017,
  6,157 kills, victory milestone cleared.
- Remaining: deploy credentials/URL, final doc pass, and the candidate demo
  video. The video is recorded by the candidate (face + English) using
  `DEMO.md`.

## 1. Order of work

### P1 — Engine foundation (TDD, pure Node tests)

1. RNG, math helpers, compact number formatting.
2. Path polyline + cumulative lengths + distance→position LUT + normals.
3. Spatial hash grid (insert/clear/query).
4. Enemy SoA storage, free list, generations, spawn/death/leak lifecycle.
5. Enemy movement by path distance, slow/status timestamps, interpolation state.
6. Tower placement on pads, costs, upgrade/sell, targeting modes.
7. Targeting/firing: range query, First/Strongest/Weakest, cooldowns.
8. Projectiles/combat: armor/pierce, splash, slow, laser ramp, nuke, healer,
   splitter, death rewards.
9. Economy/score: rewards, wave/milestone bonuses, refunds, best score.
10. Waves 1–10 + wave/state machine + victory/defeat flags.
11. `GameState` command layer + throttled UI snapshot contract.

Unit tests are written and observed failing before each implementation. No
renderer or DOM dependencies in `src/game/**`.

### P2 — Full content and balance

1. All 5 towers, 5 levels, content data.
2. All 6 enemies + boss cadence.
3. Endless wave generator, milestones every 10, wave-50 victory, continue.
4. Headless balance script + tuning.

### P3 — Playable presentation

1. PixiJS renderer: background, camera (zoom/pan/fit), pooled sprites,
   culling, interpolation, effects LOD.
2. React shell/HUD/build bar/tower panel/screens.
3. Mouse + keyboard + touch input (tap/pinch/pan, pad picking, bottom sheet).
4. Audio (procedural baseline; optional CC0 asset pass), persistence, local
   leaderboard.
5. Online leaderboard API + Neon schema + offline fallback.
6. Responsive/mobile polish and manual QA.

### P4 — Functional verification (no load tests)

1. Integration tests: full wave scenarios, economy, victory/defeat, restart.
2. Playwright functional E2E: load, place, start wave, pause, restart, mobile
   viewport.
3. Bugfix/polish pass; sync docs with implementation.

### P5 — Load testing, deploy, demo (last)

Only after P1–P4 are complete:

1. Final Stress Lab: exact 5k/100/1k, count ramps, naive/optimized toggles,
   live metrics, JSON export.
2. Run measurements, fill `NUMBERS.md` with real values, document limits.
3. Production deploy + leaderboard smoke test.
4. Record the 2–5 minute demo using `DEMO.md`.

## 2. Test strategy

- **Unit:** pure engine modules in `tests/` with Vitest (RNG determinism,
  path/LUT, spatial hash, lifecycle, movement, economy, waves, targeting,
  combat, formatting).
- **Integration:** multi-system scenarios at engine level (wave clear,
  victory/defeat, restart, milestone, save/local leaderboard).
- **Functional E2E:** Playwright against the production build; verify user
  flows and controls, not performance.
- **Load/perf:** deferred to P5; exact stress scenario + before/after evidence.
- **Manual:** desktop/mobile layout, touch gestures, audio/mute, all screens.

## 3. Acceptance gates

- P1: all engine tests green; deterministic waves; no React/DOM imports.
- P2: 5 towers, 6 enemies, endless waves, wave-50 victory reachable in tests.
- P3: complete run flow playable on desktop and touch viewport.
- P4: integration + E2E green; production build clean; docs accurate.
- P5: stress targets measured honestly; deploy + demo done.

## 4. Risks

| Risk                             | Mitigation                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| WebGL unavailable                | PixiJS fallback/error; modern browsers support WebGL2; document requirement.              |
| Game scope overruns              | Engine-first TDD; defer load testing and optional polish; keep required states/mechanics. |
| Balance wall                     | Headless sim + debug cheats + tuning; soft scaling.                                       |
| Touch UX                         | Pointer abstraction + emulated phone tests; 44px targets; bottom sheets.                  |
| Leaderboard credentials          | Local fallback always works; DB optional.                                                 |
| Asset licensing                  | CC0 only; vendor locally; licenses file; procedural fallback.                             |
| Perf regressions discovered late | P5 load test; renderer already proven at 5k; no per-entity timers; pools.                 |
