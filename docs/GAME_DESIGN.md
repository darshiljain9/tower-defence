# CORE LINE — Game Design Document

Version: 1.0 (design baseline; numeric constants are tuned during implementation)
Status: Approved direction — endless 2D tower defense, 5 towers, 5 upgrade levels, soft scaling, milestones every 10 waves, wave 50 Victory Milestone, online score chase.

---

## 1. Vision

CORE LINE is a readable, fast, endlessly replayable tower defense. The player defends a single Core against a deterministic escalation of ground enemies. Every 10th wave is a boss + milestone; wave 50 is the Victory Milestone; the run then continues into endless mode where the only goal is a higher score on the global leaderboard. Runs eventually end — the skill is how deep you get and how efficiently you build.

### Design pillars

1. **Readable:** minimal flat vector art, clear silhouettes, obvious ranges, no visual noise. The player should understand the board at a glance.
2. **Adaptive:** five towers with genuinely different jobs, per-tower targeting, and five upgrade levels force meaningful choices against armor, swarms, splitters, healers, and bosses.
3. **Endless but fair:** smooth wave scaling, no surprise walls before wave 50, and a score curve that rewards depth and skill.
4. **Fast and responsive:** fixed 60 Hz simulation, instant input feedback, pause/speed controls, 5,000-entity stress capability.
5. **Playable anywhere:** desktop-first controls with full touch support and responsive layout.

---

## 2. Scope and modes

### In scope

- Procedurally generated battlefield each run: a seeded winding path plus ~30 vacant
  build pads placed near the path; `?seed=classic` keeps the deterministic test map.
- Endless waves; bosses every 10th wave; milestone overlay every 10 waves.
- Wave 50 = Victory Milestone (the brief-required victory state), then Continue Endless.
- Game over when Core integrity reaches 0.
- Five towers, five levels each, per-tower targeting (First/Strongest/Weakest).
- Six enemy types (five regular + boss), ground only.
- Economy: starting coins, kill rewards, wave-clear bonuses, milestone bonuses, sell refunds.
- Global top-10 online leaderboard with local fallback; best score/wave persistence.
- Pause, restart, 1x/2x/4x/8x speed, wave intel, initial Start game gate,
  auto-start (2 s notice) with manual toggle.
- Procedural audio + mute.
- Desktop and full mobile/touch support.
- In-game Stress Lab for the performance deliverable.
- README + NUMBERS + demo runbook docs.

### Out of scope

- Air enemies/air paths, hand-authored campaign maps, map editor, branching campaign.
- Multiplayer/accounts/authentication, chat, matchmaking.
- Mid-run save/resume, cloud saves.
- 3D rendering (renderer seam kept for future work).
- Competitive anti-cheat; the leaderboard is demo-grade.
- Localisation; runtime CDNs or required network calls. Vendored CC0 Kenney art
  (with a license manifest) is used; procedural art is the fallback.
- Touch-first portrait redesign. A landscape rotate gate and best-effort orientation lock
  are provided; desktop is primary.

---

## 3. Core loop and session flow

```text
Title
  ├─ Play → Prep ↔ Combat → (Milestone/Victory) → Prep … → Defeat → Score submit
  ├─ How to Play
  ├─ Leaderboard (global + local)
  ├─ Settings (mute, quality)
  ├─ Stress Lab (desktop-focused diagnostic)
  └─ (during run) Pause → Resume / Restart / End Run & Submit / Quit
```

### Loop

1. **Start gate:** opening the game shows Start game; no wave starts automatically.
2. **Prep:** build/upgrade/sell towers, inspect wave intel, then the next wave auto-starts
   after a 2 second notice (or Start wave is shown when auto-start is disabled).
3. **Combat:** enemies spawn from the path start and follow the polyline toward the Core. Towers auto-acquire and attack. Projectiles resolve; statuses apply; deaths award coins/score.
4. **Wave clear:** remaining enemies are 0 → award wave-clear coins/score, regenerate next wave composition.
5. **Milestone:** if the wave number is a multiple of 10, show a milestone overlay with rewards and Continue. Wave 50 is labelled Victory Milestone.
6. **Repeat:** endless. Game over when Core integrity ≤ 0 at any time.

### Run lifecycle

- **Restart:** full reset of towers, coins, Core, wave, score, RNG wave state, timers. Settings/name persist.
- **End Run:** available in Pause and the Victory Milestone; ends the run deliberately, shows summary, submits score.
- **No mid-run save.** Refreshing loses the run; best score/leaderboard persist.
- **Tab blur:** auto-pause by default (simulation freezes). Settings can disable it;
  returning requires Resume only when it paused.

