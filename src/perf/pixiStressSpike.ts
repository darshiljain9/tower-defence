import { Application, Container, Sprite, Texture } from "pixi.js";
import type { StressSpikeConfig, StressSpikeCounts } from "./stressSpike";

const ENEMY_CAP = 6000;
const TOWER_CAP = 128;
const PROJECTILE_CAP = 1500;
const WORLD_W = 2000;
const WORLD_H = 1200;
const TAU = Math.PI * 2;
const ENEMY_SIZE = 18;
const TOWER_SIZE = 28;
const PROJECTILE_SIZE = 6;
const MAX_ZOOM = 3;
const MIN_ZOOM = 0.7;
const CULL_MARGIN = 48;

const ENEMY_COLORS = ["#3c4657", "#00a878", "#ed8b2f", "#8b5cf6", "#d9485f"];
const TOWER_COLORS = ["#d9485f", "#ed8b2f", "#3b9cd9", "#8b5cf6", "#1d2430"];
const PROJECTILE_COLORS = ["#1d2430", "#2f6fed"];

export interface PixiStressState {
  counts: StressSpikeCounts;
  culling: boolean;
  zoom: number;
  visible: StressSpikeCounts;
  renderer: "webgl";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function spriteCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    draw(ctx);
  }
  return canvas;
}

function enemyTexture(type: number): Texture {
  return Texture.from(
    spriteCanvas(48, (ctx) => {
      const c = 24;
      ctx.fillStyle = ENEMY_COLORS[type] ?? ENEMY_COLORS[0];
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      switch (type) {
        case 1:
          ctx.moveTo(c, 6);
          ctx.lineTo(42, 40);
          ctx.lineTo(6, 40);
          ctx.closePath();
          break;
        case 2:
          ctx.rect(8, 8, 32, 32);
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
        default:
          ctx.arc(c, c, c - 5, 0, TAU);
      }
      ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.stroke();
    }),
  );
}

