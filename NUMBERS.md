# NUMBERS — Performance Measurements

Status: final stress-lab and rendered 50-wave memory runs complete on the validation machine. Values below are measured, not estimated. The 50-wave memory run used debug survivability (high Core + starter coins) to guarantee completion; rendering stayed active.

The required deliverable is a before/after table for each optimization. Use the template below; add rows/notes as needed.

---

## 1. Environment

| Item                         | Value                                                                       |
| ---------------------------- | --------------------------------------------------------------------------- |
| CPU                          | 12th Gen Intel Core i7-12650H (10C / 16T)                                   |
| GPU                          | NVIDIA GeForce RTX 3050 Laptop (4 GB) + Intel UHD Graphics                  |
| RAM                          | 16 GB                                                                       |
| OS                           | Windows                                                                     |
| Browser + version            | Google Chrome 158.0.8127.108                                                |
| Display resolution / refresh | 144 Hz desktop (rAF measured ≈143.8 Hz); canvas viewport 1440×900           |
| Power mode                   | Plugged in, performance mode (record)                                       |
| Build                        | Production build (`npm run build && npm run start` or deployed Vercel URL)  |
| Stress URL                   | `/stress?enemies=5000&towers=100&projectiles=1000&renderer=webgl&culling=1` |
| Sample window                | 60 s after 4 s warm-up (WebGL); Canvas baseline 12 s (sample-starved)       |
| GPU used by browser          | Intel UHD Graphics via ANGLE/D3D11 (Chrome did not select the RTX 3050)     |

---

## 2. Scenario definitions

- **Baseline (naive):** Canvas 2D per-entity vector rendering with expensive effects/health bars, no culling; linear targeting; effects/LOD on. Used to reproduce the "initial implementation" break point.
- **Optimized (default):** PixiJS/WebGL batched sprite pool + pre-rendered map texture, viewport culling, spatial hash targeting, effects/LOD, capped resolution, throttled HUD.
- **Counts:** exactly 5,000 active enemies / 100 towers / 1,000 active projectiles maintained for the run (top-up/immortal enemies as needed).
- **Metrics:** FPS average, 1% low, p50/p95/p99 frame time, % frames > 33 ms, sim ms, render ms, JS heap (Chromium).

---

## 3. Optimization before/after table (required)

Fill with values derived live from the Stress Lab. “Before” and “After” must be from the same machine/build/scenario, changing only the named optimization/toggle.

|   # | Optimization / scenario                                       | Configuration                                                           | Before (FPS / p95 / %>33ms)              | After (FPS / p95 / %>33ms)               | Delta   | Notes                                                                         |
| --: | ------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- | ------- | ----------------------------------------------------------------------------- |
|   1 | First optimization: renderer pivot (show first 30 s of video) | Canvas 2D per-entity vectors → PixiJS/WebGL sprite batches, same counts | 1.70 FPS / 908.9 ms / 92.3%              | 143.85 FPS / 7.1 ms / 0%                 | ×84.6   | Same 5k/100/1k; Canvas 2D sample-starved (26 frames)                          |
|   2 | Viewport culling (zoomed-in stress view)                      | Culling off → on, 5k/100/1k, zoom 2x                                    | 143.45 FPS / 7.1 ms / 0% (6,100 visible) | 143.85 FPS / 7.1 ms / 0% (2,089 visible) | —       | No FPS delta at the 144 Hz cap; draw count fell 6,100 → 2,089 (enemies 1,674) |
|   3 | Spatial hash targeting                                        | Linear scan → hash, 100 towers / 5k enemies                             | not measured                             | not measured                             | —       | Stress Lab does not expose this toggle; do not claim a number                 |
|   4 | Effects/health-bar LOD                                        | All effects on → capped/LOD                                             | not measured                             | not measured                             | —       | Not exposed as a Stress Lab toggle yet                                        |
|   5 | DPR cap / quality preset                                      | Full DPR → capped DPR                                                   | not measured                             | not measured                             | —       | Renderer caps DPR at 2; not separately benchmarked                            |
|   6 | HUD throttle                                                  | Per-frame DOM updates → ~10 Hz snapshots                                | not measured                             | not measured                             | —       | HUD updates are 10 Hz in code; not separately benchmarked                     |
|   7 | Final optimized stress result                                 | 5,000 / 100 / 1,000 sustained 60 s                                      | —                                        | 143.85 FPS / 7.1 ms / 0%                 | —       | 8,614 frames; 1% low 114.2 FPS; sim 0.20 ms; render 2.68 ms; heap 21.4 MB     |
|   8 | Complete 50-wave memory run                                   | Heap start → mid → end                                                  | 9.8 MB                                   | 15.5 MB                                  | +5.7 MB | Rendered 50-wave run; debug high Core/coins; GC collected                     |

### Acceptance result

| Metric                                   |          Target |                      Measured | Pass?                       |
| ---------------------------------------- | --------------: | ----------------------------: | --------------------------- |
| FPS for 95% of frames                    |            ≥ 45 |            140.8 (p95 7.1 ms) | Pass                        |
| Frames > 33 ms                           |            < 5% |                            0% | Pass                        |
| Interactivity during stress              |             Yes |                           Yes | Pass                        |
| Memory broadly stable across 50 waves    |             Yes | 9.8→15.5 MB peak; 14.8 MB end | Pass (rendered; no runaway) |
| Culling verified                         | Yes (zoom test) |   2,089 / 6,100 visible at 2x | Pass                        |
| Behavior consistent across refresh rates |             Yes |  144 Hz; loop tests 30/60/144 | Pass                        |

