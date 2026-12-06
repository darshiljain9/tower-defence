import type { GameMap, MapPoint } from "../data/map";
import { createRng } from "./rng";

export type SceneryKind = "tree" | "rock" | "crate" | "barrel";

export interface SceneryObject {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: SceneryKind;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitUntil: number;
}

const HP: Record<SceneryKind, number> = {
  tree: 90,
  rock: 180,
  crate: 60,
  barrel: 45,
};

function distanceToPath(point: MapPoint, path: readonly MapPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t =
      lengthSq === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq,
            ),
          );
    best = Math.min(
      best,
      Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)),
    );
  }
  return best;
}

/**
 * Destructible filler props. They stay clear of the path, existing pads, and
 * each other; a destroyed prop may open a new build spot.
 */
export function generateScenery(
  map: GameMap,
  seed: number,
  count = 26,
): SceneryObject[] {
  const rng = createRng(seed >>> 0);
  const objects: SceneryObject[] = [];
  const kinds: readonly SceneryKind[] = ["tree", "rock", "crate", "barrel"];
  const margin = 64;

  for (let attempt = 0; attempt < 5000 && objects.length < count; attempt++) {
    const x = margin + rng.next() * (map.width - margin * 2);
    const y = margin + rng.next() * (map.height - margin * 2);
    if (distanceToPath({ x, y }, map.path) < 54) continue;
    let nearPad = false;
    for (const pad of map.pads) {
      if (Math.hypot(pad.x - x, pad.y - y) < 48) {
        nearPad = true;
        break;
      }
    }
    if (nearPad) continue;
    let nearObject = false;
    for (const object of objects) {
      if (Math.hypot(object.x - x, object.y - y) < 48) {
        nearObject = true;
        break;
      }
    }
    if (nearObject) continue;

    const kind = kinds[Math.floor(rng.next() * kinds.length)] ?? "rock";
    const width = kind === "tree" ? 40 + rng.next() * 18 : 28 + rng.next() * 14;
    objects.push({
      id: objects.length,
      x,
      y,
      width,
      height: width,
      kind,
      hp: HP[kind],
      maxHp: HP[kind],
      alive: true,
      hitUntil: 0,
    });
  }

  return objects;
}