function towerTexture(type: number): Texture {
  return Texture.from(
    spriteCanvas(48, (ctx) => {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1d2430";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(6, 6, 36, 36, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = TOWER_COLORS[type] ?? TOWER_COLORS[0];
      ctx.beginPath();
      ctx.arc(24, 24, 7, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = TOWER_COLORS[type] ?? TOWER_COLORS[0];
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(24, 24);
      ctx.lineTo(24, 7);
      ctx.stroke();
    }),
  );
}

function projectileTexture(type: number): Texture {
  return Texture.from(
    spriteCanvas(24, (ctx) => {
      ctx.fillStyle = PROJECTILE_COLORS[type] ?? PROJECTILE_COLORS[0];
      ctx.beginPath();
      ctx.arc(12, 12, type === 0 ? 7 : 5.5, 0, TAU);
      ctx.fill();
    }),
  );
}

function backgroundTexture(): Texture {
  const canvas = spriteCanvas(1, () => {});
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#eef1f4";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.strokeStyle = "#dfe5eb";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD_W; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, WORLD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_H; y += 100) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(WORLD_W, y + 0.5);
      ctx.stroke();
    }

    ctx.strokeStyle = "#d7dee6";
    ctx.lineWidth = 96;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-50, 250);
    ctx.bezierCurveTo(450, 80, 520, 620, 980, 560);
    ctx.bezierCurveTo(1400, 500, 1420, 1010, 1890, 930);
    ctx.stroke();

    ctx.fillStyle = "#1d2430";
    ctx.beginPath();
    ctx.roundRect(1840, 830, 110, 110, 12);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("CORE", 1862, 893);

    for (let i = 0; i < 24; i++) {
      const padX = 260 + (i % 8) * 210;
      const padY = 160 + Math.floor(i / 8) * 330;
      ctx.fillStyle = "#f7f9fb";
      ctx.strokeStyle = "#c9d1da";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(padX, padY, 15, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  return Texture.from(canvas);
}

export class PixiStressSpike {
  static async create(
    canvas: HTMLCanvasElement,
    config: StressSpikeConfig,
    cssWidth: number,
    cssHeight: number,
  ): Promise<PixiStressSpike> {
    const engine = new PixiStressSpike(canvas, config);
    await engine.init(cssWidth, cssHeight);
    return engine;
  }

  private readonly canvas: HTMLCanvasElement;
  private app: Application | null = null;
  private readonly world = new Container();
  private readonly towerLayer = new Container();
  private readonly enemyLayer = new Container();
  private readonly projectileLayer = new Container();
  private readonly backgroundLayer = new Container();

  private readonly enemyTextures: Texture[];
  private readonly towerTextures: Texture[];
  private readonly projectileTextures: Texture[];

  private readonly enemySprites: Sprite[] = [];
  private readonly towerSprites: Sprite[] = [];
  private readonly projectileSprites: Sprite[] = [];

  private zoomValue = 1;
  private culling = true;
  private cssWidth = 1;
  private cssHeight = 1;

  private readonly enemyX = new Float32Array(ENEMY_CAP);
  private readonly enemyY = new Float32Array(ENEMY_CAP);
  private readonly enemyPrevX = new Float32Array(ENEMY_CAP);
  private readonly enemyPrevY = new Float32Array(ENEMY_CAP);
  private readonly enemyVX = new Float32Array(ENEMY_CAP);
  private readonly enemyVY = new Float32Array(ENEMY_CAP);
  private readonly enemyType = new Uint8Array(ENEMY_CAP);
  private readonly enemyActive = new Uint8Array(ENEMY_CAP);
  private enemyCount = 0;

  private readonly towerX = new Float32Array(TOWER_CAP);
  private readonly towerY = new Float32Array(TOWER_CAP);
  private readonly towerType = new Uint8Array(TOWER_CAP);
  private towerCount = 0;

  private readonly projectileX = new Float32Array(PROJECTILE_CAP);
  private readonly projectileY = new Float32Array(PROJECTILE_CAP);
  private readonly projectilePrevX = new Float32Array(PROJECTILE_CAP);
  private readonly projectilePrevY = new Float32Array(PROJECTILE_CAP);
  private readonly projectileVX = new Float32Array(PROJECTILE_CAP);
  private readonly projectileVY = new Float32Array(PROJECTILE_CAP);
  private readonly projectileType = new Uint8Array(PROJECTILE_CAP);
  private readonly projectileActive = new Uint8Array(PROJECTILE_CAP);
  private projectileCount = 0;

  private visibleEnemies = 0;
  private visibleTowers = 0;
  private visibleProjectiles = 0;

  private rng = makeRng(0xc0ffee);

  constructor(canvas: HTMLCanvasElement, config: StressSpikeConfig) {
    this.canvas = canvas;
    this.enemyTextures = ENEMY_COLORS.map((_, i) => enemyTexture(i));
    this.towerTextures = TOWER_COLORS.map((_, i) => towerTexture(i));
    this.projectileTextures = PROJECTILE_COLORS.map((_, i) =>
      projectileTexture(i),
    );
    this.zoomValue = clamp(config.zoom ?? 1, MIN_ZOOM, MAX_ZOOM);
    this.culling = config.culling ?? true;
    this.setCounts(config);
  }

  private async init(cssWidth: number, cssHeight: number): Promise<void> {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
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

    this.world.addChild(this.backgroundLayer);
    this.world.addChild(this.towerLayer);
    this.world.addChild(this.enemyLayer);
    this.world.addChild(this.projectileLayer);
    app.stage.addChild(this.world);

    const bg = new Sprite(backgroundTexture());
    bg.width = WORLD_W;
    bg.height = WORLD_H;
    this.backgroundLayer.addChild(bg);

    for (let i = 0; i < ENEMY_CAP; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.width = ENEMY_SIZE;
      sprite.height = ENEMY_SIZE;
      sprite.visible = false;
      this.enemySprites.push(sprite);
      this.enemyLayer.addChild(sprite);
    }
    for (let i = 0; i < TOWER_CAP; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.width = TOWER_SIZE;
      sprite.height = TOWER_SIZE;
      sprite.visible = false;
      this.towerSprites.push(sprite);
      this.towerLayer.addChild(sprite);
    }
    for (let i = 0; i < PROJECTILE_CAP; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.width = PROJECTILE_SIZE;
      sprite.height = PROJECTILE_SIZE;
      sprite.visible = false;
      this.projectileSprites.push(sprite);
      this.projectileLayer.addChild(sprite);
    }

    this.resetEntities();
    this.applyCamera();
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.cssWidth = Math.max(1, Math.floor(cssWidth));
    this.cssHeight = Math.max(1, Math.floor(cssHeight));
    if (this.app) {
      this.app.renderer.resize(this.cssWidth, this.cssHeight);
      this.applyCamera();
    }
  }

  private applyCamera(): void {
    const scale =
      Math.min(this.cssWidth / WORLD_W, this.cssHeight / WORLD_H) *
      this.zoomValue;
    this.world.scale.set(scale);
    this.world.position.set(
      (this.cssWidth - WORLD_W * scale) / 2,
      (this.cssHeight - WORLD_H * scale) / 2,
    );
  }

  setCounts(config: StressSpikeConfig): void {
    if (config.enemies !== undefined) {
      this.enemyCount = clamp(Math.floor(config.enemies), 0, ENEMY_CAP);
    }
    if (config.towers !== undefined) {
      this.towerCount = clamp(Math.floor(config.towers), 0, TOWER_CAP);
    }
    if (config.projectiles !== undefined) {
      this.projectileCount = clamp(
        Math.floor(config.projectiles),
        0,
        PROJECTILE_CAP,
      );
    }
    if (this.app) {
      this.resetEntities();
    }
  }

  setCulling(culling: boolean): void {
    this.culling = culling;
  }

  setZoom(zoom: number): void {
    this.zoomValue = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    if (this.app) {
      this.applyCamera();
    }
  }

  getState(): PixiStressState {
    return {
      counts: {
        enemies: this.enemyCount,
        towers: this.towerCount,
        projectiles: this.projectileCount,
      },
      culling: this.culling,
      zoom: this.zoomValue,
      visible: {
        enemies: this.visibleEnemies,
        towers: this.visibleTowers,
        projectiles: this.visibleProjectiles,
      },
      renderer: "webgl",
    };
  }

  private resetEntities(): void {
    this.rng = makeRng(0xc0ffee ^ (this.enemyCount * 2654435761));

    for (let i = 0; i < ENEMY_CAP; i++) {
      this.enemyActive[i] = 0;
      this.enemySprites[i].visible = false;
    }
    for (let i = 0; i < this.enemyCount; i++) {
      const x = 80 + this.rng() * (WORLD_W - 160);
      const y = 80 + this.rng() * (WORLD_H - 160);
      const angle = this.rng() * TAU;
      const speed = 45 + this.rng() * 95;
      this.enemyX[i] = x;
      this.enemyY[i] = y;
      this.enemyPrevX[i] = x;
      this.enemyPrevY[i] = y;
      this.enemyVX[i] = Math.cos(angle) * speed;
      this.enemyVY[i] = Math.sin(angle) * speed;
      this.enemyType[i] = i % ENEMY_COLORS.length;
      this.enemyActive[i] = 1;
      const sprite = this.enemySprites[i];
      sprite.texture = this.enemyTextures[this.enemyType[i]];
      sprite.position.set(x, y);
      sprite.visible = true;
    }

    for (let i = 0; i < TOWER_CAP; i++) {
      this.towerSprites[i].visible = false;
    }
    for (let i = 0; i < this.towerCount; i++) {
      this.towerX[i] = 100 + this.rng() * (WORLD_W - 200);
      this.towerY[i] = 100 + this.rng() * (WORLD_H - 200);
      this.towerType[i] = i % TOWER_COLORS.length;
      const sprite = this.towerSprites[i];
      sprite.texture = this.towerTextures[this.towerType[i]];
      sprite.position.set(this.towerX[i], this.towerY[i]);
      sprite.visible = true;
    }

    for (let i = 0; i < PROJECTILE_CAP; i++) {
      this.projectileActive[i] = 0;
      this.projectileSprites[i].visible = false;
    }
    for (let i = 0; i < this.projectileCount; i++) {
      this.spawnProjectile(i);
      this.projectileSprites[i].texture =
        this.projectileTextures[this.projectileType[i]];
    }
  }

  private spawnProjectile(i: number): void {
    const x = 40 + this.rng() * (WORLD_W - 80);
    const y = 40 + this.rng() * (WORLD_H - 80);
    const angle = this.rng() * TAU;
    const speed = 260 + this.rng() * 420;
    this.projectileX[i] = x;
    this.projectileY[i] = y;
    this.projectilePrevX[i] = x;
    this.projectilePrevY[i] = y;
    this.projectileVX[i] = Math.cos(angle) * speed;
    this.projectileVY[i] = Math.sin(angle) * speed;
    this.projectileType[i] = i % PROJECTILE_COLORS.length;
    this.projectileActive[i] = 1;
    const sprite = this.projectileSprites[i];
    sprite.position.set(x, y);
    sprite.visible = true;
  }

  step(dt: number): void {
    for (let i = 0; i < this.enemyCount; i++) {
      if (!this.enemyActive[i]) {
        continue;
      }
      this.enemyPrevX[i] = this.enemyX[i];
      this.enemyPrevY[i] = this.enemyY[i];
      let x = this.enemyX[i] + this.enemyVX[i] * dt;
      let y = this.enemyY[i] + this.enemyVY[i] * dt;
      const r = ENEMY_SIZE / 2;
      if (x < r) {
        x = r;
        this.enemyVX[i] = Math.abs(this.enemyVX[i]);
      } else if (x > WORLD_W - r) {
        x = WORLD_W - r;
        this.enemyVX[i] = -Math.abs(this.enemyVX[i]);
      }
      if (y < r) {
        y = r;
        this.enemyVY[i] = Math.abs(this.enemyVY[i]);
      } else if (y > WORLD_H - r) {
        y = WORLD_H - r;
        this.enemyVY[i] = -Math.abs(this.enemyVY[i]);
      }
      this.enemyX[i] = x;
      this.enemyY[i] = y;
    }

    for (let i = 0; i < this.projectileCount; i++) {
      if (!this.projectileActive[i]) {
        continue;
      }
      this.projectilePrevX[i] = this.projectileX[i];
      this.projectilePrevY[i] = this.projectileY[i];
      const x = this.projectileX[i] + this.projectileVX[i] * dt;
      const y = this.projectileY[i] + this.projectileVY[i] * dt;
      if (x < 0 || x > WORLD_W || y < 0 || y > WORLD_H) {
        this.spawnProjectile(i);
        this.projectileSprites[i].texture =
          this.projectileTextures[this.projectileType[i]];
        continue;
      }
      this.projectileX[i] = x;
      this.projectileY[i] = y;
    }
  }

  render(alpha: number): void {
    if (!this.app) {
      return;
    }
    const scale =
      Math.min(this.cssWidth / WORLD_W, this.cssHeight / WORLD_H) *
      this.zoomValue;
    const offsetX = (this.cssWidth - WORLD_W * scale) / 2;
    const offsetY = (this.cssHeight - WORLD_H * scale) / 2;
    const left = -offsetX / scale - CULL_MARGIN;
    const top = -offsetY / scale - CULL_MARGIN;
    const right = (this.cssWidth - offsetX) / scale + CULL_MARGIN;
    const bottom = (this.cssHeight - offsetY) / scale + CULL_MARGIN;

    this.visibleEnemies = 0;
    for (let i = 0; i < this.enemyCount; i++) {
      const sprite = this.enemySprites[i];
      if (!this.enemyActive[i]) {
        sprite.visible = false;
        continue;
      }
      const x =
        this.enemyPrevX[i] + (this.enemyX[i] - this.enemyPrevX[i]) * alpha;
      const y =
        this.enemyPrevY[i] + (this.enemyY[i] - this.enemyPrevY[i]) * alpha;
      const visible =
        !this.culling || (x >= left && x <= right && y >= top && y <= bottom);
      sprite.visible = visible;
      if (visible) {
        sprite.position.set(x, y);
        this.visibleEnemies++;
      }
    }

    this.visibleTowers = 0;
    for (let i = 0; i < this.towerCount; i++) {
      const sprite = this.towerSprites[i];
      const x = this.towerX[i];
      const y = this.towerY[i];
      const visible =
        !this.culling || (x >= left && x <= right && y >= top && y <= bottom);
      sprite.visible = visible;
      if (visible) {
        this.visibleTowers++;
      }
    }

    this.visibleProjectiles = 0;
    for (let i = 0; i < this.projectileCount; i++) {
      const sprite = this.projectileSprites[i];
      if (!this.projectileActive[i]) {
        sprite.visible = false;
        continue;
      }
      const x =
        this.projectilePrevX[i] +
        (this.projectileX[i] - this.projectilePrevX[i]) * alpha;
      const y =
        this.projectilePrevY[i] +
        (this.projectileY[i] - this.projectilePrevY[i]) * alpha;
      const visible =
        !this.culling || (x >= left && x <= right && y >= top && y <= bottom);
      sprite.visible = visible;
      if (visible) {
        sprite.position.set(x, y);
        this.visibleProjectiles++;
      }
    }

    this.app.renderer.render(this.app.stage);
  }

  destroy(): void {
    this.app?.destroy(true, { children: true });
    this.app = null;
  }
}