### Victory / game-over requirements

- **Victory state:** wave 50 Victory Milestone. It is a real distinct overlay/state and can be ended there (score submitted) or continued endlessly.
- **Milestone state:** every 10th wave; smaller overlay and rewards; the run continues.
- **Game over state:** Core 0; run summary; score submission; Restart/Title.
- There is no hard wave cap. Wave numbers continue past 50.

---

## 4. Map and camera

- Logical map: 1700 × 900 px.
- Each run generates a fresh seeded winding polyline from left to right; Core at the exit. Enemies move by distance along the path; no pathfinding.
- ~30 vacant build pads are generated near the path with spacing, path-clearance, and
  world-bound constraints. `?seed=classic` uses the deterministic test map.
- Destructible filler props (trees, rocks, crates, barrels) are generated off the
  path and pads. Clicking one focuses nearby towers on it; they keep firing on
  their cooldowns until it is destroyed (click another prop to switch focus). When
  cleared, it has a random ~70% chance to open a new build pad; otherwise it
  leaves open ground.
- Pads are always visible; hover/tap shows placement validity and range preview.
- Camera: default fit-to-map; wheel/pinch zoom 0.9x–3x; drag/one-finger pan clamped to map bounds; reset camera control.
- Culling: rendering skips entities outside the visible viewport + margin.
- No tower blocking/path alteration; enemies always follow the path.

---

## 5. Economy

### Starting values (provisional; tuned)

| Value           | Amount                                      |
| --------------- | ------------------------------------------- |
| Starting coins  | 300                                         |
| Core integrity  | 20                                          |
| Build pads      | ~30                                         |
| Sell refund     | 70% of total invested (base + all upgrades) |
| Max tower level | 5                                           |

### Coin sources

- **Kill reward:** per enemy type base, multiplied by `1 + 0.02 × (wave − 1)`.
- **Wave-clear bonus:** `40 + 8 × wave` coins (tuned so a competent build can expand across pads before the first boss).
- **Milestone bonus:** `100 + 50 × (wave / 10)` coins; also +1 Core integrity (capped at 20) and a score bonus.
- **No interest/passive income.** Coins only from kills, clears, and milestones.

### Coin sinks

- Build towers.
- Upgrade towers (L2–L5).
- Rebuilding after selling (70% refund).

### Upgrade cost model

Upgrade cost to reach the next level = base tower cost × percentage:

| Target level | Cost (% of base) | Cumulative (% of base) |
| ------------ | ---------------- | ---------------------- |
| L2           | 80%              | 80%                    |
| L3           | 130%             | 210%                   |
| L4           | 200%             | 410%                   |
| L5           | 300%             | 710%                   |

Selling refunds 70% of cumulative spend. Example: a 120-coin Cannon at L3 has spent `120 + 96 + 156 = 372`; refund = 260.

### Milestone rewards

- Coins: `100 + 50 × milestoneIndex` (milestoneIndex = wave/10).
- Core: +1 integrity, max 20.
- Score: `500 + 100 × milestoneIndex`.
- Wave 50 victory milestone additionally grants a `+5000` score bonus and unlocks the “Victory” tag in the run summary.
- Milestone overlay pauses combat until Continue (or End Run at victory).

### Late-game economy

With five limited levels, players will eventually max towers; excess coins have no sink. That is intentional: the score chase ends when the defense can no longer keep up. The economy is tuned so upgrades remain meaningful through the first 50+ waves, not as an infinite progression.

---

## 6. Towers

All towers auto-target enemies in range. Default targeting is **First** (furthest along the path). Each selected tower can switch to **Strongest** (highest current HP) or **Weakest** (lowest current HP). Targeting is free and instant.

### Tower table (base stats; provisional)

| Tower             | Cost | Range | Fire rate   | Base damage/effect                                  | Role                                           |
| ----------------- | ---: | ----: | ----------- | --------------------------------------------------- | ---------------------------------------------- |
| **Repeater** (MG) |   60 |   140 | 5.0 /s      | 4 per shot                                          | Cheap, fast single-target DPS; weak vs armor   |
| **Cannon**        |  120 |   190 | 0.7 /s      | 30 + 45 splash radius (50% falloff at edge)         | Pack clear; slow shells; predictive aim        |
| **Snow Gun**      |   90 |   160 | 2.0 /s      | 3 + 35% slow for 1.5 s in 45 radius                 | Support; bosses 50% slow-resistant             |
| **Laser**         |  150 |   190 | Continuous  | 16 DPS ramping to 32 DPS over 2 s; 40% armor pierce | Tank/boss killer; ramp resets on target switch |
| **Nuke**          |  300 |   260 | 16 s reload | 220 damage in 100 radius; 0.9 s strike delay        | Rare mega-AoE; overkill; expensive             |

