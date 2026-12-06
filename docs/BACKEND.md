# BACKEND — Online Leaderboard (Optional)

CORE LINE’s gameplay is fully offline-capable. The global leaderboard is the only online feature and is intentionally isolated: if the database/API is unavailable, the game keeps running and the leaderboard UI falls back to a local top 10.

This keeps the brief’s “playable from start to finish without external services” guarantee while still providing the requested “highest score among players” board when deployed with a database.

---

## 1. Architecture

```text
Browser (React leaderboard UI)
  ├─ GET  /api/leaderboard?limit=10  ──► Next.js route handler
  ├─ POST /api/leaderboard           ──► validation → Neon Postgres
  └─ fetch failure/timeout/503       ──► localStorage top 10 fallback
```

- Server: Next.js App Router route handler (`app/api/leaderboard/route.ts`), Node/serverless runtime.
- DB: Neon Postgres via `@neondatabase/serverless` (server-only connection string).
- Client: fetch with a short timeout; local top 10 always available.
- No auth/accounts; display names only. Demo-grade anti-abuse.

---

## 2. Neon setup

1. Create a free Neon project at <https://neon.tech>.
2. Choose a region close to the Vercel deployment region.
3. Copy the **pooled** Postgres connection string (or the direct connection string if using the serverless driver; document which one you used).
4. Apply the schema (SQL editor or `psql`):

```bash
psql "$DATABASE_URL" -f db/schema.sql
```

5. Local development: create `.env.local` in the project root:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require
```

6. Restart `npm run dev`.
7. Deployed: Vercel → Project → Settings → Environment Variables → add `DATABASE_URL` for Production (and Preview if desired) → redeploy.

**Do not** prefix the variable with `NEXT_PUBLIC_`. It must remain server-only.

Without `DATABASE_URL`, the API returns 503 and the client uses local scores. That is expected.

---

## 3. Schema

`db/schema.sql`:

```sql
create table if not exists scores (
  id          bigserial primary key,
  name        varchar(16)  not null,
  score       bigint       not null check (score >= 0),
  wave        integer      not null check (wave >= 1),
  kills       integer      not null check (kills >= 0),
  created_at  timestamptz  not null default now()
);

create index if not exists scores_rank_idx
  on scores (score desc, created_at asc);
```

Optional operational queries:

```sql
-- Top 10
select name, score, wave, kills, created_at
from scores
order by score desc, created_at asc
limit 10;

