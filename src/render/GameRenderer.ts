import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Texture,
} from "pixi.js";
import type { GameMap, MapPoint } from "../data/map";
import { getTowerStats, type TowerType } from "../data/towers";
import type { GameState, VisualEffect } from "../game/gameState";
import type { SceneryObject } from "../game/scenery";
import { clamp, lerp } from "../game/math";
import type { Tower } from "../game/towers";
import {
  KENNEY_TILE_IDS,
  TOWER_LEVEL_VISUALS,
  kenneyTileUrl,
  type KenneyTileId,
} from "./kenneyAssets";

const ENEMY_COLORS = [
  "#3c4657",
  "#00a878",
  "#ed8b2f",
  "#8b5cf6",
  "#d9485f",
  "#1d2430",
];
const TOWER_COLORS = ["#d9485f", "#ed8b2f", "#3b9cd9", "#8b5cf6", "#1d2430"];
const TOWER_ORDER: readonly TowerType[] = [
  "repeater",
  "cannon",
  "snow",
  "laser",
  "nuke",
];
const MIN_ZOOM = 0.9;
const MAX_ZOOM = 3;
const PAD_PICK_RADIUS = 28;
const EFFECT_POOL_INITIAL = 320;
const RECOIL_DURATION = 0.09;

const EFFECT_DURATION: Record<string, number> = {
  tracer: 0.12,
  shell: 0.2,
  snow: 0.2,
  nuke: 0.95,
  impact: 0.24,
  death: 0.35,
  blast: 0.5,
  leak: 0.45,
};

const SCENERY_PROPS: readonly {
  x: number;
  y: number;
  tile: KenneyTileId;
  size: number;
  rotation: number;
}[] = [
  { x: 95, y: 290, tile: "131", size: 44, rotation: 0.2 },
  { x: 145, y: 470, tile: "136", size: 38, rotation: -0.4 },
  { x: 185, y: 295, tile: "134", size: 42, rotation: 0.6 },
  { x: 485, y: 120, tile: "130", size: 52, rotation: 0.1 },
  { x: 560, y: 145, tile: "137", size: 36, rotation: 0.9 },
  { x: 760, y: 125, tile: "131", size: 42, rotation: -0.3 },
  { x: 785, y: 695, tile: "134", size: 46, rotation: 0.4 },
  { x: 1055, y: 695, tile: "130", size: 54, rotation: -0.2 },
  { x: 1125, y: 710, tile: "136", size: 38, rotation: 0.5 },
  { x: 1255, y: 310, tile: "131", size: 42, rotation: 1.1 },
  { x: 1215, y: 345, tile: "137", size: 34, rotation: -0.6 },
  { x: 530, y: 720, tile: "134", size: 42, rotation: 0.7 },
  { x: 1595, y: 105, tile: "130", size: 48, rotation: 0.3 },
];