### Level growth (all towers)

| Stat                 |   L1 |   L2 |   L3 |   L4 |   L5 |
| -------------------- | ---: | ---: | ---: | ---: | ---: |
| Damage multiplier    | 1.00 | 1.35 | 1.75 | 2.20 | 2.70 |
| Fire-rate multiplier | 1.00 | 1.08 | 1.16 | 1.24 | 1.32 |
| Range multiplier     | 1.00 | 1.05 | 1.10 | 1.15 | 1.20 |

Tower-specific growth:

- **Snow Gun:** slow 35% / 40% / 45% / 50% / 55%; duration 1.5 / 1.75 / 2.0 / 2.25 / 2.5 s. Strongest slow wins; refresh duration on reapplication.
- **Laser:** armor pierce 40% / 45% / 50% / 55% / 60%; ramp bonus +100% over 2 s on the same target. Switching targets or losing the target resets ramp. Damage applies per simulation tick.
- **Nuke:** reload 16 / 14.5 / 13 / 11.5 / 10 s; blast radius 100 / 105 / 110 / 115 / 120. The strike is telegraphed and resolves after 0.9 s at the chosen target’s last marked position. The tower still fires on its targeting mode.
- **Cannon:** splash falloff 100% at center → 50% at radius edge. Shells lead moving targets by their path velocity; misses only if the target dies/leaves before impact.
- **Repeater:** hitscan-fast projectile visuals; actual damage resolves on projectile arrival for consistency.

### Tower identity / counterplay

- **Repeater:** cheap early backbone; falls off against armor and late HP.
- **Cannon:** answers dense packs and splitter clusters; less efficient vs single high-HP targets.
- **Snow Gun:** force multiplier; near-mandatory for late waves; almost no damage.
- **Laser:** sustained single-target scaling; ideal vs tanks/bosses; poor vs swarms; ramp reward for not retargeting.
- **Nuke:** panic button vs dense waves; expensive, long reload, telegraphed; overkills runners; strong with Snow slow.

### Visual tiers

Flat 2D quality. Towers change accent/barrel count/size at level milestones (L1–L2, L3–L4, L5) so upgrades are visible without per-level art. Procedural shapes are the baseline; if the open-source art pass is used, pick a pack with enough tier/role variety or composite tint/barrel overlays. Range preview is a flat translucent circle with a crisp border.

---

## 7. Enemies

Ground-only. All follow the same path. Base stats are provisional and scale with wave number.

| Enemy        |   HP | Speed | Armor | Leak damage | Base coins | Base score | Behavior                                                                                    |
| ------------ | ---: | ----: | ----: | ----------: | ---------: | ---------: | ------------------------------------------------------------------------------------------- |
| **Drone**    |   90 |    55 |     0 |           1 |          8 |         10 | Baseline                                                                                    |
| **Runner**   |   55 |   110 |     0 |           1 |         10 |         12 | Fast, fragile; punishes slow reloads                                                        |
| **Tank**     |  380 |    32 |     4 |           2 |         24 |         30 | Slow, armored; rewards Laser/upgrades                                                       |
| **Splitter** |  150 |    50 |     1 |           1 |         16 |         20 | On death spawns 2 minis at 40% HP/speed +10% (minis can also leak; they do not split again) |
| **Healer**   |  130 |    48 |     0 |           1 |         20 |         25 | Heals nearby allies 8 HP/s within 70; fragile priority target                               |
| **Boss**     | 3500 |    28 |     8 |           5 |        300 |        500 | Every 10th wave; 50% slow resistance; armored; large silhouette                             |

### Enemy scaling

Let `w` be the wave number (1-based).

- **HP:** `hpScale(w) = 1.035^(w − 1)` (soft low-base exponential). Applies to all enemies and bosses.
  - w=10 ≈ 1.37x, w=25 ≈ 2.28x, w=50 ≈ 5.40x, w=75 ≈ 12.7x, w=100 ≈ 29.5x, w=150 ≈ 160x.
