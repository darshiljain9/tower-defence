export interface Point {
  x: number;
  y: number;
}

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  length: number;
  start: number;
  invLength: number;
}

/**
 * One fixed polyline for enemy movement.
 *
 * - `segmentLengths` / cumulative distances describe the curve.
 * - `lut` and `lutIndices` are a dense distance→(x, y) table for O(1) lookups
 *   in the hot movement loop. Simulation only needs the distance; rendering
 *   can use the same samples.
 */
export class Path {
  readonly points: Point[];
  readonly segmentLengths: number[];
  readonly cumulative: number[];
  readonly length: number;
  readonly lut: Point[];
  readonly lutIndices: number[];

  private readonly segments: Segment[];
  private readonly lutStep: number;

  constructor(points: readonly Point[], lutStep = 2) {
    if (points.length < 2) {
      throw new Error("Path: at least two points are required");
    }
    if (!Number.isFinite(lutStep) || lutStep <= 0) {
      throw new Error("Path: lutStep must be a finite number > 0");
    }

    this.points = points.map((p) => ({ x: p.x, y: p.y }));
    this.segments = [];
    this.segmentLengths = [];
    this.cumulative = [0];

    let total = 0;
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i]!;
      const b = this.points[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length <= 0) {
        throw new Error("Path: zero-length segment");
      }
      this.segments.push({
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        length,
        start: total,
        invLength: 1 / length,
      });
      this.segmentLengths.push(length);
      total += length;
      this.cumulative.push(total);
    }
    this.length = total;

    this.lutStep = lutStep;
    const sampleCount = Math.max(2, Math.ceil(total / lutStep) + 1);
    this.lut = new Array<Point>(sampleCount);
    this.lutIndices = new Array<number>(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      const d = Math.min(total, i * lutStep);
      const segmentIndex = this.segmentIndexAt(d);
      this.lutIndices[i] = segmentIndex;
      this.lut[i] = this.pointAtSegment(segmentIndex, d);
    }
  }

  private segmentIndexAt(distanceAlong: number): number {
    const d = Math.max(0, Math.min(this.length, distanceAlong));
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.segments[mid]!.start <= d) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private pointAtSegment(index: number, distanceAlong: number): Point {
    const segment = this.segments[index]!;
    const local = Math.max(
      0,
      Math.min(segment.length, distanceAlong - segment.start),
    );
    const t = local * segment.invLength;
    return {
      x: segment.ax + (segment.bx - segment.ax) * t,
      y: segment.ay + (segment.by - segment.ay) * t,
    };
  }

  positionAt(distanceAlong: number): Point {
    if (!Number.isFinite(distanceAlong)) {
      throw new Error("Path.positionAt: distance must be finite");
    }
    if (this.length === 0)
      return { x: this.points[0]!.x, y: this.points[0]!.y };
    const d = Math.max(0, Math.min(this.length, distanceAlong));
    return this.pointAtSegment(this.segmentIndexAt(d), d);
  }

  /**
   * Fast sampled lookup. `distanceAlong` is clamped; callers clamp once per
   * enemy and then read this table without binary search.
   */
  sampleAt(distanceAlong: number): Point {
    if (!Number.isFinite(distanceAlong)) {
      throw new Error("Path.sampleAt: distance must be finite");
    }
    const d = Math.max(0, Math.min(this.length, distanceAlong));
    const raw = d / this.lutStep;
    const i = Math.min(this.lut.length - 2, Math.floor(raw));
    const t = Math.max(0, Math.min(1, raw - i));
    const a = this.lut[i]!;
    const b = this.lut[i + 1]!;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
  }

  tangentAt(distanceAlong: number): Point {
    const segment = this.segments[this.segmentIndexAt(distanceAlong)]!;
    const x = (segment.bx - segment.ax) * segment.invLength;
    const y = (segment.by - segment.ay) * segment.invLength;
    return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
  }

  /** Unit normal (tangent rotated 90° clockwise in screen coordinates). */
  normalAt(distanceAlong: number): Point {
    const t = this.tangentAt(distanceAlong);
    const x = -t.y;
    return { x: x === 0 ? 0 : x, y: t.x };
  }

  isAtEnd(distanceAlong: number): boolean {
    return distanceAlong >= this.length;
  }
}
