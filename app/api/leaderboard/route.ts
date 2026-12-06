import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import { validateSubmission } from "../../../src/leaderboard/validate";

export const runtime = "nodejs";

interface ScoreRow {
  name: string;
  score: number | string;
  wave: number;
  kills: number;
  created_at: string | Date;
}

function toEntries(rows: ScoreRow[]) {
  return rows.map((row) => ({
    name: row.name,
    score: Number(row.score),
    wave: Number(row.wave),
    kills: Number(row.kills),
    createdAt: new Date(row.created_at).getTime(),
  }));
}

function databaseUrl(): string | null {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.NEON_DATABASE_URL,
  ];
  const direct = candidates.find((value) => value && value.length > 0);
  if (direct) return direct;

  const host = process.env.PGHOST ?? process.env.POSTGRES_HOST;
  const user = process.env.PGUSER ?? process.env.POSTGRES_USER;
  const password = process.env.PGPASSWORD ?? process.env.POSTGRES_PASSWORD;
  const database = process.env.PGDATABASE ?? process.env.POSTGRES_DATABASE;
  if (host && user && database) {
    const credentials = password
      ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}`
      : encodeURIComponent(user);
    return `postgresql://${credentials}@${host}/${database}?sslmode=require`;
  }
  return null;
}

let schemaReadyFor: string | null = null;

async function ensureSchema(sql: NeonQueryFunction<false, false>, url: string) {
  if (schemaReadyFor === url) return;
  await sql`
    create table if not exists scores (
      id bigserial primary key,
      name text not null,
      score bigint not null check (score >= 0),
      wave integer not null check (wave >= 1),
      kills integer not null check (kills >= 0),
      created_at timestamptz not null default now()
    )
  `;
  await sql`
    create index if not exists scores_rank_idx
      on scores (score desc, created_at asc)
  `;
  schemaReadyFor = url;
}

async function readTop(sql: NeonQueryFunction<false, false>, limit: number) {
  const rows = await sql`
    select name, score, wave, kills, created_at
    from scores
    order by score desc, created_at asc
    limit ${limit}
  `;
  return toEntries(rows as unknown as ScoreRow[]);
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 5;
const MAX_BODY_BYTES = 4096;
const rateHits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const hits = (rateHits.get(key) ?? []).filter(
    (t) => now - t < RATE_WINDOW_MS,
  );
  if (hits.length >= RATE_MAX) {
    rateHits.set(key, hits);
    return true;
  }
  hits.push(now);
  if (rateHits.size > 512) {
    const oldest = rateHits.keys().next().value;
    if (oldest !== undefined) rateHits.delete(oldest);
  }
  rateHits.set(key, hits);
  return false;
}

export async function GET(request: Request) {
  const url = databaseUrl();
  const parsed = Number(new URL(request.url).searchParams.get("limit") ?? "10");
  const limit = Number.isInteger(parsed)
    ? Math.max(1, Math.min(50, parsed))
    : 10;
  if (!url) {
    return NextResponse.json(
      { online: false, entries: [], error: "DATABASE_URL not configured" },
      { status: 503 },
    );
  }
  try {
    const sql = neon(url);
    await ensureSchema(sql, url);
    return NextResponse.json({
      online: true,
      entries: await readTop(sql, limit),
    });
  } catch {
    return NextResponse.json(
      { online: false, entries: [], error: "Leaderboard unavailable" },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many submissions" },
      { status: 429 },
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const validation = validateSubmission(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const url = databaseUrl();
  if (!url) {
    return NextResponse.json(
      { online: false, entries: [], error: "DATABASE_URL not configured" },
      { status: 503 },
    );
  }

  try {
    const sql = neon(url);
    await ensureSchema(sql, url);
    const value = validation.value;
    await sql`
      insert into scores (name, score, wave, kills)
      values (${value.name}, ${value.score}, ${value.wave}, ${value.kills})
    `;
    return NextResponse.json({ online: true, entries: await readTop(sql, 10) });
  } catch {
    return NextResponse.json(
      { online: false, entries: [], error: "Could not save score" },
      { status: 503 },
    );
  }
}
