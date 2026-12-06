# CORE LINE — Documentation Index

Root-level required deliverables:

- [README.md](../README.md) — project overview, quick start, controls, stack, architecture summary, rendering approach, performance summary, deployment, **all design decisions**, non-goals, limitations.
- [NUMBERS.md](../NUMBERS.md) — required performance measurement table + methodology (filled from actual Stress Lab runs).

Supporting docs:

- [GAME_DESIGN.md](./GAME_DESIGN.md) — full rules, economy, towers, enemies, endless waves, milestones, victory state, scoring/leaderboard, mobile UX, balance targets.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Next.js/client-server split, framework-free engine, fixed-step loop, SoA/spatial hash/path LUT, renderer, input, audio, API/DB, 3D seam.
- [PERFORMANCE.md](./PERFORMANCE.md) — acceptance targets, Stress Lab design, naive/optimized toggles, culling/LOD/pooling, measurement protocol, refresh-rate/memory checks.
- [DEMO.md](./DEMO.md) — 2–5 minute video runbook with the mandatory break-point, before/after, final-limit, and first-30-seconds requirements.
- [BACKEND.md](./BACKEND.md) — Neon Postgres setup, schema, API contract, validation/rate limiting, offline fallback, security caveats, deployment checklist.
- [PLAN.md](./PLAN.md) — P0–P5 implementation milestones, TDD order, acceptance gates, test strategy, risks, final checklist.

## Suggested reading order

1. README.md (the brief-facing summary)
2. GAME_DESIGN.md (what the game is)
3. ARCHITECTURE.md (how it is built)
4. PERFORMANCE.md (how it is measured and why it is fast)
5. NUMBERS.md (actual results, after measurement)
6. BACKEND.md (optional online leaderboard)
7. DEMO.md (recording runbook)
8. PLAN.md (implementation/status)
