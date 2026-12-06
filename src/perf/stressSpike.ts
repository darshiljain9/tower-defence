export interface StressSpikeConfig {
  enemies?: number;
  towers?: number;
  projectiles?: number;
  naive?: boolean;
  culling?: boolean;
  zoom?: number;
}

export interface StressSpikeCounts {
  enemies: number;
  towers: number;
  projectiles: number;
}

export interface StressSpikeState {
  counts: StressSpikeCounts;
  naive: boolean;
  culling: boolean;
  zoom: number;
  visible: StressSpikeCounts;
}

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
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  type: number,
  size: number,
): void {
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = ENEMY_COLORS[type] ?? ENEMY_COLORS[0];
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;

  ctx.beginPath();
  switch (type) {
    case 1: {
      // runner: triangle
      ctx.moveTo(c, 3);
      ctx.lineTo(size - 3, size - 4);
      ctx.lineTo(3, size - 4);
      ctx.closePath();
      break;
    }
    case 2: {
      // tank: square
      ctx.rect(4, 4, size - 8, size - 8);
      break;
    }
    case 3: {
      // splitter: diamond
      ctx.moveTo(c, 3);
      ctx.lineTo(size - 3, c);
      ctx.lineTo(c, size - 3);
      ctx.lineTo(3, c);
      ctx.closePath();
      break;
    }
    case 4: {
      // healer: plus
      ctx.rect(c - 3, 4, 6, size - 8);
      ctx.rect(4, c - 3, size - 8, 6);
      break;
    }
    default: {
      // drone: circle
      ctx.arc(c, c, c - 3, 0, TAU);
    }
  }
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawTowerSprite(
  ctx: CanvasRenderingContext2D,
  type: number,
  size: number,
): void {
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1d2430";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(4, 4, size - 8, size - 8, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = TOWER_COLORS[type] ?? TOWER_COLORS[0];
  ctx.beginPath();
  ctx.arc(c, c, 5.5, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = TOWER_COLORS[type] ?? TOWER_COLORS[0];
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c, 5);
  ctx.stroke();
}

export class StressSpike {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly background: HTMLCanvasElement;
  private readonly enemySprites: HTMLCanvasElement[];
  private readonly towerSprites: HTMLCanvasElement[];
  private readonly projectileSprites: HTMLCanvasElement[];

  private dpr = 1;
  private cssWidth = 0;
  private cssHeight = 0;
  private fitScale = 1;
  private naive = false;
  private culling = true;
  private zoomValue = 1;

  private readonly enemyX = new Float32Array(ENEMY_CAP);
  private readonly enemyY = new Float32Array(ENEMY_CAP);
  private readonly enemyPrevX = new Float32Array(ENEMY_CAP);
  private readonly enemyPrevY = new Float32Array(ENEMY_CAP);
  private readonly enemyVX = new Float32Array(ENEMY_CAP);
  private readonly enemyVY = new Float32Array(ENEMY_CAP);
  private readonly enemyType = new Uint8Array(ENEMY_CAP);
  private readonly enemyActive = new Uint8Array(ENEMY_CAP);
  private enemyCount = 0;
  private visibleEnemyCount = 0;

  private readonly towerX = new Float32Array(TOWER_CAP);
  private readonly towerY = new Float32Array(TOWER_CAP);
  private readonly towerType = new Uint8Array(TOWER_CAP);
  private towerCount = 0;
  private visibleTowerCount = 0;

  private readonly projectileX = new Float32Array(PROJECTILE_CAP);
  private readonly projectileY = new Float32Array(PROJECTILE_CAP);
  private readonly projectilePrevX = new Float32Array(PROJECTILE_CAP);
  private readonly projectilePrevY = new Float32Array(PROJECTILE_CAP);
  private readonly projectileVX = new Float32Array(PROJECTILE_CAP);
  private readonly projectileVY = new Float32Array(PROJECTILE_CAP);
  private readonly projectileType = new Uint8Array(PROJECTILE_CAP);
  private readonly projectileActive = new Uint8Array(PROJECTILE_CAP);
  private projectileCount = 0;
  private visibleProjectileCount = 0;

  private rng = makeRng(0xc0ffee);

  constructor(canvas: HTMLCanvasElement, config: StressSpikeConfig = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("StressSpike: Canvas 2D is unavailable");
    }
    this.ctx = ctx;

    this.background = this.buildBackground();
    this.enemySprites = ENEMY_COLORS.map((_, i) => {
      const sprite = createCanvas(32, 32);
      const spriteCtx = sprite.getContext("2d");
      if (spriteCtx) {
        drawShape(spriteCtx, i, 32);
      }
      return sprite;
    });
    this.towerSprites = TOWER_COLORS.map((_, i) => {
      const sprite = createCanvas(40, 40);
      const spriteCtx = sprite.getContext("2d");
      if (spriteCtx) {
        drawTowerSprite(spriteCtx, i, 40);
      }
      return sprite;
    });
    this.projectileSprites = PROJECTILE_COLORS.map((color, i) => {
      const sprite = createCanvas(16, 16);
      const spriteCtx = sprite.getContext("2d");
      if (spriteCtx) {
        spriteCtx.fillStyle = color;
        spriteCtx.beginPath();
        spriteCtx.arc(8, 8, i === 0 ? 4.5 : 3.5, 0, TAU);
        spriteCtx.fill();
      }
      return sprite;
    });

    this.naive = config.naive ?? false;
    this.culling = config.culling ?? true;
    this.zoomValue = clamp(config.zoom ?? 1, MIN_ZOOM, MAX_ZOOM);
    this.setCounts(config);
  }

  private buildBackground(): HTMLCanvasElement {
    const canvas = createCanvas(WORLD_W, WORLD_H);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return canvas;
    }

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

    // Decorative path band.
    ctx.strokeStyle = "#d7dee6";
    ctx.lineWidth = 96;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-50, 250);
    ctx.bezierCurveTo(450, 80, 520, 620, 980, 560);
    ctx.bezierCurveTo(1400, 500, 1420, 1010, 1890, 930);
    ctx.stroke();

    ctx.strokeStyle = "#c3ccd7";
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 18]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Core.
    ctx.fillStyle = "#1d2430";
    ctx.beginPath();
    ctx.roundRect(1840, 830, 110, 110, 12);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("CORE", 1862, 893);

    // Build-pad hints.
    ctx.fillStyle = "#f7f9fb";
    ctx.strokeStyle = "#c9d1da";
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const padX = 260 + (i % 8) * 210;
      const padY = 160 + Math.floor(i / 8) * 330;
      ctx.beginPath();
      ctx.arc(padX, padY, 15, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    return canvas;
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
    this.resetEntities();
  }

  setNaive(naive: boolean): void {
    this.naive = naive;
  }

  setCulling(culling: boolean): void {
    this.culling = culling;
  }

  setZoom(zoom: number): void {
    this.zoomValue = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  }

  getState(): StressSpikeState {
    return {
      counts: {
        enemies: this.enemyCount,
        projectiles: this.projectileCount,
        towers: this.towerCount,
      },
      culling: this.culling,
      naive: this.naive,
      zoom: this.zoomValue,
      visible: {
        enemies: this.visibleEnemyCount,
        projectiles: this.visibleProjectileCount,
        towers: this.visibleTowerCount,
      },
    };
  }

  private resetEntities(): void {
    this.rng = makeRng(0xc0_ff_ee ^ (this.enemyCount * 2_654_435_761));

    for (let i = 0; i < ENEMY_CAP; i++) {
      this.enemyActive[i] = 0;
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
    }

    for (let i = 0; i < TOWER_CAP; i++) {
      this.towerX[i] = 0;
      this.towerY[i] = 0;
      this.towerType[i] = 0;
    }
    for (let i = 0; i < this.towerCount; i++) {
      this.towerX[i] = 100 + this.rng() * (WORLD_W - 200);
      this.towerY[i] = 100 + this.rng() * (WORLD_H - 200);
      this.towerType[i] = i % TOWER_COLORS.length;
    }

    for (let i = 0; i < PROJECTILE_CAP; i++) {
      this.projectileActive[i] = 0;
    }
    for (let i = 0; i < this.projectileCount; i++) {
      this.spawnProjectile(i);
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
  }

  resize(cssWidth: number, cssHeight: number): void {
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const width = Math.max(1, Math.floor(cssWidth));
    const height = Math.max(1, Math.floor(cssHeight));
    if (
      width === this.cssWidth &&
      height === this.cssHeight &&
      dpr === this.dpr
    ) {
      return;
    }
    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.fitScale = Math.min(width / WORLD_W, height / WORLD_H);
  }

  step(dt: number): void {
    const enemyLimit = this.enemyCount;
    for (let i = 0; i < enemyLimit; i++) {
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

    const projectileLimit = this.projectileCount;
    for (let i = 0; i < projectileLimit; i++) {
      if (!this.projectileActive[i]) {
        continue;
      }
      this.projectilePrevX[i] = this.projectileX[i];
      this.projectilePrevY[i] = this.projectileY[i];
      const x = this.projectileX[i] + this.projectileVX[i] * dt;
      const y = this.projectileY[i] + this.projectileVY[i] * dt;
      if (x < 0 || x > WORLD_W || y < 0 || y > WORLD_H) {
        this.spawnProjectile(i);
        continue;
      }
      this.projectileX[i] = x;
      this.projectileY[i] = y;
    }
  }

  render(alpha: number): void {
    const { ctx } = this;
    const { cssWidth, cssHeight, dpr, fitScale } = this;
    if (cssWidth <= 0 || cssHeight <= 0) {
      return;
    }

    const scale = fitScale * this.zoomValue;
    const offsetX = (cssWidth - WORLD_W * scale) / 2;
    const offsetY = (cssHeight - WORLD_H * scale) / 2;

    this.visibleTowerCount = 0;
    this.visibleEnemyCount = 0;
    this.visibleProjectileCount = 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#eef1f4";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * offsetX,
      dpr * offsetY,
    );

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.background, 0, 0);

    const viewLeft = -offsetX / scale - CULL_MARGIN;
    const viewTop = -offsetY / scale - CULL_MARGIN;
    const viewRight = (cssWidth - offsetX) / scale + CULL_MARGIN;
    const viewBottom = (cssHeight - offsetY) / scale + CULL_MARGIN;

    if (this.naive) {
      this.renderNaive(alpha, viewLeft, viewTop, viewRight, viewBottom);
    } else {
      this.renderOptimized(alpha, viewLeft, viewTop, viewRight, viewBottom);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private inView(
    x: number,
    y: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): boolean {
    return x >= left && x <= right && y >= top && y <= bottom;
  }

  private renderNaive(
    alpha: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const { ctx } = this;
    ctx.shadowBlur = 7;
    ctx.shadowColor = "rgba(29, 36, 48, 0.30)";

    for (let i = 0; i < this.towerCount; i++) {
      if (
        this.culling &&
        !this.inView(this.towerX[i], this.towerY[i], left, top, right, bottom)
      ) {
        continue;
      }
      this.visibleTowerCount++;
      const x = this.towerX[i];
      const y = this.towerY[i];
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1d2430";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(
        x - TOWER_SIZE / 2,
        y - TOWER_SIZE / 2,
        TOWER_SIZE,
        TOWER_SIZE,
        5,
      );
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = TOWER_COLORS[this.towerType[i]] ?? TOWER_COLORS[0];
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, TAU);
      ctx.fill();
    }

    for (let i = 0; i < this.enemyCount; i++) {
      if (!this.enemyActive[i]) {
        continue;
      }
      const x =
        this.enemyPrevX[i] + (this.enemyX[i] - this.enemyPrevX[i]) * alpha;
      const y =
        this.enemyPrevY[i] + (this.enemyY[i] - this.enemyPrevY[i]) * alpha;
      if (this.culling && !this.inView(x, y, left, top, right, bottom)) {
        continue;
      }

      this.visibleEnemyCount++;
      const type = this.enemyType[i];
      ctx.fillStyle = ENEMY_COLORS[type] ?? ENEMY_COLORS[0];
      ctx.beginPath();
      ctx.arc(x, y, ENEMY_SIZE / 2, 0, TAU);
      ctx.fill();

      // Naive implementations tend to draw health bars for every enemy.
      ctx.fillStyle = "rgba(29, 36, 48, 0.25)";
      ctx.fillRect(x - 10, y - 15, 20, 3);
      ctx.fillStyle = "#1d2430";
      ctx.fillRect(x - 10, y - 15, 20, 3);
    }

    for (let i = 0; i < this.projectileCount; i++) {
      if (!this.projectileActive[i]) {
        continue;
      }
      const x =
        this.projectilePrevX[i] +
        (this.projectileX[i] - this.projectilePrevX[i]) * alpha;
      const y =
        this.projectilePrevY[i] +
        (this.projectileY[i] - this.projectilePrevY[i]) * alpha;
      if (this.culling && !this.inView(x, y, left, top, right, bottom)) {
        continue;
      }
      this.visibleProjectileCount++;
      ctx.fillStyle =
        PROJECTILE_COLORS[this.projectileType[i]] ?? PROJECTILE_COLORS[0];
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, TAU);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
  }

  private renderOptimized(
    alpha: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const { ctx } = this;

    for (let i = 0; i < this.towerCount; i++) {
      const x = this.towerX[i];
      const y = this.towerY[i];
      if (this.culling && !this.inView(x, y, left, top, right, bottom)) {
        continue;
      }
      this.visibleTowerCount++;
      ctx.drawImage(
        this.towerSprites[this.towerType[i]] ?? this.towerSprites[0],
        x - TOWER_SIZE / 2,
        y - TOWER_SIZE / 2,
        TOWER_SIZE,
        TOWER_SIZE,
      );
    }

    for (let i = 0; i < this.enemyCount; i++) {
      if (!this.enemyActive[i]) {
        continue;
      }
      const x =
        this.enemyPrevX[i] + (this.enemyX[i] - this.enemyPrevX[i]) * alpha;
      const y =
        this.enemyPrevY[i] + (this.enemyY[i] - this.enemyPrevY[i]) * alpha;
      if (this.culling && !this.inView(x, y, left, top, right, bottom)) {
        continue;
      }
      this.visibleEnemyCount++;
      ctx.drawImage(
        this.enemySprites[this.enemyType[i]] ?? this.enemySprites[0],
        x - ENEMY_SIZE / 2,
        y - ENEMY_SIZE / 2,
        ENEMY_SIZE,
        ENEMY_SIZE,
      );
    }

    for (let i = 0; i < this.projectileCount; i++) {
      if (!this.projectileActive[i]) {
        continue;
      }
      const x =
        this.projectilePrevX[i] +
        (this.projectileX[i] - this.projectilePrevX[i]) * alpha;
      const y =
        this.projectilePrevY[i] +
        (this.projectileY[i] - this.projectilePrevY[i]) * alpha;
      if (this.culling && !this.inView(x, y, left, top, right, bottom)) {
        continue;
      }
      this.visibleProjectileCount++;
      ctx.drawImage(
        this.projectileSprites[this.projectileType[i]] ??
          this.projectileSprites[0],
        x - PROJECTILE_SIZE / 2,
        y - PROJECTILE_SIZE / 2,
        PROJECTILE_SIZE,
        PROJECTILE_SIZE,
      );
    }
  }

  destroy(): void {
    // No external listeners are owned by the engine; the React component
    // Cancels its rAF/ResizeObserver. Canvas memory is released with the node.
  }
}