---

## 4. Baseline break-point search

Ramp one variable at a time (others held at the final configuration) to show where the baseline drops below the 45 FPS floor. Record the failing configuration and the last passing configuration. This is the mandatory “constraints at which FPS drops” evidence.

| Enemies | Towers | Projectiles | Baseline FPS | Baseline p95 (ms) | Baseline %>33ms | Notes                                    |
| ------: | -----: | ----------: | -----------: | ----------------: | --------------: | ---------------------------------------- |
|     250 |    100 |       1,000 |        13.07 |              90.2 |            93.6 | Below floor already                      |
|     500 |    100 |       1,000 |         8.95 |             124.8 |            94.0 |                                          |
|   1,000 |    100 |       1,000 |         6.08 |             222.1 |            93.1 |                                          |
|   2,000 |    100 |       1,000 |         3.83 |             575.9 |            91.7 |                                          |
|   3,000 |    100 |       1,000 |         1.87 |            1000.0 |            93.8 | 16 frames in 9 s; p95/p99 at clamp       |
|   4,000 |    100 |       1,000 |         1.53 |            1000.0 |            92.3 | 13 frames in 9 s; p95/p99 at clamp       |
|   5,000 |    100 |       1,000 |         1.70 |             908.9 |            92.3 | 26 frames in 12 s; p99 capped at 1000 ms |

Find and circle the break point in the video (the first configuration where the floor fails). Then show the optimized configuration at the same counts.

| Towers | Enemies | Projectiles | Optimized FPS | Optimized p95 | Optimized %>33ms | Notes                         |
| -----: | ------: | ----------: | ------------: | ------------: | ---------------: | ----------------------------- |
|      0 |   5,000 |           0 |        140.77 |           7.3 |              0.1 | Enemies only; 9 s             |
|    100 |       0 |           0 |        141.72 |           7.2 |              0.1 | Towers only; 9 s              |
|    100 |   5,000 |           0 |        141.50 |           7.3 |              0.1 | Enemies + towers; 9 s         |
|    100 |   5,000 |       1,000 |        143.85 |           7.1 |                0 | Required final scenario; 60 s |

---

## 5. Final constraints achieved

- Highest sustained scenario meeting targets: **5,000 / 100 / 1,000, 60 s** (143.85 FPS average; p95 7.1 ms; 0% >33 ms).
- Highest peak scenario observed before floor failure: **not searched beyond the required 5k/100/1k** (optimized was still at the display cap).
- Bottleneck at the baseline limit: Canvas 2D per-entity draw/compositing (render CPU 9.6 ms/frame at 5k, but wall frames ≈624 ms; compositor-bound). Optimized sim 0.20 ms, render 2.68 ms.
- Delta vs initial naïve implementation at the required scenario: **1.70 → 143.85 FPS (~84.6×); p95 908.9 → 7.1 ms; >33 ms 92.3% → 0%**.

---

## 6. Memory

| Checkpoint              | JS heap (MB) | Notes                                  |
| ----------------------- | -----------: | -------------------------------------- |
| After load/menu         |          9.8 | Production build; assets loaded        |
| Wave 10                 |         14.0 | Rendered run; GC collected             |
| Wave 25                 |         14.3 | Rendered run; GC collected             |
| Wave 50                 |         15.5 | Victory milestone reached              |
| After wave 50           |         14.8 | Post-victory sample                    |
| Long endless/stress run |         21.4 | 60 s WebGL stress (5k/100/1k)          |
| Trend                   |         +5.7 | Peak 15.5 MB; ends 14.8 MB; no runaway |

Chromium-only API; if unavailable, use Chrome DevTools Memory timeline and say so. Pool caps/allocations are described in PERFORMANCE.md.

---

## 7. Refresh-rate consistency

|           Display refresh | Observed render FPS | Game speed/behavior consistent? | Notes                                             |
| ------------------------: | ------------------: | ------------------------------- | ------------------------------------------------- |
|                     60 Hz |       not available | TBD                             | Only 144 Hz display available on this machine     |
| 120/144 Hz (if available) |              143.85 | Yes                             | Rendering follows refresh; simulation stays 60 Hz |

If only one refresh rate is available, document that and cite the fixed-step loop tests (30/60/144 Hz simulated deltas produce equal simulation step counts per game-second). The behavior requirement is about game speed/outcomes, not matching FPS numbers.

---

## 8. Reproduction

```bash
npm install
npm run build
npm run start
# open:
# http://localhost:3000/stress?enemies=5000&towers=100&projectiles=1000&renderer=webgl&culling=1
```

Or on the deployed URL, append the same query string. Use Stress Lab toggles for each before/after row, wait for warm-up, run for 60 s, export JSON, and copy the values into this file. Repeat final configuration ≥3 times and state the median/representative run.

---

## 9. Notes

- These values were derived from live production-build runs; do not estimate or back-fill.
- The video must derive numbers live (see `docs/DEMO.md`), and the table here must match.
- The first optimization before/after must appear in the first 30 seconds of the video.
- Browser: Chrome 158.0.8127.108; browser GPU: Intel UHD via ANGLE/D3D11; display 144 Hz.
- Baseline toggles are diagnostic only; default gameplay always uses optimized paths.
- Memory (50-wave) and optional ramps remain unmeasured and are labelled honestly.
- If a target fails on the validation machine, document the failure honestly and keep optimizing; do not fabricate a pass.
