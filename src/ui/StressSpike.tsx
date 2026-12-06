"use client";

import { useEffect, useRef, useState } from "react";
import { FixedStepLoop } from "../game/loop";
import { FrameSampler, type MetricsSnapshot } from "../perf/metrics";
import { PixiStressSpike, type PixiStressState } from "../perf/pixiStressSpike";
import {
  StressSpike,
  type StressSpikeCounts,
  type StressSpikeState,
} from "../perf/stressSpike";

type RendererKind = "webgl" | "canvas2d";

interface UiConfig {
  enemies: number;
  towers: number;
  projectiles: number;
  culling: boolean;
  zoom: number;
  renderer: RendererKind;
}

interface StressResult {
  renderer: RendererKind;
  config: UiConfig;
  visible: StressSpikeCounts;
  metrics: MetricsSnapshot;
  sampleCount: number;
  timestamp: number;
}

type ActiveEngine = StressSpike | PixiStressSpike;
type ActiveState = StressSpikeState | PixiStressState;

const DEFAULT_CONFIG: UiConfig = {
  enemies: 5000,
  towers: 100,
  projectiles: 1000,
  culling: true,
  zoom: 1,
  renderer: "webgl",
};

const MAX = { enemies: 5000, towers: 100, projectiles: 1000 } as const;

function clampInt(value: string | null, fallback: number, max: number): number {
  const parsed = value === null ? NaN : Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(max, parsed));
}

function numberParam(value: string | null, fallback: number): number {
  const parsed = value === null ? NaN : Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0.7, Math.min(3, parsed));
}

function readUrlConfig(): UiConfig {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const renderer: RendererKind =
    params.get("renderer") === "canvas2d" || mode === "naive"
      ? "canvas2d"
      : "webgl";
  return {
    enemies: clampInt(
      params.get("enemies"),
      DEFAULT_CONFIG.enemies,
      MAX.enemies,
    ),
    towers: clampInt(params.get("towers"), DEFAULT_CONFIG.towers, MAX.towers),
    projectiles: clampInt(
      params.get("projectiles"),
      DEFAULT_CONFIG.projectiles,
      MAX.projectiles,
    ),
    culling: params.get("culling") !== "0",
    zoom: numberParam(params.get("zoom"), 1),
    renderer,
  };
}

function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

function fpsTone(fps: number): "good" | "warn" | "bad" {
  if (fps >= 50) return "good";
  if (fps >= 30) return "warn";
  return "bad";
}

function stateVisible(engine: ActiveEngine): StressSpikeCounts {
  const state: ActiveState = engine.getState();
  return state.visible;
}

