import { createRng } from "../game/rng";
import { Path } from "../game/path";
import { MAP, type GameMap, type MapPoint } from "./map";

const WIDTH = 1700;
const HEIGHT = 900;
const PAD_COUNT = 30;
const PAD_MARGIN = 64;
const MIN_PAD_DISTANCE = 68;
const MIN_PATH_DISTANCE = 56;

function distanceToPolyline(
  point: MapPoint,
  path: readonly MapPoint[],
): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(
        0,
        Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq),
      );
    }
    const x = a.x + t * dx;
    const y = a.y + t * dy;
    best = Math.min(best, Math.hypot(point.x - x, point.y - y));
  }
  return best;
}

function generatePath(rng: ReturnType<typeof createRng>): MapPoint[] {
  const turnCount = 4 + Math.floor(rng.next() * 3);
  const startY = 150 + Math.floor(rng.next() * 130);
  const path: MapPoint[] = [{ x: -60, y: startY }];

  for (let i = 1; i <= turnCount; i++) {
    const progress = i / turnCount;
    const x =
      -60 + 1740 * progress + (i < turnCount ? (rng.next() - 0.5) * 100 : 0);
    const low = 140 + Math.floor(rng.next() * 100);
    const high = 600 + Math.floor(rng.next() * 170);
    const y = i % 2 === 0 ? low : high;
    path.push({ x: Math.round(x), y: Math.round(y) });
  }

  path[path.length - 1] = { x: 1680, y: path[path.length - 1]!.y };
  return path;
}

function generatePads(
  rng: ReturnType<typeof createRng>,
  path: readonly MapPoint[],
): MapPoint[] {
  const pathObject = new Path(path, 8);
  const pads: MapPoint[] = [];

  const tryAdd = (x: number, y: number): void => {
    if (
      x < PAD_MARGIN ||
      x > WIDTH - PAD_MARGIN ||
      y < PAD_MARGIN ||
      y > HEIGHT - PAD_MARGIN
    ) {
      return;
    }
    if (distanceToPolyline({ x, y }, path) < MIN_PATH_DISTANCE) return;
    for (const pad of pads) {
      if (Math.hypot(pad.x - x, pad.y - y) < MIN_PAD_DISTANCE) return;
    }
    pads.push({ x: Math.round(x), y: Math.round(y) });
  };

  for (let attempt = 0; attempt < 5000 && pads.length < PAD_COUNT; attempt++) {
    const distance = 70 + rng.next() * Math.max(1, pathObject.length - 140);
    const point = pathObject.sampleAt(distance);
    const normal = pathObject.normalAt(distance);
    const side = rng.next() < 0.5 ? -1 : 1;
    const offset = 72 + rng.next() * 92;
    tryAdd(
      point.x + normal.x * offset * side,
      point.y + normal.y * offset * side,
    );
  }

  // Fallback: jittered grid candidates near the path, still respecting spacing.
  if (pads.length < PAD_COUNT) {
    for (
      let y = PAD_MARGIN;
      y <= HEIGHT - PAD_MARGIN && pads.length < PAD_COUNT;
      y += 54
    ) {
      for (
        let x = PAD_MARGIN;
        x <= WIDTH - PAD_MARGIN && pads.length < PAD_COUNT;
        x += 54
      ) {
        tryAdd(x + rng.next() * 14, y + rng.next() * 14);
      }
    }
  }

  return pads;
}

/** Deterministic generated battlefield for a given seed. */
export function generateMap(seed: number): GameMap {
  const rng = createRng(seed >>> 0);
  const path = generatePath(rng);
  return {
    width: WIDTH,
    height: HEIGHT,
    path,
    pads: generatePads(rng, path),
  };
}

/** Classic static map used by deterministic tests/screenshots. */
export function classicMap(): GameMap {
  return MAP;
}

export function createRandomMap(): GameMap {
  return generateMap((Math.random() * 0xffff_ffff) >>> 0);
}