- **Count/pressure:** composition templates grow the number of spawns with wave; active-enemy concurrency is capped (800) for playability/performance. The spawn queue waits rather than exceeding the cap.
- **Armor bonus:** `+floor(w / 20)`, capped at +12, added to base armor. Laser pierces a percentage; other sources apply flat reduction with a minimum of 1 damage.
- **Speed:** `× (1 + min(0.40, 0.004 × (w − 1)))`.
- **Boss cadence:** every 10th wave, HP multiplier ×1.5 on top of normal scaling. Bosses appear with escorts in later waves.
- **Kill coins:** base × `(1 + 0.02 × (w − 1))`.
- **Kill score:** base × `(1 + 0.03 × (w − 1))`.

### Status/combat rules

- **Slow:** strongest slow factor wins; duration refreshes. Bosses apply 50% resistance to the slow amount (e.g., 55% → 27.5%).
- **Armor:** flat reduction per hit; minimum 1 damage. Laser applies its armor pierce before reduction.
- **Splash:** Cannon 100%→50% falloff; Nuke flat damage inside radius (no falloff) but huge reload.
- **Splitter:** spawns at the death position/path distance; respect active/concurrency caps. If the cap is full, minis are queued briefly or spawn when slots free (design/implementation detail; test).
- **Healer:** heals the lowest-HP allies in range; does not heal bosses? (Decision: heals any non-healer ally, including bosses, but at reduced effectiveness vs bosses—tunable. Baseline: heal all allies including bosses; prioritize lowest HP.)
- **Death:** removes from active arrays, awards coins/score, spawns particle/floating text (LOD-gated). No per-enemy timers; status timestamps use simulation tick/seconds.

### Enemy introduction schedule (waves 1–10)

- 1–2: Drones.
- 3: Runners.
- 4: Tanks.
- 6: Splitters.
- 8: Healers.
- 10: First Boss.
- 11+: mixed templates, escalating pressure.

---

## 8. Waves, difficulty, and endless scaling

### Wave flow

- Default: a 2 second incoming notice, then the next wave starts automatically. Prep time
  is intentionally short so the score chase keeps moving. Settings can disable auto-start;
  in that mode the wave stays in prep until the Start wave button is pressed.
- Next-wave preview shows enemy icons/counts and boss warning; it does not reveal exact HP scaling.
- When a wave starts, deterministic spawn groups release enemies along the path.
- Wave ends when all spawns are done and no active enemies remain.
- Milestone after every 10th wave; wave 50 = Victory Milestone.

### Determinism

- Wave composition uses a fixed seed and pure function of wave number; every player faces the same waves, making the global leaderboard comparable.
- Visual-only randomness (particles, minor enemy offsets) uses a separate cosmetic RNG and never affects gameplay outcomes.
- Fixed simulation step (60 Hz) makes outcomes reproducible for a given build/strategy.

### Generation

- Waves 1–10 are hand-authored introductions.
- Wave 11+ is generated from templates: swarm, rush, armored column, mixed, splitter pressure, healer escort, boss + escorts.
- Templates use a threat budget derived from wave number; bosses every 10.
- Composition weights shift toward armored/tank/healer groups in later waves; runner/splitter pressure keeps AoE/slow relevant.
- Boss wave every 10; milestone overlay after clear.

### Difficulty target

- A first-time player should reach roughly waves 15–30.
- A competent player should clear wave 50 (Victory Milestone).
- Strong play/builds should reach roughly waves 80–120; exceptional runs 150+.
- No deliberate early walls. Boss waves are spikes followed by recovery waves.
- Exact constants live in `src/data/waves.ts` / tunable tables and are validated with the headless balance simulator (`npm run balance`) plus manual playtests.

### Active caps

- 800 active enemies in normal gameplay (performance/readability). Stress Lab separately supports exactly 5,000 active for the required scenario.
- 1,000 active projectiles in Stress Lab; normal gameplay naturally stays far below.
- 100 towers in Stress Lab; normal gameplay is limited by ~30 pads.

### Milestones

|                      Wave | Type                  | Rewards                                                                            |
| ------------------------: | --------------------- | ---------------------------------------------------------------------------------- |
| 10, 20, 30, 40, 60, 70, … | Milestone             | +coins, +1 core (max 20), +score, Continue                                         |
|                        50 | **Victory Milestone** | +coins, +1 core, +score, +5000 victory bonus, Continue Endless or End Run & Submit |
|                  Every 10 | Boss + milestone      | Boss escort pressure; milestone pause                                              |

The game never caps the wave number. Wave 51+ continues with scaling and milestones every 10.