function sceneryTile(object: SceneryObject): KenneyTileId {
  const lists: Record<SceneryObject["kind"], readonly KenneyTileId[]> = {
    tree: ["130", "131", "134", "136", "137"],
    rock: ["180", "181", "182", "183"],
    crate: ["268", "269"],
    barrel: ["245", "246", "247", "248"],
  };
  const list = lists[object.kind];
  return list[object.id % list.length] ?? "130";
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function drawEnemySprite(type: number): HTMLCanvasElement {
  const size = 48;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }
  const c = size / 2;
  ctx.fillStyle = ENEMY_COLORS[type] ?? ENEMY_COLORS[0] ?? "#3c4657";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  switch (type) {
    case 1:
      ctx.moveTo(c, 6);
      ctx.lineTo(41, 40);
      ctx.lineTo(7, 40);
      ctx.closePath();
      break;
    case 2:
      ctx.rect(9, 9, 30, 30);
      break;
    case 3:
      ctx.moveTo(c, 6);
      ctx.lineTo(42, c);
      ctx.lineTo(c, 42);
      ctx.lineTo(6, c);
      ctx.closePath();
      break;
    case 4:
      ctx.rect(c - 5, 8, 10, 32);
      ctx.rect(8, c - 5, 32, 10);
      break;
    case 5:
      ctx.moveTo(c, 5);
      ctx.lineTo(42, 14);
      ctx.lineTo(42, 34);
      ctx.lineTo(c, 43);
      ctx.lineTo(6, 34);
      ctx.lineTo(6, 14);
      ctx.closePath();
      break;
    default:
      ctx.arc(c, c, c - 5, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  return canvas;
}

function drawTowerSprite(typeIndex: number, level: number): HTMLCanvasElement {
  const size = 56;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }
  const color = TOWER_COLORS[typeIndex] ?? TOWER_COLORS[0] ?? "#d9485f";

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1d2430";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(8, 8, 40, 40, 8);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(28, 28);
  ctx.lineTo(28, 11);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(28, 28, 7, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < level; i++) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(15 + i * 6.5, 43, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function drawBackground(map: GameMap): HTMLCanvasElement {
  const canvas = makeCanvas(map.width, map.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }

  ctx.fillStyle = "#eef1f4";
  ctx.fillRect(0, 0, map.width, map.height);

  ctx.strokeStyle = "#dfe5eb";
  ctx.lineWidth = 1;
  for (let x = 0; x <= map.width; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, map.height);
    ctx.stroke();
  }
  for (let y = 0; y <= map.height; y += 100) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(map.width, y + 0.5);
    ctx.stroke();
  }

  ctx.strokeStyle = "#c9d2dc";
  ctx.lineWidth = 78;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < map.path.length; i++) {
    const p = map.path[i];
    if (!p) {
      continue;
    }
    if (i === 0) {
      ctx.moveTo(p.x, p.y);
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
  ctx.stroke();

  ctx.strokeStyle = "#d5dde6";
  ctx.lineWidth = 70;
  ctx.stroke();

  ctx.strokeStyle = "#bcc7d4";
  ctx.lineWidth = 2;
  ctx.setLineDash([16, 16]);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const pad of map.pads) {
    ctx.fillStyle = "#f7f9fb";
    ctx.strokeStyle = "#c9d1da";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pad.x, pad.y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#dfe5eb";
    ctx.beginPath();
    ctx.arc(pad.x, pad.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  const core = map.path[map.path.length - 1];
  if (core) {
    const coreX = clamp(core.x, 70, map.width - 70);
    const coreY = clamp(core.y, 64, map.height - 64);
    ctx.fillStyle = "#1d2430";
    ctx.strokeStyle = "#2f6fed";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(coreX - 60, coreY - 60, 120, 120, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 32px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CORE", coreX, coreY + 7);
  }

  return canvas;
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  a: MapPoint,
  b: MapPoint,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0) {
    return (px - a.x) * (px - a.x) + (py - a.y) * (py - a.y);
  }
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / lenSq, 0, 1);
  const cx = a.x + dx * t;
  const cy = a.y + dy * t;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function isClearOfMap(map: GameMap, x: number, y: number): boolean {
  for (let i = 0; i < map.path.length - 1; i++) {
    const a = map.path[i];
    const b = map.path[i + 1];
    if (a && b && pointToSegmentDistSq(x, y, a, b) < 92 * 92) {
      return false;
    }
  }
  for (const pad of map.pads) {
    const dx = x - pad.x;
    const dy = y - pad.y;
    if (dx * dx + dy * dy < 72 * 72) {
      return false;
    }
  }
  const core = map.path[map.path.length - 1];
  if (core) {
    const dx = x - core.x;
    const dy = y - core.y;
    if (dx * dx + dy * dy < 88 * 88) {
      return false;
    }
  }
  return true;
}

export class GameRenderer {
  static async create(
    canvas: HTMLCanvasElement,
    game: GameState,
    width: number,
    height: number,
  ): Promise<GameRenderer> {
    const renderer = new GameRenderer(canvas, game);
    await renderer.init(width, height);
    return renderer;
  }

  game: GameState;
  private readonly canvas: HTMLCanvasElement;
  private app: Application | null = null;
  private readonly world = new Container();
  private readonly sceneryLayer = new Container();
  private readonly rangeLayer = new Container();
  private readonly towerLayer = new Container();
  private readonly enemyShadowLayer = new Container();
  private readonly enemyLayer = new Container();
  private readonly enemyOverlayLayer = new Container();
  private readonly beamLayer = new Container();
  private readonly effectLayer = new Container();
  private readonly healthLayer = new Container();
  private readonly telegraphLayer = new Container();

  private readonly enemySprites: Sprite[] = [];
  private readonly enemyShadowSprites: Sprite[] = [];
  private readonly enemyTurretSprites: Sprite[] = [];
  private readonly towerBaseSprites: Sprite[] = [];
  private readonly towerTurretSprites: Sprite[] = [];
  private readonly padSprites: Sprite[] = [];
  private readonly fillerSprites: Sprite[] = [];
  private readonly effectSprites: Sprite[] = [];

  private enemyAngles = new Float32Array(0);
  private towerAngles = new Float32Array(0);
  private towerLastCooldown = new Float64Array(0);
  private towerRecoilUntil = new Float64Array(0);

  private readonly fallbackEnemyTextures: Texture[];
  private readonly fallbackTowerTextures: Map<TowerType, Texture[]>;
  private readonly kenneyTextures = new Map<KenneyTileId, Texture>();
  private kenneyReady = false;

  private readonly rangeGfx = new Graphics();
  private readonly towerLevelGfx = new Graphics();
  private readonly enemyAuraGfx = new Graphics();
  private readonly beamGfx = new Graphics();
  private readonly effectGfx = new Graphics();
  private readonly healthGfx = new Graphics();
  private readonly telegraphGfx = new Graphics();

  private backgroundSprite: Sprite | null = null;
  private backgroundMap: GameMap | null = null;

  private cssWidth = 1;
  private cssHeight = 1;
  private insetTop = 0;
  private insetBottom = 0;
  private insetLeft = 0;
  private insetRight = 0;
  private zoomValue = 1;
  private panX = 0;
  private panY = 0;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  private selectedPad: number | null = null;
  private hoverPad: number | null = null;
  private buildType: TowerType | null = null;

  constructor(canvas: HTMLCanvasElement, game: GameState) {
    this.canvas = canvas;
    this.game = game;
    this.fallbackEnemyTextures = Array.from({ length: 6 }, (_, i) =>
      Texture.from(drawEnemySprite(i)),
    );
    this.fallbackTowerTextures = new Map(
      TOWER_ORDER.map((type, i) => [
        type,
        [1, 2, 3, 4, 5].map((level) => Texture.from(drawTowerSprite(i, level))),
      ]),
    );
  }

  private async init(width: number, height: number): Promise<void> {
    this.cssWidth = Math.max(1, width);
    this.cssHeight = Math.max(1, height);
    const app = new Application();
    await app.init({
      canvas: this.canvas,
      width: this.cssWidth,
      height: this.cssHeight,
      background: "#eef1f4",
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: "webgl",
    });
    app.ticker.stop();
    this.app = app;

    await this.loadKenneyAssets();

    this.world.addChild(
      this.sceneryLayer,
      this.rangeLayer,
      this.towerLayer,
      this.enemyShadowLayer,
      this.enemyLayer,
      this.enemyOverlayLayer,
      this.beamLayer,
      this.effectLayer,
      this.healthLayer,
      this.telegraphLayer,
    );
    app.stage.addChild(this.world);
    this.rangeLayer.addChild(this.rangeGfx);
    this.towerLayer.addChild(this.towerLevelGfx);
    this.enemyLayer.addChild(this.enemyAuraGfx);
    this.beamLayer.addChild(this.beamGfx);
    this.effectLayer.addChild(this.effectGfx);
    this.healthLayer.addChild(this.healthGfx);
    this.telegraphLayer.addChild(this.telegraphGfx);

    this.ensureEffectPool(EFFECT_POOL_INITIAL);
    this.setGame(this.game);
    this.applyCamera();
  }

  private async loadKenneyAssets(): Promise<void> {
    try {
      const urls = KENNEY_TILE_IDS.map((id) => kenneyTileUrl(id));
      const loaded = await Assets.load<Texture>(urls);
      for (const id of KENNEY_TILE_IDS) {
        const tex = loaded[kenneyTileUrl(id)];
        if (tex) {
          this.kenneyTextures.set(id, tex);
        }
      }
      this.kenneyReady = this.kenneyTextures.size > 0;
    } catch {
      this.kenneyReady = false;
    }
  }

  private tileTexture(id: KenneyTileId): Texture | undefined {
    return this.kenneyTextures.get(id);
  }

  private ensureEffectPool(size: number): void {
    while (this.effectSprites.length < size) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.effectSprites.push(sprite);
      this.effectLayer.addChild(sprite);
    }
  }

  private nextEffectSprite(): Sprite {
    for (const sprite of this.effectSprites) {
      if (!sprite.visible) {
        return sprite;
      }
    }
    this.ensureEffectPool(this.effectSprites.length + 64);
    const added = this.effectSprites[this.effectSprites.length - 1];
    if (added) {
      return added;
    }
    const fallback = new Sprite();
    fallback.anchor.set(0.5);
    this.effectSprites.push(fallback);
    this.effectLayer.addChild(fallback);
    return fallback;
  }

  private rebuildScenery(map: GameMap): void {
    const removed = this.sceneryLayer.removeChildren();
    for (const child of removed) {
      child.destroy();
    }
    this.padSprites.length = 0;
    this.fillerSprites.length = 0;

    if (!this.kenneyReady) {
      return;
    }

    const propScale = 0.82;
    for (const prop of SCENERY_PROPS) {
      if (!isClearOfMap(map, prop.x, prop.y)) {
        continue;
      }
      const tex = this.tileTexture(prop.tile);
      if (!tex) {
        continue;
      }
      const sprite = new Sprite(tex);
      sprite.anchor.set(0.5);
      sprite.position.set(prop.x, prop.y);
      sprite.width = prop.size * propScale;
      sprite.height = prop.size * propScale;
      sprite.rotation = prop.rotation;
      sprite.alpha = 0.86;
      this.sceneryLayer.addChild(sprite);
    }

    const padTex = this.tileTexture("089");
    if (padTex) {
      for (const pad of map.pads) {
        const sprite = new Sprite(padTex);
        sprite.anchor.set(0.5);
        sprite.position.set(pad.x, pad.y);
        sprite.width = 48;
        sprite.height = 48;
        sprite.alpha = 0.52;
        this.padSprites.push(sprite);
        this.sceneryLayer.addChild(sprite);
      }
    }
    this.syncFillerSprites();
  }

  private syncFillerSprites(): void {
    const objects = this.game.scenery;
    while (this.fillerSprites.length < objects.length) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.fillerSprites.push(sprite);
      this.sceneryLayer.addChild(sprite);
    }
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i]!;
      const sprite = this.fillerSprites[i]!;
      const texture = this.tileTexture(sceneryTile(object));
      if (!texture || !this.kenneyReady) {
        sprite.visible = false;
        continue;
      }
      sprite.texture = texture;
      sprite.position.set(object.x, object.y);
      sprite.width = object.width;
      sprite.height = object.height;
      sprite.rotation = (object.id % 7) * 0.17;
      sprite.visible = object.alive;
      sprite.alpha = 0.9;
    }
  }

  private updateScenery(): void {
    const now = this.game.time;
    for (let i = 0; i < this.game.scenery.length; i++) {
      const object = this.game.scenery[i]!;
      const sprite = this.fillerSprites[i];
      if (!sprite) continue;
      sprite.visible = object.alive;
      if (!object.alive) continue;
      const flashing = object.hitUntil > now;
      sprite.alpha = flashing ? 0.72 : 0.9;
      sprite.scale.set(flashing ? 1.06 : 1, flashing ? 1.06 : 1);
    }
    // pad sprites are static, but newly destroyed scenery may open a pad.
    this.ensureTowerCapacity();
  }

  setGame(game: GameState): void {
    this.game = game;
    if (this.backgroundMap !== game.map) {
      this.backgroundSprite?.destroy();
      this.backgroundSprite = new Sprite(
        Texture.from(drawBackground(game.map)),
      );
      this.backgroundSprite.width = game.map.width;
      this.backgroundSprite.height = game.map.height;
      this.world.addChildAt(this.backgroundSprite, 0);
      this.backgroundMap = game.map;
      this.rebuildScenery(game.map);
    } else {
      this.rebuildScenery(game.map);
    }

    if (this.enemySprites.length !== game.enemies.capacity) {
      for (const sprite of this.enemySprites) {
        sprite.destroy();
      }
      for (const sprite of this.enemyShadowSprites) {
        sprite.destroy();
      }
      for (const sprite of this.enemyTurretSprites) {
        sprite.destroy();
      }
      this.enemySprites.length = 0;
      this.enemyShadowSprites.length = 0;
      this.enemyTurretSprites.length = 0;
      this.enemyAngles = new Float32Array(game.enemies.capacity);

      for (let i = 0; i < game.enemies.capacity; i++) {
        const shadow = new Sprite();
        shadow.anchor.set(0.5);
        shadow.visible = false;
        this.enemyShadowSprites.push(shadow);
        this.enemyShadowLayer.addChild(shadow);

        const sprite = new Sprite();
        sprite.anchor.set(0.5);
        sprite.visible = false;
        this.enemySprites.push(sprite);
        this.enemyLayer.addChild(sprite);

        const turret = new Sprite();
        turret.anchor.set(0.5);
        turret.visible = false;
        this.enemyTurretSprites.push(turret);
        this.enemyOverlayLayer.addChild(turret);
      }
    } else {
      this.enemyAngles.fill(0);
    }

    if (this.towerBaseSprites.length !== game.towers.padCount) {
      for (const sprite of this.towerBaseSprites) {
        sprite.destroy();
      }
      for (const sprite of this.towerTurretSprites) {
        sprite.destroy();
      }
      this.towerBaseSprites.length = 0;
      this.towerTurretSprites.length = 0;
      this.towerAngles = new Float32Array(game.towers.padCount);
      this.towerLastCooldown = new Float64Array(game.towers.padCount);
      this.towerRecoilUntil = new Float64Array(game.towers.padCount);

      for (let i = 0; i < game.towers.padCount; i++) {
        const base = new Sprite();
        base.anchor.set(0.5);
        base.visible = false;
        this.towerBaseSprites.push(base);
        this.towerLayer.addChild(base);

        const turret = new Sprite();
        turret.anchor.set(0.5);
        turret.visible = false;
        this.towerTurretSprites.push(turret);
        this.towerLayer.addChild(turret);
      }
      this.towerLayer.setChildIndex(
        this.towerLevelGfx,
        this.towerLayer.children.length - 1,
      );
    } else {
      this.towerAngles.fill(0);
      this.towerLastCooldown.fill(0);
      this.towerRecoilUntil.fill(0);
    }

    this.syncFillerSprites();
    this.selectedPad = null;
    this.hoverPad = null;
    this.buildType = null;
  }

  resize(width: number, height: number): void {
    this.cssWidth = Math.max(1, Math.floor(width));
    this.cssHeight = Math.max(1, Math.floor(height));
    this.app?.renderer.resize(this.cssWidth, this.cssHeight);
    this.applyCamera();
  }

  setViewInsets(top: number, bottom: number): void {
    this.insetTop = Math.max(0, top);
    this.insetBottom = Math.max(0, bottom);
    this.applyCamera();
  }

  setSelectedPad(index: number | null): void {
    this.selectedPad = index;
  }

  setHoverPad(index: number | null): void {
    this.hoverPad = index;
  }

  setBuildType(type: TowerType | null): void {
    this.buildType = type;
  }

  get zoom(): number {
    return this.zoomValue;
  }

  zoomAt(factor: number, screenX: number, screenY: number): void {
    const before = this.screenToWorld(screenX, screenY);
    this.zoomValue = clamp(this.zoomValue * factor, MIN_ZOOM, MAX_ZOOM);
    this.applyCamera();
    const after = this.worldToScreen(before.x, before.y);
    this.panX += screenX - after.x;
    this.panY += screenY - after.y;
    this.applyCamera();
  }

  panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.applyCamera();
  }

  resetCamera(): void {
    this.zoomValue = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyCamera();
  }

  screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: (screenX - this.offsetX) / this.scale,
      y: (screenY - this.offsetY) / this.scale,
    };
  }

  worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: worldX * this.scale + this.offsetX,
      y: worldY * this.scale + this.offsetY,
    };
  }

  pickPad(screenX: number, screenY: number): number | null {
    let best = -1;
    let bestDist = PAD_PICK_RADIUS;
    for (let i = 0; i < this.game.towers.padCount; i++) {
      const pad = this.game.towers.pads[i];
      if (!pad) {
        continue;
      }
      const p = this.worldToScreen(pad.x, pad.y);
      const dx = p.x - screenX;
      const dy = p.y - screenY;
      const dist = Math.hypot(dx, dy);
      if (dist <= bestDist) {
        best = i;
        bestDist = dist;
      }
    }
    return best < 0 ? null : best;
  }

  private applyCamera(): void {
    const map = this.game.map;
    const usableWidth = Math.max(
      1,
      this.cssWidth - this.insetLeft - this.insetRight,
    );
    const usableHeight = Math.max(
      1,
      this.cssHeight - this.insetTop - this.insetBottom,
    );
    const fit = Math.min(usableWidth / map.width, usableHeight / map.height);
    this.scale = fit * this.zoomValue;
    const scaledW = map.width * this.scale;
    const scaledH = map.height * this.scale;
    const centerX = this.insetLeft + (usableWidth - scaledW) / 2;
    const centerY = this.insetTop + (usableHeight - scaledH) / 2;

    let baseX: number;
    let baseY: number;
    if (scaledW <= usableWidth) {
      baseX = centerX;
      this.panX = 0;
    } else {
      baseX = clamp(
        centerX + this.panX,
        this.insetLeft + usableWidth - scaledW,
        this.insetLeft,
      );
      this.panX = baseX - centerX;
    }
    if (scaledH <= usableHeight) {
      baseY = centerY;
      this.panY = 0;
    } else {
      baseY = clamp(
        centerY + this.panY,
        this.insetTop + usableHeight - scaledH,
        this.insetTop,
      );
      this.panY = baseY - centerY;
    }
    this.offsetX = baseX;
    this.offsetY = baseY;
    this.world.scale.set(this.scale);
    this.world.position.set(this.offsetX, this.offsetY);
  }

  render(alpha: number): void {
    if (!this.app) {
      return;
    }
    this.applyCamera();

    const viewLeft = -this.offsetX / this.scale - 40;
    const viewTop = -this.offsetY / this.scale - 40;
    const viewRight = (this.cssWidth - this.offsetX) / this.scale + 40;
    const viewBottom = (this.cssHeight - this.offsetY) / this.scale + 40;

    this.updateEnemies(alpha, viewLeft, viewTop, viewRight, viewBottom);
    this.updateTowers(viewLeft, viewTop, viewRight, viewBottom);
    this.updateScenery();
    this.updateBeams();
    this.updateEffects();
    this.updateHealthBars(viewLeft, viewTop, viewRight, viewBottom);
    this.updateRangePreview();
    this.updateTelegraphs();

    this.app.renderer.render(this.app.stage);
  }

  private enemyTileForType(type: number): {
    tile: KenneyTileId;
    size: number;
    turretTile?: KenneyTileId;
    shadowTile?: KenneyTileId;
    tint: number;
  } {
    switch (type) {
      case 1:
        return { tile: "246", size: 60, tint: 0xffffff };
      case 2:
        return { tile: "268", turretTile: "291", size: 72, tint: 0xffffff };
      case 3:
        return { tile: "245", size: 60, tint: 0xffffff };
      case 4:
        return { tile: "248", size: 60, tint: 0xd8fff0 };
      case 5:
        return { tile: "271", shadowTile: "294", size: 110, tint: 0xffffff };
      default:
        return { tile: "270", shadowTile: "293", size: 68, tint: 0xffffff };
    }
  }

  private updateEnemies(
    alpha: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const enemies = this.game.enemies;
    const aura = this.enemyAuraGfx;
    aura.clear();
    const showAuras = enemies.activeCount <= 300;
    const now = this.game.time;

    for (let i = 0; i < enemies.capacity; i++) {
      const sprite = this.enemySprites[i];
      const shadow = this.enemyShadowSprites[i];
      const turret = this.enemyTurretSprites[i];
      if (!sprite || !shadow || !turret) {
        continue;
      }

      if (!enemies.active[i]) {
        sprite.visible = false;
        shadow.visible = false;
        turret.visible = false;
        continue;
      }

      const prevX = enemies.prevX[i] ?? 0;
      const prevY = enemies.prevY[i] ?? 0;
      const curX = enemies.x[i] ?? 0;
      const curY = enemies.y[i] ?? 0;
      const dx = curX - prevX;
      const dy = curY - prevY;
      if (dx * dx + dy * dy > 1e-5) {
        this.enemyAngles[i] = Math.atan2(dy, dx);
      }

      const x = lerp(prevX, curX, alpha);
      const y = lerp(prevY, curY, alpha);
      const visible = x >= left && x <= right && y >= top && y <= bottom;
      sprite.visible = visible;
      if (!visible) {
        shadow.visible = false;
        turret.visible = false;
        continue;
      }

      const type = enemies.type[i] ?? 0;
      const angle = this.enemyAngles[i] ?? 0;
      const slowed = (enemies.slowUntil[i] ?? 0) > now;

      if (!this.kenneyReady) {
        const size = type === 5 ? 36 : type === 2 ? 26 : type === 3 ? 22 : 19;
        sprite.texture =
          this.fallbackEnemyTextures[type] ??
          this.fallbackEnemyTextures[0] ??
          Texture.EMPTY;
        sprite.position.set(x, y);
        sprite.width = size;
        sprite.height = size;
        sprite.rotation = 0;
        sprite.tint = slowed ? 0x8be0ff : 0xffffff;
        shadow.visible = false;
        turret.visible = false;
        continue;
      }

      const spec = this.enemyTileForType(type);
      const isMiniSplitter = type === 3 && enemies.canSplit[i] === 0;
      const size = isMiniSplitter ? 42 : spec.size;
      const tex = this.tileTexture(spec.tile);
      sprite.texture =
        tex ??
        this.fallbackEnemyTextures[type] ??
        this.fallbackEnemyTextures[0] ??
        Texture.EMPTY;
      sprite.position.set(x, y);
      sprite.width = size;
      sprite.height = size;
      sprite.rotation = angle;
      sprite.tint = slowed ? 0x8be0ff : spec.tint;

      const shadowTex = spec.shadowTile
        ? this.tileTexture(spec.shadowTile)
        : undefined;
      if (shadowTex) {
        shadow.visible = true;
        shadow.texture = shadowTex;
        shadow.position.set(x + 5, y + 7);
        shadow.width = size * 0.92;
        shadow.height = size * 0.92;
        shadow.rotation = angle;
        shadow.alpha = 0.25;
      } else {
        shadow.visible = false;
      }

      const turretTex = spec.turretTile
        ? this.tileTexture(spec.turretTile)
        : undefined;
      if (turretTex) {
        turret.visible = true;
        turret.texture = turretTex;
        turret.position.set(x, y);
        turret.width = size;
        turret.height = size;
        turret.rotation = angle;
        turret.tint = slowed ? 0x8be0ff : 0xffffff;
      } else {
        turret.visible = false;
      }

      if (showAuras && type === 4) {
        aura.circle(x, y, 22).stroke({ width: 2, color: 0x00a878, alpha: 0.4 });
      }
    }
  }

  private resolveTowerAngle(tower: Tower, prevAngle: number): number {
    const enemies = this.game.enemies;
    if (tower.type === "laser") {
      const idx = tower.laserTargetIndex;
      if (
        idx >= 0 &&
        enemies.isActive(idx) &&
        enemies.generation[idx] === tower.laserTargetGeneration
      ) {
        const tx = enemies.x[idx] ?? tower.x;
        const ty = enemies.y[idx] ?? tower.y;
        return Math.atan2(ty - tower.y, tx - tower.x) + Math.PI / 2;
      }
      return prevAngle;
    }

    const idx = tower.targetIndex;
    if (
      idx >= 0 &&
      enemies.isActive(idx) &&
      enemies.generation[idx] === tower.targetGeneration
    ) {
      const tx = enemies.x[idx] ?? tower.x;
      const ty = enemies.y[idx] ?? tower.y;
      return Math.atan2(ty - tower.y, tx - tower.x) + Math.PI / 2;
    }
    return prevAngle;
  }

  private ensureTowerCapacity(): void {
    const padCount = this.game.towers.padCount;
    if (this.towerBaseSprites.length >= padCount) return;

    const padTex = this.tileTexture("089");
    for (let i = this.towerBaseSprites.length; i < padCount; i++) {
      const pad = this.game.towers.pads[i]!;
      if (padTex) {
        const padSprite = new Sprite(padTex);
        padSprite.anchor.set(0.5);
        padSprite.position.set(pad.x, pad.y);
        padSprite.width = 48;
        padSprite.height = 48;
        padSprite.alpha = 0.52;
        this.padSprites.push(padSprite);
        this.sceneryLayer.addChild(padSprite);
      }

      const base = new Sprite();
      base.anchor.set(0.5);
      base.visible = false;
      this.towerBaseSprites.push(base);
      this.towerLayer.addChild(base);

      const turret = new Sprite();
      turret.anchor.set(0.5);
      turret.visible = false;
      this.towerTurretSprites.push(turret);
      this.towerLayer.addChild(turret);
    }

    const angles = new Float32Array(padCount);
    angles.set(this.towerAngles);
    this.towerAngles = angles;
    const cooldowns = new Float64Array(padCount);
    cooldowns.set(this.towerLastCooldown);
    this.towerLastCooldown = cooldowns;
    const recoil = new Float64Array(padCount);
    recoil.set(this.towerRecoilUntil);
    this.towerRecoilUntil = recoil;
    this.towerLayer.setChildIndex(
      this.towerLevelGfx,
      this.towerLayer.children.length - 1,
    );
  }

  pickEnemy(
    screenX: number,
    screenY: number,
  ): { index: number; generation: number } | null {
    const enemies = this.game.enemies;
    let best: { index: number; generation: number } | null = null;
    let bestDistance = Infinity;
    for (let i = 0; i < enemies.capacity; i++) {
      if (!enemies.active[i]) continue;
      const p = this.worldToScreen(enemies.x[i]!, enemies.y[i]!);
      const type = enemies.type[i]!;
      const radius =
        Math.max(18, (type === 5 ? 48 : type === 2 ? 34 : 26) * this.scale) +
        10;
      const distance = Math.hypot(p.x - screenX, p.y - screenY);
      if (distance <= radius && distance < bestDistance) {
        best = { index: i, generation: enemies.generation[i]! };
        bestDistance = distance;
      }
    }
    return best;
  }

  pickScenery(screenX: number, screenY: number): number | null {
    for (const object of this.game.scenery) {
      if (!object.alive) continue;
      const p = this.worldToScreen(object.x, object.y);
      const radius = Math.max(16, (object.width * this.scale) / 2 + 8);
      if (Math.hypot(p.x - screenX, p.y - screenY) <= radius) {
        return object.id;
      }
    }
    return null;
  }

  private updateTowers(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    this.ensureTowerCapacity();
    const levelGfx = this.towerLevelGfx;
    levelGfx.clear();
    const now = this.game.time;

    for (let i = 0; i < this.game.towers.padCount; i++) {
      const baseSprite = this.towerBaseSprites[i];
      const turretSprite = this.towerTurretSprites[i];
      const padSprite = this.padSprites[i];
      if (!baseSprite || !turretSprite) {
        continue;
      }

      const tower = this.game.towers.towers[i];
      if (!tower) {
        baseSprite.visible = false;
        turretSprite.visible = false;
        if (padSprite) {
          padSprite.visible = true;
        }
        this.towerAngles[i] = 0;
        this.towerLastCooldown[i] = 0;
        this.towerRecoilUntil[i] = 0;
        continue;
      }

      if (padSprite) {
        padSprite.visible = false;
      }

      const visible =
        tower.x >= left &&
        tower.x <= right &&
        tower.y >= top &&
        tower.y <= bottom;
      if (!visible) {
        baseSprite.visible = false;
        turretSprite.visible = false;
        continue;
      }

      const angle = this.resolveTowerAngle(tower, this.towerAngles[i] ?? 0);
      this.towerAngles[i] = angle;

      if (tower.cooldownUntil > (this.towerLastCooldown[i] ?? 0)) {
        this.towerLastCooldown[i] = tower.cooldownUntil;
        this.towerRecoilUntil[i] = now + RECOIL_DURATION;
      }

      if (!this.kenneyReady) {
        baseSprite.visible = false;
        turretSprite.visible = true;
        turretSprite.texture =
          this.fallbackTowerTextures.get(tower.type)?.[tower.level - 1] ??
          this.fallbackTowerTextures.get(tower.type)?.[0] ??
          this.fallbackTowerTextures.get("repeater")?.[0] ??
          Texture.EMPTY;
        turretSprite.position.set(tower.x, tower.y);
        turretSprite.width = 72;
        turretSprite.height = 72;
        turretSprite.rotation = 0;
        turretSprite.tint = 0xffffff;
        continue;
      }

      const visuals = TOWER_LEVEL_VISUALS[tower.type];
      const levelSpec = visuals[tower.level - 1] ?? visuals[0];
      if (!levelSpec) {
        continue;
      }

      const baseTex = this.tileTexture(levelSpec.baseTile);
      const turretTex = this.tileTexture(levelSpec.turretTile);
      const baseSize = 80 * (0.94 + (tower.level - 1) * 0.03);
      const turretSize = 84 * levelSpec.scale;

      if (baseTex) {
        baseSprite.visible = true;
        baseSprite.texture = baseTex;
        baseSprite.position.set(tower.x, tower.y);
        baseSprite.width = baseSize;
        baseSprite.height = baseSize;
      } else {
        baseSprite.visible = false;
      }

      let recoilOffset = 0;
      const recoilRemaining = (this.towerRecoilUntil[i] ?? 0) - now;
      if (recoilRemaining > 0) {
        recoilOffset = 3 * (recoilRemaining / RECOIL_DURATION);
      }
      const rx = Math.sin(angle) * -recoilOffset;
      const ry = Math.cos(angle) * recoilOffset;

      if (turretTex) {
        turretSprite.visible = true;
        turretSprite.texture = turretTex;
        turretSprite.position.set(tower.x + rx, tower.y + ry);
        turretSprite.width = turretSize;
        turretSprite.height = turretSize;
        turretSprite.rotation = angle;
        turretSprite.tint = levelSpec.tint;
      } else {
        turretSprite.visible = false;
      }

      const accentColor =
        TOWER_COLORS[TOWER_ORDER.indexOf(tower.type)] ?? "#1d2430";
      const pipCount = tower.level;
      const startX = tower.x - ((pipCount - 1) * 5.5) / 2;
      for (let p = 0; p < pipCount; p++) {
        levelGfx
          .circle(startX + p * 5.5, tower.y + 18, 2.2)
          .fill(accentColor)
          .stroke({ width: 1, color: 0xffffff });
      }
    }
  }

  private updateHealthBars(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const g = this.healthGfx;
    g.clear();
    const enemies = this.game.enemies;
    if (enemies.activeCount > 400) {
      return;
    }

    for (let i = 0; i < enemies.capacity; i++) {
      if (!enemies.active[i]) {
        continue;
      }
      const hp = enemies.hp[i] ?? 0;
      const max = enemies.maxHp[i] ?? 1;
      if (hp >= max) {
        continue;
      }
      const x = enemies.x[i] ?? 0;
      const y = enemies.y[i] ?? 0;
      if (x < left || x > right || y < top || y > bottom) {
        continue;
      }

      const type = enemies.type[i] ?? 0;
      const width = type === 5 ? 80 : type === 2 ? 58 : 46;
      const bx = x - width / 2;
      const by = y - (type === 5 ? 60 : type === 2 ? 42 : 35);
      const ratio = clamp(hp / max, 0, 1);
      g.rect(bx, by, width, 3.5).fill({ color: 0x1d2430, alpha: 0.25 });
      g.rect(bx, by, width * ratio, 3.5).fill(
        ratio > 0.5 ? 0x00a878 : ratio > 0.25 ? 0xed8b2f : 0xd9485f,
      );
    }
  }

  private updateBeams(): void {
    const g = this.beamGfx;
    g.clear();
    const enemies = this.game.enemies;
    for (const tower of this.game.towers.towers) {
      if (!tower || tower.type !== "laser") {
        continue;
      }
      const index = tower.laserTargetIndex;
      if (index < 0 || !enemies.isActive(index)) {
        continue;
      }
      if (tower.laserTargetGeneration !== enemies.generation[index]) {
        continue;
      }
      const ex = enemies.x[index] ?? tower.x;
      const ey = enemies.y[index] ?? tower.y;
      const ramp = clamp(tower.laserRampSeconds / 2, 0, 1);
      const outerWidth = 5 + ramp * 3;

      g.moveTo(tower.x, tower.y)
        .lineTo(ex, ey)
        .stroke({ width: outerWidth, color: 0x8b5cf6, alpha: 0.35 });
      g.moveTo(tower.x, tower.y)
        .lineTo(ex, ey)
        .stroke({ width: 2 + ramp, color: 0xf3e8ff, alpha: 0.95 });
      g.circle(ex, ey, 4 + ramp * 3).fill({ color: 0xc084fc, alpha: 0.8 });
    }
  }

  private placeSpriteEffect(
    tile: KenneyTileId,
    x: number,
    y: number,
    size: number,
    rotation: number,
    alpha: number,
    tint = 0xffffff,
  ): void {
    const tex = this.tileTexture(tile);
    if (!tex) {
      return;
    }
    const sprite = this.nextEffectSprite();
    sprite.texture = tex;
    sprite.position.set(x, y);
    sprite.width = size;
    sprite.height = size;
    sprite.rotation = rotation;
    sprite.alpha = alpha;
    sprite.tint = tint;
    sprite.visible = true;
  }

  private renderKenneyEffect(
    effect: VisualEffect,
    progress: number,
    alpha: number,
  ): void {
    const g = this.effectGfx;
    const dx = effect.x2 - effect.x1;
    const dy = effect.y2 - effect.y1;
    const angle = Math.atan2(dy, dx);
    const spriteRot = angle + Math.PI / 2;
    const dist = Math.hypot(dx, dy);
    const muzzleDist = Math.min(16, dist * 0.4);
    const startX = effect.x1 + Math.cos(angle) * muzzleDist;
    const startY = effect.y1 + Math.sin(angle) * muzzleDist;

    if (effect.kind === "tracer") {
      const travel = Math.min(1, progress * 1.25);
      const bx = lerp(startX, effect.x2, travel);
      const by = lerp(startY, effect.y2, travel);

      g.moveTo(startX, startY)
        .lineTo(bx, by)
        .stroke({ width: 1.5, color: 0xf59e0b, alpha: 0.32 * alpha });
      this.placeSpriteEffect("297", bx, by, 18, spriteRot, alpha);

      if (progress < 0.45) {
        const flashAlpha = 1 - progress / 0.45;
        this.placeSpriteEffect(
          "295",
          startX,
          startY,
          13,
          spriteRot,
          flashAlpha,
        );
      }
    } else if (effect.kind === "shell" || effect.kind === "nuke") {
      const isNuke = effect.kind === "nuke" || effect.radius >= 6.5;
      if (isNuke) {
        const bx = lerp(effect.x1, effect.x2, progress);
        const by = lerp(effect.y1, effect.y2, progress);
        const arcScale = 1 + 0.45 * Math.sin(progress * Math.PI);
        const trailT = Math.max(0, progress - 0.08);
        this.placeSpriteEffect(
          "020",
          lerp(effect.x1, effect.x2, trailT),
          lerp(effect.y1, effect.y2, trailT),
          16 * arcScale,
          0,
          0.5 * alpha,
          0xd5dde6,
        );
        this.placeSpriteEffect(
          "252",
          bx,
          by,
          38 * arcScale,
          spriteRot,
          1,
          0xffffff,
        );
      } else {
        const travel = Math.min(1, progress * 1.15);
        const bx = lerp(startX, effect.x2, travel);
        const by = lerp(startY, effect.y2, travel);
        this.placeSpriteEffect("273", bx, by, 16, spriteRot, 0.95);
        if (progress < 0.45) {
          const flashAlpha = 1 - progress / 0.45;
          this.placeSpriteEffect(
            "296",
            startX,
            startY,
            17,
            spriteRot,
            flashAlpha,
          );
        }
      }
    } else if (effect.kind === "snow") {
      const travel = Math.min(1, progress * 1.15);
      const bx = lerp(startX, effect.x2, travel);
      const by = lerp(startY, effect.y2, travel);
      this.placeSpriteEffect("275", bx, by, 18, 0, 0.95, 0x7dd3fc);
      this.placeSpriteEffect(
        "020",
        effect.x2,
        effect.y2,
        (effect.radius + 14) * (0.6 + 0.55 * progress),
        progress,
        0.45 * alpha,
        0x7dd3fc,
      );
    } else if (effect.kind === "impact") {
      const isSnow = effect.radius === 14;
      const size = Math.max(14, effect.radius * 1.6) * (0.55 + 0.65 * progress);
      this.placeSpriteEffect(
        "298",
        effect.x2,
        effect.y2,
        size,
        progress * 0.9,
        0.9 * alpha,
        isSnow ? 0x7dd3fc : 0xffb347,
      );
      if (effect.radius >= 12) {
        g.circle(
          effect.x2,
          effect.y2,
          effect.radius * (0.35 + 0.65 * progress),
        ).stroke({
          width: 2,
          color: isSnow ? 0x3b9cd9 : 0xed8b2f,
          alpha: 0.55 * alpha,
        });
      }
    } else if (effect.kind === "death") {
      const size = effect.radius * 2 * (0.6 + 0.7 * progress);
      this.placeSpriteEffect(
        "022",
        effect.x2,
        effect.y2,
        size,
        progress * 0.7,
        alpha,
        0xff7849,
      );
      this.placeSpriteEffect(
        "021",
        effect.x2,
        effect.y2,
        size * 1.15,
        -progress,
        0.65 * alpha,
        0x3c4657,
      );
    } else if (effect.kind === "blast") {
      const size = effect.radius * (0.45 + 0.8 * progress);
      this.placeSpriteEffect(
        "022",
        effect.x2,
        effect.y2,
        size * 1.85,
        progress * 0.6,
        0.9 * alpha,
        0xff5a5f,
      );
      this.placeSpriteEffect(
        "296",
        effect.x2,
        effect.y2,
        size * 1.1,
        0,
        alpha,
        0xffffff,
      );
      g.circle(
        effect.x2,
        effect.y2,
        effect.radius * (0.35 + 0.65 * progress),
      ).stroke({
        width: 3,
        color: 0xd9485f,
        alpha: 0.75 * alpha,
      });
    } else if (effect.kind === "leak") {
      this.placeSpriteEffect(
        "022",
        effect.x2,
        effect.y2,
        38 * (0.6 + 0.7 * progress),
        progress,
        alpha,
        0xd9485f,
      );
      g.circle(effect.x2, effect.y2, effect.radius * (0.5 + progress)).stroke({
        width: 2,
        color: 0xd9485f,
        alpha: 0.8 * alpha,
      });
    }
  }

  private updateEffects(): void {
    const g = this.effectGfx;
    g.clear();
    for (const sprite of this.effectSprites) {
      sprite.visible = false;
    }

    const now = this.game.time;
    for (const effect of this.game.getEffects()) {
      const duration =
        effect.kind === "nuke"
          ? 0.95
          : effect.kind === "shell" && effect.radius >= 6.5
            ? 0.45
            : (EFFECT_DURATION[effect.kind] ?? 0.3);
      const remaining = effect.until - now;
      if (remaining <= 0) {
        continue;
      }
      const progress = 1 - Math.min(1, remaining / duration);
      const alpha = Math.max(0, Math.min(1, remaining / duration));

      if (this.kenneyReady) {
        this.renderKenneyEffect(effect, progress, alpha);
        continue;
      }

      if (
        effect.kind === "tracer" ||
        effect.kind === "shell" ||
        effect.kind === "nuke"
      ) {
        const color = effect.kind === "tracer" ? 0x1d2430 : 0xed8b2f;
        g.moveTo(effect.x1, effect.y1)
          .lineTo(effect.x2, effect.y2)
          .stroke({
            width: effect.kind === "tracer" ? 2 : 3.5,
            color,
            alpha: 0.55 + 0.45 * alpha,
          });
        g.circle(effect.x1, effect.y1, effect.kind === "tracer" ? 3 : 4).fill({
          color,
          alpha: 0.8,
        });
        g.circle(effect.x2, effect.y2, effect.radius).fill({
          color: 0xffffff,
          alpha: 0.9,
        });
      } else if (effect.kind === "snow") {
        g.moveTo(effect.x1, effect.y1)
          .lineTo(effect.x2, effect.y2)
          .stroke({ width: 2.5, color: 0x3b9cd9, alpha: 0.8 });
        g.circle(effect.x2, effect.y2, effect.radius + 4).fill({
          color: 0x3b9cd9,
          alpha: 0.4 * alpha,
        });
      } else if (effect.kind === "impact") {
        const radius = effect.radius * (0.35 + 0.65 * progress);
        g.circle(effect.x2, effect.y2, radius)
          .fill({ color: 0xed8b2f, alpha: 0.22 * alpha })
          .stroke({
            width: 2,
            color: 0xed8b2f,
            alpha: 0.75 * alpha,
          });
      } else if (effect.kind === "death") {
        const radius = effect.radius * (0.5 + 0.7 * progress);
        g.circle(effect.x2, effect.y2, radius)
          .fill({ color: 0x1d2430, alpha: 0.18 * alpha })
          .stroke({
            width: 2,
            color: 0xd9485f,
            alpha: 0.65 * alpha,
          });
      } else if (effect.kind === "blast") {
        const radius = effect.radius * (0.35 + 0.65 * progress);
        g.circle(effect.x2, effect.y2, radius)
          .fill({ color: 0xd9485f, alpha: 0.22 * alpha })
          .stroke({
            width: 3,
            color: 0xd9485f,
            alpha: 0.85 * alpha,
          });
      } else if (effect.kind === "leak") {
        g.circle(effect.x2, effect.y2, effect.radius * (0.5 + progress))
          .fill({ color: 0xd9485f, alpha: 0.22 * alpha })
          .stroke({
            width: 2,
            color: 0xd9485f,
            alpha: 0.8 * alpha,
          });
      }
    }
  }

  private updateRangePreview(): void {
    const g = this.rangeGfx;
    g.clear();

    const focused = this.game.getFocusedScenery();
    if (focused) {
      g.circle(focused.x, focused.y, focused.width * 0.72).stroke({
        width: 3,
        color: 0xed8b2f,
        alpha: 0.9,
      });
      g.circle(focused.x, focused.y, focused.width * 0.45).stroke({
        width: 1.5,
        color: 0xffffff,
        alpha: 0.75,
      });
    }
    const focusedEnemy = this.game.getFocusedEnemy();
    if (focusedEnemy && this.game.enemies.alive(focusedEnemy)) {
      const ex = this.game.enemies.x[focusedEnemy.index] ?? 0;
      const ey = this.game.enemies.y[focusedEnemy.index] ?? 0;
      g.circle(ex, ey, 30).stroke({
        width: 3,
        color: 0xed8b2f,
        alpha: 0.9,
      });
    }

    const padIndex = this.hoverPad ?? this.selectedPad;
    if (padIndex === null) {
      return;
    }
    const pad = this.game.towers.pads[padIndex];
    if (!pad) {
      return;
    }
    const tower = this.game.towers.towers[padIndex];

    let range = 0;
    if (tower) {
      range = getTowerStats(tower.type, tower.level).range;
    } else if (this.buildType) {
      range = getTowerStats(this.buildType, 1).range;
    }
    if (range <= 0) {
      return;
    }

    g.circle(pad.x, pad.y, range)
      .fill({ color: 0x2f6fed, alpha: 0.06 })
      .stroke({ width: 2, color: 0x2f6fed, alpha: 0.55 });
    g.circle(pad.x, pad.y, 20).stroke({
      width: 2,
      color: 0x2f6fed,
      alpha: 0.9,
    });
  }

  private updateTelegraphs(): void {
    const g = this.telegraphGfx;
    g.clear();
    for (const strike of this.game.getTelegraphs()) {
      g.circle(strike.x, strike.y, strike.radius)
        .fill({ color: 0xd9485f, alpha: 0.12 })
        .stroke({ width: 2, color: 0xd9485f, alpha: 0.8 });
      g.circle(strike.x, strike.y, 8).fill({ color: 0xd9485f, alpha: 0.8 });
    }
  }

  destroy(): void {
    this.app?.destroy(true, { children: true });
    this.app = null;
  }
}
