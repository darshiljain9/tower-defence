/**
 * Uniform spatial hash over a fixed world rectangle.
 *
 * The grid is rebuilt every simulation tick: `clear()` is O(cells) and
 * `insert()` is O(1). Queries return entity ids from the covered cells; the
 * caller does the exact range/distance check against the SoA positions.
 */
export class SpatialHash {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly width: number;
  readonly height: number;

  private readonly cells: number[][];
  private readonly invCellSize: number;

  constructor(width: number, height: number, cellSize: number) {
    if (!Number.isFinite(width) || width <= 0) {
      throw new Error("SpatialHash: width must be a finite number > 0");
    }
    if (!Number.isFinite(height) || height <= 0) {
      throw new Error("SpatialHash: height must be a finite number > 0");
    }
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new Error("SpatialHash: cellSize must be a finite number > 0");
    }

    this.width = width;
    this.height = height;
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  get cellCount(): number {
    return this.cells.length;
  }

  clear(): void {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i]!.length = 0;
    }
  }

  insert(id: number, x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error("SpatialHash.insert: coordinates must be finite");
    }
    const col = this.toCol(x);
    const row = this.toRow(y);
    this.cells[row * this.cols + col]!.push(id);
  }

  queryRect(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    out: number[] = [],
  ): number[] {
    out.length = 0;
    if (maxX < minX || maxY < minY) return out;
    if (maxX < 0 || maxY < 0 || minX > this.width || minY > this.height) {
      return out;
    }

    const x0 = this.toCol(Math.max(0, minX));
    const x1 = this.toCol(Math.min(this.width, maxX));
    const y0 = this.toRow(Math.max(0, minY));
    const y1 = this.toRow(Math.min(this.height, maxY));

    for (let row = y0; row <= y1; row++) {
      const rowOffset = row * this.cols;
      for (let col = x0; col <= x1; col++) {
        const cell = this.cells[rowOffset + col]!;
        for (let i = 0; i < cell.length; i++) {
          out.push(cell[i]!);
        }
      }
    }
    return out;
  }

  private toCol(x: number): number {
    return Math.max(
      0,
      Math.min(this.cols - 1, Math.floor(x * this.invCellSize)),
    );
  }

  private toRow(y: number): number {
    return Math.max(
      0,
      Math.min(this.rows - 1, Math.floor(y * this.invCellSize)),
    );
  }
}
