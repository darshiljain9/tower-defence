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
  const url = process.env.DATABASE_URL;
  return url && url.length > 0 ? url : null;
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