---

## 9. Score and leaderboard

### Score formula (provisional)

- Enemy kill: `baseScore × (1 + 0.03 × (wave − 1))`.
- Wave clear: `50 + 10 × wave`.
- Milestone: `500 + 100 × (wave / 10)`.
- Victory Milestone bonus: `+5000` once at wave 50.
- No score for leftover coins; score measures combat depth, not hoarding.

Scores use integers, displayed with compact formatting (K/M/B/T) and the exact value in the summary.

### Leaderboard

- **Global top 10** stored in Postgres via `/api/leaderboard`; fields: name, score, wave, kills, created_at.
- **Local top 10** in `localStorage` as an offline fallback and instant display.
- Player name: 3–16 characters; prompted at score submission; persisted locally. Server sanitizes/validates.
- Submission: at game over or deliberate End Run. Not during milestones unless ending the run there.
- Display: title screen and end-of-run screen; global/local tabs; offline badge when the API fails.
- The game never waits on the network to start/continue; leaderboard fetch occurs on menus/end screens with a timeout.
- Best score and best wave are always stored locally, independent of the online board.

### Anti-abuse (demo-grade)

- Server validates numeric ranges/types, name format, and plausible wave/score bounds.
- Basic per-IP rate limit (best-effort serverless).
- Scores are client-authoritative; a determined user can forge results. This is documented as a limitation, not solved in this scope.

---

## 10. UI / UX

### Screens

- **Title:** logo, Play, How to Play, Leaderboard, Settings, Stress Lab (desktop), mute.
- **Game:** canvas + HUD + build bar + next-wave panel + selected-tower panel.
- **Pause overlay:** Resume, Restart, End Run & Submit, Settings, Quit. (End Run is implemented and opens score submission.)
- **Milestone overlay:** wave milestone, rewards, Continue; at 50: Victory Milestone + Continue Endless / End Run & Submit.
- **Game over / End Run / Victory submit:** score/wave/kills/time, name entry, submit, leaderboard, Restart/Title.
- **How to Play:** concise rules, towers, enemies, controls.
- **Leaderboard:** global/local tabs, top 10, loading/error/offline states.
- **Settings:** mute, auto-pause on focus loss (default On), auto-start waves (default On),
  mobile quality, camera reset, FPS/metrics toggle (for troubleshooting/demo).

### HUD

- Core integrity with warning state at low health.
- Coins.
- Wave number, milestone marker, enemies remaining/progress.
- Score, best score.
- Pause, speed select 1x/2x/4x/8x, mute.
- Incoming-wave notice + wave-intel modal. Manual Start wave appears only when auto-start is off.
- Boss health bar while a boss is active.
- Selected tower: type, level (1/5), DPS/effect stats, upgrade cost/button, sell value/button, targeting cycle.
- Toast/feedback: insufficient coins, invalid pad, max level, offline leaderboard.

### Visual feedback

- Range circle on hover/select/placement.
- Pad highlight (valid/invalid) and ghost tower.
- Muzzle flashes/beam/impact/splash indicators, screen shake for boss/nuke (subtle, toggleable).
- Floating coin/score on kills (LOD-gated).
- Leak flash + Core warning; milestone/victory banners.
- Upgrade tier visual changes; max-level badge.
- No color-only distinction: enemy shapes differ (circle, triangle, square, diamond, plus, hexagon).

### Mobile layout

- Top compact HUD; bottom horizontal build bar; selected tower as bottom sheet; incoming
  wave notice and Wave info button.
- Touch targets ≥44px; safe-area insets; no hover-only information.
- Pinch zoom + one-finger pan; tap to select/place; tap empty to deselect; zoom buttons and camera reset for accessibility.
- Auto-pause on app background/tab hidden (Settings toggle, default On).
- Portrait supported; landscape recommended; quality preset caps DPR and effects.

---

## 11. Controls

### Desktop

- `1`–`5`: select tower card.
- Click pad: place; click tower: select; right click/`Esc`: cancel/deselect.
- `U`: upgrade selected; `X`: sell selected; `T`: cycle targeting.
- `N`: start next wave; `Space`: pause; `F`: cycle speed; `M`: mute.
- Wheel: zoom; drag empty space: pan; Home/reset camera button.
- Hover: range/info preview.

### Touch

- Tap tower card → tap pad to place.
- Tap tower → bottom sheet (upgrade/sell/targeting).
- Pinch zoom, one-finger drag pan, tap empty to deselect.
- Buttons for pause/speed/next wave/mute; no keyboard required.

