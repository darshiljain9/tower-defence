export interface MapPoint {
  x: number;
  y: number;
}

export interface GameMap {
  width: number;
  height: number;
  path: readonly MapPoint[];
  pads: readonly MapPoint[];
}

/**
 * Single handcrafted map. The path enters from the left, winds through the
 * middle, and exits at the Core on the right. Pads are fixed build spots.
 */
export const MAP: GameMap = {
  width: 1700,
  height: 900,
  path: [
    { x: -60, y: 160 },
    { x: 300, y: 160 },
    { x: 300, y: 420 },
    { x: 1000, y: 420 },
    { x: 1000, y: 180 },
    { x: 1500, y: 180 },
    { x: 1500, y: 720 },
    { x: 1680, y: 720 },
  ],
  pads: [
    { x: 120, y: 70 },
    { x: 230, y: 70 },
    { x: 400, y: 300 },
    { x: 500, y: 300 },
    { x: 640, y: 330 },
    { x: 800, y: 330 },
    { x: 920, y: 300 },
    { x: 1100, y: 100 },
    { x: 1220, y: 100 },
    { x: 1380, y: 100 },
    { x: 1400, y: 300 },
    { x: 1350, y: 500 },
    { x: 1300, y: 620 },
    { x: 1100, y: 520 },
    { x: 900, y: 540 },
    { x: 700, y: 540 },
    { x: 500, y: 540 },
    { x: 300, y: 600 },
    { x: 180, y: 700 },
    { x: 400, y: 820 },
    { x: 700, y: 850 },
    { x: 900, y: 800 },
    { x: 1200, y: 850 },
    { x: 1450, y: 820 },
    { x: 1600, y: 600 },
    { x: 1600, y: 400 },
    { x: 1420, y: 300 },
    { x: 1050, y: 300 },
    { x: 980, y: 100 },
    { x: 650, y: 100 },
  ],
};
