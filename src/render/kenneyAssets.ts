import type { TowerType } from "../data/towers";

export const KENNEY_BASE_PATH = "/assets/kenney-td";

export const KENNEY_TILE_IDS = [
  "020",
  "021",
  "022",
  "089",
  "090",
  "130",
  "131",
  "134",
  "136",
  "137",
  "180",
  "181",
  "182",
  "183",
  "203",
  "204",
  "205",
  "206",
  "226",
  "227",
  "228",
  "229",
  "245",
  "246",
  "247",
  "248",
  "249",
  "250",
  "251",
  "252",
  "268",
  "269",
  "270",
  "271",
  "272",
  "273",
  "274",
  "275",
  "291",
  "292",
  "293",
  "294",
  "295",
  "296",
  "297",
  "298",
] as const;

export type KenneyTileId = (typeof KENNEY_TILE_IDS)[number];

export function kenneyTileUrl(id: KenneyTileId): string {
  return `${KENNEY_BASE_PATH}/towerDefense_tile${id}.png`;
}

export interface TowerLevelVisual {
  baseTile: KenneyTileId;
  turretTile: KenneyTileId;
  tint: number;
  scale: number;
}

export interface TowerUiVisual {
  iconUrl: string;
  accentHex: string;
}

const LEVEL_BASES = ["181", "180", "180", "182", "183"] as const;

const LEVEL_SCALES = [0.92, 0.98, 1.04, 1.1, 1.16] as const;

export const TOWER_LEVEL_VISUALS: Record<
  TowerType,
  readonly TowerLevelVisual[]
> = {
  repeater: [
    {
      baseTile: LEVEL_BASES[0],
      turretTile: "226",
      tint: 0xffffff,
      scale: LEVEL_SCALES[0],
    },
    {
      baseTile: LEVEL_BASES[1],
      turretTile: "226",
      tint: 0xffe6ea,
      scale: LEVEL_SCALES[1],
    },
    {
      baseTile: LEVEL_BASES[2],
      turretTile: "203",
      tint: 0xffffff,
      scale: LEVEL_SCALES[2],
    },
    {
      baseTile: LEVEL_BASES[3],
      turretTile: "203",
      tint: 0xffd1d9,
      scale: LEVEL_SCALES[3],
    },
    {
      baseTile: LEVEL_BASES[4],
      turretTile: "203",
      tint: 0xff9aa9,
      scale: LEVEL_SCALES[4],
    },
  ],
  cannon: [
    {
      baseTile: LEVEL_BASES[0],
      turretTile: "249",
      tint: 0xffffff,
      scale: LEVEL_SCALES[0],
    },
    {
      baseTile: LEVEL_BASES[1],
      turretTile: "249",
      tint: 0xffe4c4,
      scale: LEVEL_SCALES[1],
    },
    {
      baseTile: LEVEL_BASES[2],
      turretTile: "249",
      tint: 0xffc680,
      scale: LEVEL_SCALES[2],
    },
    {
      baseTile: LEVEL_BASES[3],
      turretTile: "250",
      tint: 0xffffff,
      scale: LEVEL_SCALES[3],
    },
    {
      baseTile: LEVEL_BASES[4],
      turretTile: "250",
      tint: 0xffb366,
      scale: LEVEL_SCALES[4],
    },
  ],
  snow: [
    {
      baseTile: LEVEL_BASES[0],
      turretTile: "229",
      tint: 0x93dfff,
      scale: LEVEL_SCALES[0],
    },
    {
      baseTile: LEVEL_BASES[1],
      turretTile: "229",
      tint: 0x74d4ff,
      scale: LEVEL_SCALES[1],
    },
    {
      baseTile: LEVEL_BASES[2],
      turretTile: "228",
      tint: 0x8be0ff,
      scale: LEVEL_SCALES[2],
    },
    {
      baseTile: LEVEL_BASES[3],
      turretTile: "228",
      tint: 0x5ccbff,
      scale: LEVEL_SCALES[3],
    },
    {
      baseTile: LEVEL_BASES[4],
      turretTile: "227",
      tint: 0x4fc3ff,
      scale: LEVEL_SCALES[4],
    },
  ],
  laser: [
    {
      baseTile: LEVEL_BASES[0],
      turretTile: "228",
      tint: 0xcab3ff,
      scale: LEVEL_SCALES[0],
    },
    {
      baseTile: LEVEL_BASES[1],
      turretTile: "228",
      tint: 0xb794ff,
      scale: LEVEL_SCALES[1],
    },
    {
      baseTile: LEVEL_BASES[2],
      turretTile: "227",
      tint: 0xc09eff,
      scale: LEVEL_SCALES[2],
    },
    {
      baseTile: LEVEL_BASES[3],
      turretTile: "227",
      tint: 0xa678ff,
      scale: LEVEL_SCALES[3],
    },
    {
      baseTile: LEVEL_BASES[4],
      turretTile: "203",
      tint: 0xb788ff,
      scale: LEVEL_SCALES[4],
    },
  ],
  nuke: [
    {
      baseTile: LEVEL_BASES[0],
      turretTile: "206",
      tint: 0xffffff,
      scale: LEVEL_SCALES[0],
    },
    {
      baseTile: LEVEL_BASES[1],
      turretTile: "206",
      tint: 0xffdede,
      scale: LEVEL_SCALES[1],
    },
    {
      baseTile: LEVEL_BASES[2],
      turretTile: "205",
      tint: 0xffffff,
      scale: LEVEL_SCALES[2],
    },
    {
      baseTile: LEVEL_BASES[3],
      turretTile: "205",
      tint: 0xffd0d0,
      scale: LEVEL_SCALES[3],
    },
    {
      baseTile: LEVEL_BASES[4],
      turretTile: "204",
      tint: 0xffffff,
      scale: LEVEL_SCALES[4],
    },
  ],
};

export const TOWER_UI_VISUALS: Record<TowerType, TowerUiVisual> = {
  repeater: {
    iconUrl: kenneyTileUrl("203"),
    accentHex: "#d9485f",
  },
  cannon: {
    iconUrl: kenneyTileUrl("249"),
    accentHex: "#ed8b2f",
  },
  snow: {
    iconUrl: kenneyTileUrl("229"),
    accentHex: "#3b9cd9",
  },
  laser: {
    iconUrl: kenneyTileUrl("228"),
    accentHex: "#8b5cf6",
  },
  nuke: {
    iconUrl: kenneyTileUrl("206"),
    accentHex: "#1d2430",
  },
};