---

## 12. Audio

- Procedural WebAudio SFX per combat/UI event, plus a procedural ambient BGM loop
  (no external audio files). Master mute persists.
- Planned polish pass: optionally replace/augment with CC0 open-source SFX (e.g. Kenney
  audio packs), downloaded and vendored under `public/assets/audio/`, decoded once via
  WebAudio, with source/license records in `public/assets/LICENSES.md`. Keep procedural
  synthesis as the fallback.
- Sounds: Repeater ticks (throttled), Cannon launch/boom, Snow hiss, Laser hum (gated/limited), Nuke charge/boom, enemy death, leak alarm, wave start, milestone/victory, UI clicks, error.
- Master mute persisted. Audio starts only after the first user gesture (browser autoplay policy).
- Procedural ambient BGM loop at low volume; master mute covers SFX and BGM.

---

## 13. Balance methodology

1. **Single source of truth:** towers/enemies/waves/economy constants live in data tables.
2. **Headless simulation:** `npm run balance` runs the pure simulation without rendering, using several scripted strategies (greedy DPS, upgrade-first, balanced, random-ish) to sanity-check:
   - wave 50 is reachable by a competent strategy,
   - no impossible spikes before 50,
   - late scaling eventually overwhelms a maxed defense,
   - Nuke/Cannon/Snow/Laser/Repeater all have a use.
3. **Dev cheats:** hidden debug controls for coins, wave skip, spawn counts, and speed to accelerate manual testing (not exposed in normal UI).
4. **Manual playtests:** complete runs at 1x/4x/8x, mobile emulation, verify readability and fun.
5. **Iteration:** tune HP scaling, counts, coins, costs, and tower stats; record notable changes in README/PLAN as needed.

The balance does not need perfect mathematical immortality; it needs a smooth, leaderboard-worthy curve and a clean wave-50 milestone.

---

## 14. Acceptance mapping (brief → design)

| Requirement                                        | Design                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| Playable start to finish without external services | Full offline-capable game; optional DB leaderboard with local fallback |
| At least 50 waves                                  | Endless; wave 50 Victory Milestone; continues beyond                   |
| At least 3 meaningful towers                       | 5: Repeater, Cannon, Snow, Laser, Nuke                                 |
| At least 4 meaningful enemies                      | 6: Drone, Runner, Tank, Splitter, Healer, Boss                         |
| Towers auto-target/attack                          | Automatic targeting with per-tower modes                               |
| Enemies follow paths                               | Single polyline path, distance-based movement                          |
| Placement/upgrading/selling                        | 30 pads; 5 levels; 70% refund                                          |
| Health/currency/scoring                            | Core integrity 20; coins; score                                        |
| Victory/game-over                                  | Wave-50 Victory Milestone; Core 0 defeat                               |
| Pause/restart/speed                                | Space/pause, Restart, 1x/2x/4x/8x                                      |
| Progressive difficulty                             | Wave-based soft scaling, bosses, milestones                            |
| Stress scenario                                    | Stress Lab: 5k enemies / 100 towers / 1k projectiles                   |
| No per-entity timers                               | Single fixed-step loop; status timestamps                              |
| Rendering culling                                  | Camera viewport culling + LOD                                          |
| Refresh-rate consistency                           | Fixed 60 Hz sim + interpolated render                                  |
| README/NUMBERS                                     | Docs set with measured results after Stress Lab                        |

---

## 15. Provisional constants (tuning sheet)

- Start coins 300; Core 20; pads 30; wave 1 difficulty tutorial.
- Tower costs: 60 / 90 / 120 / 150 / 300.
- Upgrade cost percentages: 80 / 130 / 200 / 300.
- Sell refund: 70%.
- HP scale: `1.035^(w−1)`.
- Count/pressure: template budget; concurrency cap 800.
- Armor bonus: `+floor(w/20)` capped +12.
- Speed bonus: `min(+40%, 0.4% × (w−1))`.
- Kill coins: base × `1 + 0.02(w−1)`.
- Kill score: base × `1 + 0.03(w−1)`.
- Wave clear: coins `40 + 8w`; score `50 + 10w`.
- Milestone: coins `100 + 50 × (w/10)`; score `500 + 100 × (w/10)`; +1 core.
- Victory milestone at 50: +5000 score.
- Boss every 10; HP ×1.5; slow resistance 50%.

All constants are expected to change during tuning; implementation must keep them in data modules, not scattered literals.