export default function StressSpikeView() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvas2dRef = useRef<HTMLCanvasElement>(null);
  const webglRef = useRef<HTMLCanvasElement>(null);
  const canvasEngineRef = useRef<StressSpike | null>(null);
  const pixiEngineRef = useRef<PixiStressSpike | null>(null);
  const loopRef = useRef<FixedStepLoop | null>(null);
  const samplerRef = useRef<FrameSampler | null>(null);
  const rendererRef = useRef<RendererKind>("webgl");
  const configRef = useRef<UiConfig>(DEFAULT_CONFIG);
  const lastTimeRef = useRef(0);

  const [config, setConfig] = useState<UiConfig>(DEFAULT_CONFIG);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [visible, setVisible] = useState<StressSpikeCounts>({
    enemies: 0,
    towers: 0,
    projectiles: 0,
  });
  const [paused, setPaused] = useState(false);
  const [pixiReady, setPixiReady] = useState(false);
  const [pixiError, setPixiError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    const stage = stageRef.current;
    const canvas2d = canvas2dRef.current;
    const webgl = webglRef.current;
    if (!stage || !canvas2d || !webgl) return;

    const initial = readUrlConfig();
    configRef.current = initial;
    rendererRef.current = initial.renderer;
    setConfig(initial);

    const canvasEngine = new StressSpike(canvas2d, {
      ...initial,
      naive: true,
    });
    canvasEngineRef.current = canvasEngine;

    const loop = new FixedStepLoop();
    loopRef.current = loop;
    const sampler = new FrameSampler();
    samplerRef.current = sampler;

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      canvasEngine.resize(rect.width, rect.height);
      pixiEngineRef.current?.resize(rect.width, rect.height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    resize();
    const rect = stage.getBoundingClientRect();

    let cancelled = false;
    void PixiStressSpike.create(
      webgl,
      { ...initial, naive: false },
      Math.max(1, rect.width),
      Math.max(1, rect.height),
    )
      .then((engine) => {
        if (cancelled) {
          engine.destroy();
          return;
        }
        pixiEngineRef.current = engine;
        setPixiReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPixiError(
          error instanceof Error ? error.message : "WebGL init failed",
        );
        configRef.current = { ...configRef.current, renderer: "canvas2d" };
        rendererRef.current = "canvas2d";
        setConfig((prev) => ({ ...prev, renderer: "canvas2d" }));
      });

    const publish = (
      snapshot: MetricsSnapshot,
      visibleCounts: StressSpikeCounts,
    ) => {
      const result: StressResult = {
        renderer: rendererRef.current,
        config: configRef.current,
        visible: visibleCounts,
        metrics: snapshot,
        sampleCount: sampler.sampleCount,
        timestamp: Date.now(),
      };
      (
        window as Window & {
          __stressResult?: StressResult;
          __stressReady?: boolean;
        }
      ).__stressResult = result;
    };

    let raf = 0;
    let lastMetricsTime = 0;

    const frame = (now: number) => {
      const active: ActiveEngine | null =
        rendererRef.current === "webgl"
          ? pixiEngineRef.current
          : canvasEngineRef.current;

      if (active) {
        if (lastTimeRef.current === 0) lastTimeRef.current = now;
        const rawDelta = (now - lastTimeRef.current) / 1000;
        const delta = Math.min(rawDelta, 0.25);
        lastTimeRef.current = now;

        let steps = 0;
        let simMs = 0;
        if (!document.hidden && delta > 0) {
          steps = loop.advance(delta);
          if (steps > 0) {
            const start = performance.now();
            for (let i = 0; i < steps; i++) active.step(loop.step);
            simMs = performance.now() - start;
            sampler.recordSim(simMs);
          }
        }

        const renderStart = performance.now();
        active.render(loop.alpha);
        sampler.recordRender(performance.now() - renderStart);

        if (!document.hidden && rawDelta > 0) {
          // Keep the real frame interval for honest baseline numbers; cap only
          // absurd tab-switch outliers.
          sampler.recordFrame(Math.min(rawDelta * 1000, 1000));
        }

        if (now - lastMetricsTime >= 250) {
          const snapshot = sampler.snapshot();
          const visibleCounts = stateVisible(active);
          setMetrics(snapshot);
          setVisible(visibleCounts);
          publish(snapshot, visibleCounts);
          lastMetricsTime = now;
        }
      }

      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      lastTimeRef.current = 0;
    };
    document.addEventListener("visibilitychange", onVisibility);

    (
      window as Window & {
        __stressResult?: StressResult;
        __stressReady?: boolean;
      }
    ).__stressReady = true;

    raf = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvasEngine.destroy();
      pixiEngineRef.current?.destroy();
      canvasEngineRef.current = null;
      pixiEngineRef.current = null;
      loopRef.current = null;
      samplerRef.current = null;
      (
        window as Window & {
          __stressResult?: StressResult;
          __stressReady?: boolean;
        }
      ).__stressReady = false;
    };
  }, []);

  function syncEngines(next: UiConfig): void {
    for (const engine of [canvasEngineRef.current, pixiEngineRef.current]) {
      if (!engine) continue;
      engine.setCounts({
        enemies: next.enemies,
        towers: next.towers,
        projectiles: next.projectiles,
      });
      engine.setCulling(next.culling);
      engine.setZoom(next.zoom);
    }
  }

  function commit(next: UiConfig): void {
    configRef.current = next;
    setConfig(next);
    syncEngines(next);
  }

  function update(partial: Partial<UiConfig>): void {
    const next = { ...configRef.current, ...partial };
    if (
      partial.renderer !== undefined &&
      partial.renderer !== rendererRef.current
    ) {
      rendererRef.current = partial.renderer;
      loopRef.current?.reset();
      samplerRef.current?.reset();
      lastTimeRef.current = 0;
      setMetrics(null);
    }
    commit(next);
  }

  function applyPreset(preset: "webgl" | "canvas2d" | "zero"): void {
    if (preset === "zero") {
      update({ enemies: 0, towers: 0, projectiles: 0 });
      return;
    }
    const next: UiConfig = {
      ...configRef.current,
      enemies: 5000,
      towers: 100,
      projectiles: 1000,
      culling: preset === "webgl",
      zoom: 1,
      renderer: preset,
    };
    rendererRef.current = next.renderer;
    loopRef.current?.reset();
    samplerRef.current?.reset();
    lastTimeRef.current = 0;
    setMetrics(null);
    commit(next);
  }

  function togglePause(): void {
    const loop = loopRef.current;
    if (!loop) return;
    const next = !loop.paused;
    loop.setPaused(next);
    setPaused(next);
  }

  function resetMetrics(): void {
    const sampler = samplerRef.current;
    if (!sampler) return;
    sampler.reset();
    setMetrics(sampler.snapshot());
    setCopyStatus("");
  }

  async function copyResult(): Promise<void> {
    const result = (window as Window & { __stressResult?: StressResult })
      .__stressResult;
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopyStatus("Copied JSON");
    } catch {
      setCopyStatus("Clipboard unavailable");
    }
    window.setTimeout(() => setCopyStatus(""), 1600);
  }

  const tone = metrics ? fpsTone(metrics.fps) : "warn";
  const isWebgl = config.renderer === "webgl";
  const activeError = isWebgl ? pixiError : "";
  const loading = isWebgl && !pixiReady && !pixiError;

  return (
    <main className="stress-shell">
      <header className="stress-head">
        <div>
          <p className="eyebrow">CORE LINE / P0</p>
          <h1>Stress lab spike</h1>
          <p className="muted stress-sub">
            Same workload, two renderers: the Canvas 2D path is the naive
            diagnostic baseline; the WebGL path is the optimized shipping
            direction. Start at 5,000 enemies / 100 towers / 1,000 projectiles.
          </p>
        </div>
        <div className="stress-head-actions">
          <a className="btn" href="/">
            Home
          </a>
          <button className="btn" type="button" onClick={resetMetrics}>
            Reset samples
          </button>
          <button className="btn primary" type="button" onClick={copyResult}>
            Copy JSON
          </button>
        </div>
      </header>

      <div className="stress-main">
        <section
          className="stress-stage"
          ref={stageRef}
          aria-label="Stress test canvas"
        >
          <canvas
            ref={webglRef}
            className="stress-canvas"
            style={{ display: isWebgl ? "block" : "none" }}
          />
          <canvas
            ref={canvas2dRef}
            className="stress-canvas"
            style={{ display: isWebgl ? "none" : "block" }}
          />
          <div className="stress-hud" aria-live="polite">
            <span className={`pill ${tone}`}>
              {formatNumber(metrics?.fps ?? 0, 1)} FPS
            </span>
            <span className={`pill ${isWebgl ? "good" : "bad"}`}>
              {isWebgl ? "WebGL" : "Canvas 2D"}
            </span>
            <span className="pill">
              {config.culling ? "culling on" : "culling off"}
            </span>
            <span className="pill">
              {formatNumber(visible.enemies)} / {formatNumber(visible.towers)} /{" "}
              {formatNumber(visible.projectiles)} visible
            </span>
            {paused ? <span className="pill warn">paused</span> : null}
          </div>
          {loading ? (
            <div className="stress-loading">
              <span>Starting WebGL renderer…</span>
            </div>
          ) : null}
          {activeError ? (
            <div className="stress-loading error">
              <span>WebGL unavailable: {activeError}</span>
              <span>Using Canvas 2D fallback.</span>
            </div>
          ) : null}
        </section>

        <aside className="stress-panel">
          <div className="renderer-choice" role="group" aria-label="Renderer">
            <button
              type="button"
              className={`renderer-btn ${isWebgl ? "active" : ""}`}
              onClick={() => update({ renderer: "webgl" })}
            >
              WebGL
              <small>optimized</small>
            </button>
            <button
              type="button"
              className={`renderer-btn ${!isWebgl ? "active" : ""}`}
              onClick={() => update({ renderer: "canvas2d" })}
            >
              Canvas 2D
              <small>naive baseline</small>
            </button>
          </div>

          <div className="stress-presets">
            <button
              className="btn compact"
              type="button"
              onClick={() => applyPreset("webgl")}
            >
              5k WebGL
            </button>
            <button
              className="btn compact"
              type="button"
              onClick={() => applyPreset("canvas2d")}
            >
              5k Canvas
            </button>
            <button
              className="btn compact"
              type="button"
              onClick={() => applyPreset("zero")}
            >
              Clear
            </button>
          </div>

          <label className="field">
            <span>
              Enemies <strong>{formatNumber(config.enemies)}</strong>
            </span>
            <input
              type="range"
              min={0}
              max={MAX.enemies}
              step={500}
              value={config.enemies}
              onChange={(e) => update({ enemies: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>
              Towers <strong>{formatNumber(config.towers)}</strong>
            </span>
            <input
              type="range"
              min={0}
              max={MAX.towers}
              step={10}
              value={config.towers}
              onChange={(e) => update({ towers: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>
              Projectiles <strong>{formatNumber(config.projectiles)}</strong>
            </span>
            <input
              type="range"
              min={0}
              max={MAX.projectiles}
              step={100}
              value={config.projectiles}
              onChange={(e) => update({ projectiles: Number(e.target.value) })}
            />
          </label>

          <div className="stress-toggles">
            <label className="check">
              <input
                type="checkbox"
                checked={config.culling}
                onChange={(e) => update({ culling: e.target.checked })}
              />
              Viewport culling
            </label>
          </div>

          <div className="zoom-row">
            <span className="field-label">Zoom</span>
            <div className="segmented">
              {[1, 1.5, 2, 3].map((zoom) => (
                <button
                  key={zoom}
                  type="button"
                  className={`seg ${config.zoom === zoom ? "active" : ""}`}
                  onClick={() => update({ zoom })}
                >
                  {zoom}x
                </button>
              ))}
            </div>
          </div>

          <button className="btn wide" type="button" onClick={togglePause}>
            {paused ? "Resume" : "Pause"}
          </button>

          <div className="metrics-title">
            <span>Live metrics</span>
            <small>
              {metrics ? `${metrics.frameCount} frames` : "warming up"}
            </small>
          </div>
          <div className="metrics-grid">
            <Metric
              label="Avg FPS"
              value={metrics ? formatNumber(metrics.fps, 1) : "—"}
              tone={tone}
            />
            <Metric
              label="1% low"
              value={
                metrics
                  ? `${formatNumber(metrics.onePercentLowFps, 1)} FPS`
                  : "—"
              }
            />
            <Metric
              label="p95 frame"
              value={metrics ? `${formatNumber(metrics.p95Ms, 1)} ms` : "—"}
            />
            <Metric
              label="> 33 ms"
              value={metrics ? `${formatNumber(metrics.over33Pct, 1)}%` : "—"}
              tone={metrics && metrics.over33Pct > 5 ? "bad" : "good"}
            />
            <Metric
              label="Sim avg"
              value={metrics ? `${formatNumber(metrics.simMsAvg, 2)} ms` : "—"}
            />
            <Metric
              label="Render avg"
              value={
                metrics ? `${formatNumber(metrics.renderMsAvg, 2)} ms` : "—"
              }
            />
            <Metric
              label="Heap"
              value={
                metrics?.heapMB !== null && metrics
                  ? `${formatNumber(metrics.heapMB, 1)} MB`
                  : "n/a"
              }
            />
            <Metric
              label="Samples"
              value={metrics ? formatNumber(metrics.frameCount) : "—"}
            />
          </div>
          <p className="stress-note">
            URLs support{" "}
            <code>
              ?enemies=5000&amp;towers=100&amp;projectiles=1000&amp;renderer=canvas2d&amp;culling=0&amp;zoom=2
            </code>
            . Benchmark after a 5–10 s warm-up; reset samples before recording.
          </p>
          {copyStatus ? <p className="stress-status">{copyStatus}</p> : null}
        </aside>
      </div>
    </main>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "warn" | "bad";
}) {
  return (
    <div className={`metric ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
