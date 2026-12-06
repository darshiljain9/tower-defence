export interface ScoreSubmission {
  name: string;
  score: number;
  wave: number;
  kills: number;
}

export type ValidationResult =
  { ok: true; value: ScoreSubmission } | { ok: false; error: string };

const NAME_RE = /^[A-Za-z0-9 _-]+$/;

/** Trim/collapse whitespace, enforce 3–16 chars and a safe character set. */
export function validateName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 16) return null;
  if (!NAME_RE.test(name)) return null;
  return name;
}

function integerInRange(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

export function validateSubmission(input: unknown): ValidationResult {
  if (typeof input !== "object" || input === null) {
    return { ok: false, error: "Invalid payload" };
  }
  const record = input as Record<string, unknown>;
  const name = validateName(record.name);
  if (!name) return { ok: false, error: "Name must be 3–16 safe characters" };
  if (!integerInRange(record.score, 1, 1_000_000_000)) {
    return { ok: false, error: "Score must be a positive integer" };
  }
  if (!integerInRange(record.wave, 1, 100_000)) {
    return { ok: false, error: "Wave must be a positive integer" };
  }
  if (!integerInRange(record.kills, 0, 1_000_000_000)) {
    return { ok: false, error: "Kills must be a non-negative integer" };
  }
  return {
    ok: true,
    value: {
      name,
      score: record.score,
      wave: record.wave,
      kills: record.kills,
    },
  };
}
