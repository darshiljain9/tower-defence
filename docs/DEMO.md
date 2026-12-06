# DEMO — Video Runbook

Version: 1.0
Target length: **3–4 minutes** (hard limits: 2–5 minutes)
Mandatory: show your **face** and speak **English**. Show the **deployed link** running in the browser. Derive performance numbers **live** in the video.

This runbook is designed around the brief’s three mandatory segments:

1. Show the constraints (# enemies / towers / projectiles) at which FPS drops in the initial/naive implementation — show the break point visually, not just verbally.
2. Explain the optimizations (and show before/after for each).
3. Show the final constraints achieved after optimization — the delta.

Plus the special requirement: **in the first 30 seconds**, show the first optimization’s before-and-after **in action** (not just numbers).

---

## 1. Before recording checklist

### Functional

- [ ] Deployed production URL works (Vercel). Open it in the browser and keep the URL visible.
- [ ] Online leaderboard configured (`DATABASE_URL` set, schema applied) and verified. If not available, show the local fallback and say so; do not fake a global board.
- [ ] Production build, not `next dev`.
- [ ] Stress Lab reachable via `/stress` (direct URL; no title screen is required).
- [ ] Exact stress scenario works: 5,000 enemies / 100 towers / 1,000 projectiles.
- [ ] Baseline (naive) toggle works and visibly degrades performance.
- [ ] Optimized controls work: WebGL renderer vs Canvas 2D baseline and culling. (Spatial-hash/effects toggles are not exposed; do not claim them.)
- [ ] Metrics panel shows FPS, p50/p95/p99, % > 33 ms, sim/render ms, counts.
- [ ] Interactivity during stress: pan/zoom/pause/speed still respond.
- [ ] Gameplay demo ready: place/upgrade/start wave/milestone or victory screen; leaderboard.
- [ ] `NUMBERS.md` open in an editor to fill live (or fill immediately after; the video must derive the numbers).

### Environment

- [ ] Plug in the laptop; performance power mode.
- [ ] Close heavy apps/tabs; disable extensions for the recording.
- [ ] Browser zoom 100%; hide bookmarks/personal info; use a clean window.
- [ ] Display at the refresh rate you will state (record it). The game render is uncapped; simulation is 60 Hz.
- [ ] Record at 1080p if possible; ensure text/metrics are readable.
- [ ] Face cam on and visible for the whole video; microphone tested.
- [ ] Loom (or equivalent) ready; do a 10-second test recording.

### Truthfulness

- [ ] The “initial implementation” shown is the **naive baseline path** preserved as a diagnostic toggle; explain this honestly.
- [ ] Do not invent numbers. Say what the metrics show, and write the same numbers into NUMBERS.md.
- [ ] If a target fails on this machine, show the actual result; do not claim a pass.

---

## 2. Exact setup / URLs

Required final stress:

```text
<DEPLOYED_URL>/stress?enemies=5000&towers=100&projectiles=1000&renderer=webgl&culling=1
```

Naive baseline:

```text
<DEPLOYED_URL>/stress?enemies=5000&towers=100&projectiles=1000&renderer=canvas2d&culling=0
```

Ramp example (find break point):

```text
<DEPLOYED_URL>/stress?enemies=1000&towers=100&projectiles=1000&renderer=canvas2d&culling=0
```

If the deployed build supports the in-game lab only, use the Stress Lab controls instead; the same scenario matters, not the URL.

---

## 3. Timestamped script (target ~3:30)

### 0:00–0:30 — First optimization before/after (mandatory)

Goal: immediately satisfy “first 30 seconds: first optimization before-and-after in action.”

- **0:00–0:05** — Face + intro: “This is CORE LINE, my endless tower defense, running on the deployed link.” Keep the URL visible.
- **0:05–0:12** — Open Stress Lab with the naive baseline at the full scenario (or open the preconfigured naive URL). Say: “This is the initial naive implementation: 5,000 enemies, 100 towers, 1,000 projectiles.”
- **0:12–0:20** — Point at the metrics: FPS below the floor, p95 frame time, % frames > 33 ms. Show the stutter visually.
- **0:20–0:27** — Toggle the **first optimization**: switch the renderer from Canvas 2D per-entity drawing to the PixiJS/WebGL batched sprite renderer. Let it run a few seconds.
- **0:27–0:30** — State the before → after numbers live: “X FPS and Y ms p95 before; A FPS and B ms after — a C% improvement.” Write those numbers into NUMBERS.md.

### 0:30–1:20 — Baseline break point

- Reset to naive baseline; keep towers/projectiles fixed.
- Ramp enemies: 250 → 500 → 1,000 → 2,000 → 3,000 → 5,000, pausing briefly at each. Point at the first count where FPS drops below 45 / % > 33 ms rises.
- Say the exact failing configuration: “At N enemies, the naive implementation drops below 45 FPS, with p95 at X ms and Y% of frames over 33 ms.”
- Explain why: per-entity Canvas 2D drawing/compositing, no batching, no culling, linear target scans, effects/health bars, DOM updates.
- This is the mandatory “show the breaking point” segment.

### 1:20–2:30 — Optimizations, each with before/after

For each optimization, keep everything else constant; show before → toggle → after; state FPS/p95/%>33ms live:

1. **WebGL batched sprites vs Canvas 2D baseline** — if not already shown, repeat at 5k and record.
2. **Viewport culling** — zoom to 2x; toggle culling off → on. At 5k/100/1k the optimized renderer is already at the 144 Hz cap, so the honest signal is the visible draw count (6,100 → 2,089), not an FPS gain. Explain that culling matters when the renderer is saturated/zoomed.
3. **Architecture notes** (brief): fixed 60 Hz simulation + uncapped interpolation, SoA typed arrays, spatial-hash targeting, pooling, no per-entity timers, background pre-render, DOM throttle. These are implementation facts, not individually toggled in the current lab; do not claim a live toggle you do not have.
4. **Not exposed / not claimed:** linear-scan targeting, effects/LOD toggles, and a DPR toggle are not in the current Stress Lab. Say so if asked; `NUMBERS.md` marks them “not measured”.

Update NUMBERS.md rows as you go; do not lose the numbers.

### 2:30–3:20 — Final optimized constraints + interactivity

- Set optimized/default mode at exactly 5,000 / 100 / 1,000; run 60 s.
- Show FPS average/1% low, p95/p99, % > 33 ms, sim/render ms, heap. State whether targets pass (≥45 FPS 95%, <5% >33 ms).
- Interact while it runs: pan/zoom, pause/resume, speed, select a tower. Say: “It remains interactive.”
- Show culling at zoom if not shown.
- Show the final delta vs the naive baseline: “Naive dropped at N enemies; optimized sustains 5,000 + 100 + 1,000 at X FPS / Y% >33ms.”
- Mention memory: “Heap stays broadly stable across the run; no per-entity timers/loops.”

### 3:20–4:00 — Gameplay + leaderboard + close

- Exit Stress Lab; show the actual game: place a tower, upgrade, start a wave, show targeting modes/speed/pause.
- Show a milestone/Victory Milestone screen (can use debug/cheat if allowed; label it) and/or the endless wave counter.
- Show the leaderboard (global if DB configured; local fallback otherwise). Submit a score only if it’s a real run; do not fabricate a leaderboard entry.
- Close: “Final measured numbers are in NUMBERS.md; the deployed link is in the description. Thanks.”
- Keep face visible; English throughout.

---

## 4. Mandatory content checklist

- [ ] Face visible and speaking English.
- [ ] Deployed URL shown/used.
- [ ] Naive/initial implementation FPS break point shown visually (count ramp; not just words).
- [ ] First optimization before/after shown within the first 30 seconds.
- [ ] Each optimization shown before/after with live numbers.
- [ ] Final optimized 5k/100/1k result shown; interactivity demonstrated.
- [ ] Final delta vs baseline stated.
- [ ] Gameplay, milestone/victory, and leaderboard shown.
- [ ] NUMBERS.md filled with the same live numbers.
- [ ] Video length 2–5 minutes (target 3–4).

---

## 5. Common mistakes to avoid

- Starting with a long intro; the first optimization must be in the first 30 seconds.
- Reading a table of numbers instead of showing the browser/metrics changing live.
- Forgetting to show the failing count/configuration.
- Not showing face, or speaking a non-English language.
- Showing the dev build or an unstressed scenario as “final.”
- Claiming targets passed when the metrics say otherwise; instead explain the result honestly.
- Using the naive toggle but not explaining it is a preserved diagnostic baseline.
- Forgetting to update NUMBERS.md or having video numbers disagree with the file.
- Hiding the URL/browser or recording a local-only build; the brief says show the deployed link.

---

## 6. After recording

1. Copy every before/after value into `NUMBERS.md` (table + final result + break point).
2. Verify the table matches the video exactly.
3. Upload the video (Loom or equivalent) and submit the link per the brief’s form.
4. Confirm the deployed link is public and playable in an incognito window (leaderboard falls back gracefully if DB is down).
5. Keep the repo/README/NUMBERS in sync with the final build.