-- Remove an abusive entry (manual moderation)
delete from scores where id = $1;
```

No user accounts, emails, or PII are stored. Names are public leaderboard nicknames.

---

## 4. API contract

### GET `/api/leaderboard?limit=10`

- `limit`: optional integer, 1–50, default 10.
- Success: `200`

```json
{
  "online": true,
  "entries": [
    {
      "name": "ACE",
      "score": 123456,
      "wave": 87,
      "kills": 4210,
      "createdAt": "2026-12-06T12:34:56.000Z"
    }
  ]
}
```

- DB unavailable: `503`

```json
{ "online": false, "error": "leaderboard_unavailable" }
```

### POST `/api/leaderboard`

Request body:

```json
{ "name": "ACE", "score": 123456, "wave": 87, "kills": 4210 }
```

Success: `200`

```json
{
  "online": true,
  "entry": {
    "name": "ACE",
    "score": 123456,
    "wave": 87,
    "kills": 4210,
    "createdAt": "..."
  },
  "rank": 4
}
```

Validation failure: `400` with a reason. DB/other failure: `503`/`500`. The client treats any failure as “saved locally”.

### Validation rules (server, mandatory)

- `name`: trim; 3–16 chars; allowed `[A-Za-z0-9 _-]`; no control chars/HTML; reject/strip otherwise. Render with React text (no `innerHTML`).
- `score`: integer, `1 <= score <= 1,000,000,000`.
- `wave`: integer, `1 <= wave <= 100000`.
- `kills`: integer, `0 <= kills <= 1e9`.
- `kills`/`wave`/`score` must be mutually plausible where cheap to check; don’t reject legitimate endless values.
- Reject non-JSON/oversized bodies; cap body size at 4 KB (implemented).
- Parameterized SQL only (never string-concatenate values).
- Best-effort rate limiting: 5 submissions / 1 minute per `x-forwarded-for` key in a warm instance; the in-memory key map is capped. Serverless instances do not share memory, so this is not a guarantee. A stricter option is a DB/IP table, not required for the demo.

### Ranking

Order by `score desc, created_at asc`. The response returns the current top 10 entries; no separate rank field is returned.

---

## 5. Client fallback behavior

- Always store completed runs in the **local top 10** (`localStorage`), regardless of online status. This is the offline leaderboard and an instant display cache.
- On submit:
  1. Store locally immediately.
  2. Try `POST /api/leaderboard` with a short timeout (e.g., 3 s).
  3. On success, mark the entry as synced and refresh the global board.
  4. On failure/timeout/503, show “Saved locally — online board unavailable” (non-blocking).
- On leaderboard view:
  1. Show local entries immediately.
  2. Try `GET /api/leaderboard`; merge/replace the global tab when available.
  3. Show an “offline/local” badge on failure.
- **Never block gameplay or run completion on the network.**

Local keys (namespaced, versioned):

```text
coreline.settings.v1     -> {muted, name, autoPause, autoWave}
coreline.leaderboard.v1  -> [{name, score, wave, kills, createdAt}]  // max 10
coreline.best.v1         -> {score, wave, kills}
coreline.best.v1     -> {score, wave, kills, date}
```

---

## 6. Security and honesty caveats

- **Client-authoritative scores.** A determined user can forge a POST. Server validation/rate limiting reduces trivial abuse but cannot prove a run. This is explicitly demo-grade and documented in the README.
- No authentication/authorization; anyone can submit a valid-shaped score.
- SQL injection is prevented via parameterized queries.
- XSS is prevented by rendering names as text, not HTML.
- Do not store secrets in client code; `DATABASE_URL` is server-only.
- Basic profanity/moderation is out of scope; manual SQL deletion is available.
- The leaderboard is optional; gameplay and all mechanics remain playable offline.

Future hardening (out of scope): signed run receipts, server-side replay/stat verification, accounts/OAuth, shared rate limiting (Upstash/Redis), moderation tooling.

---

## 7. Deployment checklist

- [ ] Neon project created; schema applied; connection string copied.
- [ ] `.env.local` has `DATABASE_URL`; local GET/POST tested.
- [ ] Vercel env var set for Production; redeploy.
- [ ] Deployed GET returns entries (or empty array) with `online: true`.
- [ ] Submit a real run from the deployed game; verify entry appears.
- [ ] Temporarily unset/break the DB env (or use a preview without DB) and verify the game still plays and the local fallback shows.
- [ ] Confirm no DB credentials are exposed in client bundles/network responses.
- [ ] Record the leaderboard in the demo video (global if configured; local fallback labeled honestly).

---

## 8. Local API testing

```bash
# GET
curl -s "http://localhost:3000/api/leaderboard?limit=10"

# POST
curl -s -X POST "http://localhost:3000/api/leaderboard" \
  -H "Content-Type: application/json" \
  -d '{"name":"ACE","score":12345,"wave":42,"kills":900}'
```

Expected without `DATABASE_URL`: 503/offline response; client still works locally.

---

## 9. Troubleshooting

| Symptom                      | Likely cause                                        | Fix                                                   |
| ---------------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| `online: false` / 503 in dev | `DATABASE_URL` missing/invalid                      | Add `.env.local`, restart dev                         |
| 503 in production only       | Vercel env var not set for the environment          | Add env to Production, redeploy                       |
| SSL/connection errors        | Wrong connection string / pooled vs direct mismatch | Copy the current Neon connection string; use SSL      |
| Table not found              | Schema not applied                                  | Run `db/schema.sql` in Neon SQL editor                |
| Scores not appearing         | Validation rejected / DB insert failed              | Check server logs; verify payload ranges/name         |
| Leaderboard slow             | Cold start/network                                  | Fetch has timeout; UI falls back; gameplay unaffected |
| Rankings look wrong          | Ordering/index                                      | Order score desc, created_at asc; verify query        |

---

## 10. Alternative providers

The schema and SQL are portable. To use Supabase, Railway, Vercel Postgres, or any Postgres:

- Replace the Neon driver/connection with the provider’s serverless-compatible client.
- Keep the same table/columns, parameterized queries, validation, and fallback behavior.
- Set the provider’s connection string as `DATABASE_URL` (or equivalent) in Vercel.

The game must still build and run with no database configured.
