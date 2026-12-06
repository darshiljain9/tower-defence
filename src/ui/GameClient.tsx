"use client";

import { useEffect, useRef, useState } from "react";
import { AudioEngine, type SoundName } from "../audio/audio";
import { GameState, type GameSnapshot, type Phase } from "../game/gameState";
import { FixedStepLoop } from "../game/loop";
import { formatCompact } from "../game/format";
import {
  loadBest,
  loadSettings,
  recordBest,
  saveSettings,
  type PersonalBest,
} from "../lib/storage";
import {
  addLocalEntry,
  loadLocalLeaderboard,
  type LeaderboardEntry,
} from "../leaderboard/local";
import { fetchGlobalLeaderboard } from "../leaderboard/client";
import { validateName } from "../leaderboard/validate";
import {
  TOWER_DEFS,
  TOWER_TYPES,
  upgradeCost,
  type TargetMode,
  type TowerType,
} from "../data/towers";
import { GameRenderer } from "../render/GameRenderer";
import { MAP, type GameMap } from "../data/map";
import { createRandomMap, generateMap } from "../data/mapGenerator";
import {
  TOWER_LEVEL_VISUALS,
  TOWER_UI_VISUALS,
  kenneyTileUrl,
} from "../render/kenneyAssets";

const TARGET_LABEL: Record<TargetMode, string> = {
  first: "First",
  strongest: "Strongest",
  weakest: "Weakest",
};

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mapForRun(): GameMap {
  const seed = new URLSearchParams(window.location.search).get("seed");
  if (!seed) return createRandomMap();
  if (seed === "classic") return MAP;
  const numeric = Number(seed);
  return generateMap(Number.isFinite(numeric) ? numeric >>> 0 : hashSeed(seed));
}

const TOWER_ACCENT: Record<TowerType, string> = {
  repeater: "var(--nuke)",
  cannon: "var(--cannon)",
  snow: "var(--cryo)",
  laser: "var(--laser)",
  nuke: "var(--ink)",
};

export default function GameClient() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameState | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const loopRef = useRef<FixedStepLoop | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const phaseRef = useRef<Phase>("prep");
  const autoPauseRef = useRef(true);
  const autoWaveRef = useRef(true);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef({
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    pinchDistance: 0,
  });

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [rendererReady, setRendererReady] = useState(false);
  const [rendererError, setRendererError] = useState("");
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedType, setSelectedType] = useState<TowerType | null>(null);
  const [selectedPad, setSelectedPad] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [muted, setMuted] = useState(false);
  const [autoPause, setAutoPause] = useState(true);
  const [autoWave, setAutoWave] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [waveInfoOpen, setWaveInfoOpen] = useState(false);
  const [needsLandscape, setNeedsLandscape] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [best, setBest] = useState<PersonalBest>({
    score: 0,
    wave: 0,
    kills: 0,
  });
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("");
  const [scoresOpen, setScoresOpen] = useState(false);
  const [scoresTab, setScoresTab] = useState<"local" | "global">("local");
  const [globalBoard, setGlobalBoard] = useState<LeaderboardEntry[]>([]);
  const [scoresStatus, setScoresStatus] = useState("");

  const selectedTower =
    selectedPad === null
      ? null
      : (snapshot?.towers.find((tower) => tower.id === selectedPad) ?? null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    let settings = {
      muted: false,
      name: "",
      autoPause: true,
      autoWave: true,
    };
    try {
      settings = loadSettings(window.localStorage);
      setBest(loadBest(window.localStorage));
      setBoard(loadLocalLeaderboard(window.localStorage));
    } catch {
      // Storage can be unavailable (private mode); use defaults.
    }

    const game = new GameState({
      map: mapForRun(),
      autoStartWaves: settings.autoWave,
      scenerySeed: Math.floor(Math.random() * 0xffff_ffff),
    });
    gameRef.current = game;
    const loop = new FixedStepLoop();
    loopRef.current = loop;

    const audio = new AudioEngine();
    audioRef.current = audio;
    audio.setMuted(settings.muted);
    setMuted(settings.muted);
    setAutoPause(settings.autoPause);
    autoPauseRef.current = settings.autoPause;
    setAutoWave(settings.autoWave);
    autoWaveRef.current = settings.autoWave;
    setPlayerName(settings.name);
    (
      window as Window & {
        __coreline?: {
          game: GameState;
          loop: FixedStepLoop;
          audio: AudioEngine;
        };
      }
    ).__coreline = { game, loop, audio };

    let cancelled = false;
    let raf = 0;
    let lastTime = 0;
    let lastUi = 0;
    let hiddenTimer: number | null = null;
    let hiddenLast = 0;

    const stopHiddenTicker = () => {
      if (hiddenTimer !== null) {
        window.clearInterval(hiddenTimer);
        hiddenTimer = null;
      }
      hiddenLast = 0;
    };

    const startHiddenTicker = () => {
      if (hiddenTimer !== null) return;
      hiddenLast = performance.now();
      hiddenTimer = window.setInterval(() => {
        const activeGame = gameRef.current;
        if (
          !activeGame ||
          autoPauseRef.current ||
          !document.hidden ||
          loop.paused
        ) {
          return;
        }
        const now = performance.now();
        const elapsed = Math.min(2, Math.max(0, (now - hiddenLast) / 1000));
        hiddenLast = now;
        const steps = Math.min(240, Math.floor(elapsed * 60));
        for (let i = 0; i < steps; i++) activeGame.tick(1 / 60);
        activeGame.drainSoundEvents();
      }, 200);
    };

    const applyInsets = () => {
      const renderer = rendererRef.current;
      const stageRect = stage.getBoundingClientRect();
      const hud = document.querySelector(".game-hud")?.getBoundingClientRect();
      const dock = document
        .querySelector(".game-dock")
        ?.getBoundingClientRect();
      if (!renderer) return;
      const top = hud ? Math.max(0, hud.bottom - stageRect.top + 6) : 0;
      const bottom = dock ? Math.max(0, stageRect.bottom - dock.top + 6) : 0;
      renderer.setViewInsets(top, bottom);
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      rendererRef.current?.resize(rect.width, rect.height);
      applyInsets();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    window.addEventListener("resize", applyInsets);

    const rect = stage.getBoundingClientRect();
    void GameRenderer.create(
      canvas,
      game,
      Math.max(1, rect.width),
      Math.max(1, rect.height),
    )
      .then((renderer) => {
        if (cancelled) {
          renderer.destroy();
          return;
        }
        rendererRef.current = renderer;
        setRendererReady(true);
        applyInsets();
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setRendererError(
          error instanceof Error ? error.message : "WebGL renderer failed",
        );
      });

    const sync = () => {
      const activeGame = gameRef.current;
      if (activeGame) setSnapshot(activeGame.getSnapshot());
    };
    sync();

    const frame = (now: number) => {
      if (cancelled) return;
      if (lastTime === 0) lastTime = now;
      const delta = Math.min((now - lastTime) / 1000, 0.25);
      lastTime = now;

      const activeGame = gameRef.current;
      const steps = loop.advance(delta);
      if (activeGame) {
        for (let i = 0; i < steps; i++) activeGame.tick(loop.step);
        if (steps > 0) {
          const sounds = activeGame.drainSoundEvents();
          for (const sound of sounds) {
            audio.play(sound);
          }
          if (
            activeGame.phase === "combat" &&
            activeGame.enemies.activeCount > 0
          ) {
            audio.play("move");
          }
        }
      }
      rendererRef.current?.render(loop.alpha);

      if (now - lastUi >= 100) {
        sync();
        lastUi = now;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onVisibility = () => {
      lastTime = 0;
      if (document.hidden) {
        if (autoPauseRef.current) {
          stopHiddenTicker();
          loop.setPaused(true);
          setPaused(true);
        } else if (!loop.paused) {
          loop.reset();
          startHiddenTicker();
        }
      } else {
        stopHiddenTicker();
        loop.reset();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", applyInsets);
      document.removeEventListener("visibilitychange", onVisibility);
      stopHiddenTicker();
      rendererRef.current?.destroy();
      rendererRef.current = null;
      audio.dispose();
      audioRef.current = null;
      gameRef.current = null;
      loopRef.current = null;
      delete (window as Window & { __coreline?: unknown }).__coreline;
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const checkOrientation = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      setNeedsLandscape(
        coarse &&
          window.innerWidth < 900 &&
          window.innerHeight > window.innerWidth,
      );
    };
    checkOrientation();
    window.addEventListener("resize", checkOrientation);
    window.addEventListener("orientationchange", checkOrientation);
    return () => {
      window.removeEventListener("resize", checkOrientation);
      window.removeEventListener("orientationchange", checkOrientation);
    };
  }, []);

  async function requestLandscape(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      await screen.orientation?.lock?.("landscape");
    } catch {
      // iOS/Safari and some embedded browsers do not support orientation lock.
    }
  }

  useEffect(() => {
    const phaseNow = snapshot?.phase;
    if (!phaseNow || phaseNow === phaseRef.current) return;
    phaseRef.current = phaseNow;

    if (phaseNow === "milestone") playSound("milestone");
    if (phaseNow === "victory") playSound("victory");
    if (phaseNow === "defeat" || phaseNow === "ended") playSound("defeat");

    if (
      phaseNow === "victory" ||
      phaseNow === "defeat" ||
      phaseNow === "ended"
    ) {
      const game = gameRef.current;
      if (!game) return;
      const run = game.getSnapshot();
      try {
        setBest(
          recordBest(window.localStorage, {
            score: run.score,
            wave: run.wave,
            kills: run.kills,
          }),
        );
        if (phaseNow === "defeat" || phaseNow === "ended") {
          setBoard(loadLocalLeaderboard(window.localStorage));
          setSubmitted(false);
          setSubmitStatus("");
        }
      } catch {
        // storage unavailable
      }
    }
  }, [snapshot?.phase]);

  function syncNow(): void {
    const game = gameRef.current;
    if (game) setSnapshot(game.getSnapshot());
  }

  function playSound(name: SoundName): void {
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .unlock()
      .then(() => audio.play(name))
      .catch(() => {});
  }

  function toggleMute(): void {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
    try {
      const settings = loadSettings(window.localStorage);
      saveSettings(window.localStorage, { ...settings, muted: next });
    } catch {
      // ignore storage failures
    }
    if (!next) playSound("ui");
  }

  function toggleAutoPause(): void {
    const next = !autoPause;
    setAutoPause(next);
    autoPauseRef.current = next;
    try {
      const settings = loadSettings(window.localStorage);
      saveSettings(window.localStorage, { ...settings, autoPause: next });
    } catch {
      // ignore storage failures
    }
    playSound("ui");
  }

  function toggleAutoWave(): void {
    const next = !autoWave;
    setAutoWave(next);
    autoWaveRef.current = next;
    gameRef.current?.setAutoStartWaves(next);
    try {
      const settings = loadSettings(window.localStorage);
      saveSettings(window.localStorage, { ...settings, autoWave: next });
    } catch {
      // ignore storage failures
    }
    playSound("ui");
    syncNow();
  }

  function savePlayerName(name: string): void {
    setPlayerName(name);
    try {
      const settings = loadSettings(window.localStorage);
      saveSettings(window.localStorage, { ...settings, name });
    } catch {
      // ignore
    }
  }

  function submitRun(): void {
    const game = gameRef.current;
    if (!game) return;
    const run = game.getSnapshot();
    const name = validateName(playerName);
    if (!name) {
      setSubmitStatus("Name must be 3–16 letters, numbers, spaces, _ or -");
      return;
    }
    const entry: LeaderboardEntry = {
      name,
      score: Math.max(1, run.score),
      wave: run.wave,
      kills: run.kills,
      createdAt: Date.now(),
    };
    try {
      setBoard(addLocalEntry(window.localStorage, entry));
      setSubmitted(true);
      setSubmitStatus("Saved to this device");
    } catch {
      setSubmitStatus("Could not save locally");
      return;
    }
    void fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        score: entry.score,
        wave: entry.wave,
        kills: entry.kills,
      }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { entries?: unknown };
        if (Array.isArray(data.entries)) {
          setGlobalBoard(data.entries as LeaderboardEntry[]);
          setSubmitStatus("Saved locally + globally");
        }
      })
      .catch(() => {
        setSubmitStatus("Saved locally (global board offline)");
      });
  }

  function openScores(): void {
    playSound("ui");
    setScoresOpen(true);
    setScoresTab("local");
    setScoresStatus("Loading global board…");
    try {
      setBoard(loadLocalLeaderboard(window.localStorage));
    } catch {
      setBoard([]);
    }
    void fetchGlobalLeaderboard().then((result) => {
      setGlobalBoard(result.entries);
      setScoresStatus(
        result.online
          ? "Global board online"
          : "Global board offline — local fallback",
      );
    });
  }

  function selectType(type: TowerType): void {
    playSound("ui");
    if (selectedType === type) {
      clearSelection();
      return;
    }
    setSelectedType(type);
    setSelectedPad(null);
    rendererRef.current?.setBuildType(type);
    rendererRef.current?.setSelectedPad(null);
  }

  function clearSelection(): void {
    setSelectedType(null);
    setSelectedPad(null);
    rendererRef.current?.setBuildType(null);
    rendererRef.current?.setSelectedPad(null);
  }

  function selectTower(padIndex: number): void {
    setSelectedType(null);
    setSelectedPad(padIndex);
    rendererRef.current?.setBuildType(null);
    rendererRef.current?.setSelectedPad(padIndex);
  }

  function placeOrSelect(padIndex: number): void {
    const game = gameRef.current;
    if (!game) return;
    const tower = game.towers.getTowerAtPad(padIndex);
    if (tower) {
      selectTower(padIndex);
      return;
    }
    if (!selectedType) {
      clearSelection();
      return;
    }
    if (!game.placeTower(selectedType, padIndex)) {
      setNotice(
        game.economy.coins < TOWER_DEFS[selectedType].baseCost
          ? "Not enough coins"
          : "Cannot build there",
      );
      return;
    }
    playSound("place");
    selectTower(padIndex);
    syncNow();
  }

  function localPoint(event: React.PointerEvent<HTMLCanvasElement>): {
    x: number;
    y: number;
  } {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function handlePointerDown(
    event: React.PointerEvent<HTMLCanvasElement>,
  ): void {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    void audioRef.current?.unlock().catch(() => {});
    const p = localPoint(event);
    pointersRef.current.set(event.pointerId, p);
    event.currentTarget.setPointerCapture(event.pointerId);
    const drag = dragRef.current;
    if (pointersRef.current.size === 1) {
      drag.moved = false;
      drag.startX = p.x;
      drag.startY = p.y;
      drag.lastX = p.x;
      drag.lastY = p.y;
      drag.pinchDistance = 0;
      const pad = rendererRef.current?.pickPad(p.x, p.y) ?? null;
      rendererRef.current?.setHoverPad(pad);
    } else if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      drag.pinchDistance = Math.hypot(
        points[0]!.x - points[1]!.x,
        points[0]!.y - points[1]!.y,
      );
      drag.moved = true;
    }
  }

  function handlePointerMove(
    event: React.PointerEvent<HTMLCanvasElement>,
  ): void {
    const p = localPoint(event);
    const drag = dragRef.current;
    const pointers = pointersRef.current;

    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, p);

    if (pointers.size >= 2) {
      const points = [...pointers.values()];
      const distance = Math.hypot(
        points[0]!.x - points[1]!.x,
        points[0]!.y - points[1]!.y,
      );
      if (drag.pinchDistance > 0) {
        rendererRef.current?.zoomAt(
          distance / drag.pinchDistance,
          (points[0]!.x + points[1]!.x) / 2,
          (points[0]!.y + points[1]!.y) / 2,
        );
      }
      drag.pinchDistance = distance;
      return;
    }

    if (pointers.size === 1) {
      if (!drag.moved && Math.hypot(p.x - drag.startX, p.y - drag.startY) > 6) {
        drag.moved = true;
      }
      if (drag.moved) {
        rendererRef.current?.panBy(p.x - drag.lastX, p.y - drag.lastY);
      }
      drag.lastX = p.x;
      drag.lastY = p.y;
    }

    const pad = rendererRef.current?.pickPad(p.x, p.y) ?? null;
    rendererRef.current?.setHoverPad(pad);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>): void {
    const p = localPoint(event);
    const drag = dragRef.current;
    pointersRef.current.delete(event.pointerId);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // pointer already released
    }

    if (pointersRef.current.size === 0 && !drag.moved) {
      const renderer = rendererRef.current;
      const game = gameRef.current;
      const pad = renderer?.pickPad(p.x, p.y) ?? null;
      if (pad !== null) {
        placeOrSelect(pad);
      } else {
        const sceneryId = renderer?.pickScenery(p.x, p.y) ?? null;
        if (sceneryId !== null && game) {
          const result = game.focusScenery(sceneryId);
          setNotice(
            result.focused
              ? "Towers focusing filler — click another target to switch"
              : "Filler is no longer available",
          );
          syncNow();
        } else {
          const enemy = renderer?.pickEnemy(p.x, p.y) ?? null;
          if (enemy !== null && game) {
            game.focusEnemy(enemy);
            setNotice("Towers focusing enemy");
            syncNow();
          } else {
            clearSelection();
          }
        }
      }
    } else if (pointersRef.current.size === 1) {
      const remaining = [...pointersRef.current.values()][0]!;
      drag.lastX = remaining.x;
      drag.lastY = remaining.y;
      drag.startX = remaining.x;
      drag.startY = remaining.y;
      drag.moved = true;
    }
    drag.pinchDistance = 0;
  }

  function handleWheel(event: React.WheelEvent<HTMLCanvasElement>): void {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    rendererRef.current?.zoomAt(
      Math.exp(-event.deltaY * 0.0012),
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
  }

  function togglePause(): void {
    const loop = loopRef.current;
    if (!loop) return;
    const next = !loop.paused;
    loop.setPaused(next);
    setPaused(next);
    playSound("ui");
  }

  function setGameSpeed(next: number): void {
    setSpeed(next);
    loopRef.current?.setSpeed(next);
    playSound("ui");
  }

  function cycleSpeed(): void {
    const speeds = [1, 2, 4, 8];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length] ?? 1;
    setGameSpeed(next);
  }

  function startGame(): void {
    const game = gameRef.current;
    if (!game?.startRun()) return;
    playSound("start");
    syncNow();
  }

  function startWaveNow(): void {
    const game = gameRef.current;
    if (!game || !game.startWave()) return;
    playSound("start");
    const loop = loopRef.current;
    if (loop?.paused) {
      loop.setPaused(false);
      setPaused(false);
    }
    syncNow();
  }

  function endRunNow(): void {
    const game = gameRef.current;
    if (!game?.endRun()) return;
    const loop = loopRef.current;
    loop?.setPaused(false);
    setPaused(false);
    syncNow();
  }

  function continueRun(): void {
    const game = gameRef.current;
    if (!game?.continueEndless()) return;
    loopRef.current?.setPaused(false);
    setPaused(false);
    syncNow();
  }

  function restart(): void {
    const game = new GameState({
      map: mapForRun(),
      autoStartWaves: autoWaveRef.current,
      scenerySeed: Math.floor(Math.random() * 0xffff_ffff),
    });
    gameRef.current = game;
    const loop = loopRef.current;
    if (loop) {
      loop.reset();
      loop.setSpeed(1);
      loop.setPaused(false);
    }
    (
      window as Window & {
        __coreline?: {
          game: GameState;
          loop: FixedStepLoop;
          audio?: AudioEngine;
        };
      }
    ).__coreline = {
      game,
      loop: loop ?? new FixedStepLoop(),
      audio: audioRef.current ?? undefined,
    };
    setSpeed(1);
    setPaused(false);
    setSelectedType(null);
    setSelectedPad(null);
    setSubmitted(false);
    setSubmitStatus("");
    phaseRef.current = "prep";
    rendererRef.current?.setGame(game);
    rendererRef.current?.setBuildType(null);
    rendererRef.current?.setSelectedPad(null);
    syncNow();
  }

  function upgradeSelected(): void {
    const game = gameRef.current;
    if (!game || selectedPad === null) return;
    if (!game.upgradeTower(selectedPad)) {
      setNotice("Upgrade unavailable");
      return;
    }
    playSound("upgrade");
    syncNow();
  }

  function sellSelected(): void {
    const game = gameRef.current;
    if (!game || selectedPad === null) return;
    if (!game.sellTower(selectedPad)) return;
    playSound("sell");
    clearSelection();
    syncNow();
  }

  function setTarget(mode: TargetMode): void {
    const game = gameRef.current;
    if (!game || selectedPad === null) return;
    game.setTargetMode(selectedPad, mode);
    syncNow();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        togglePause();
      } else if (event.key.toLowerCase() === "f") {
        cycleSpeed();
      } else if (event.key.toLowerCase() === "escape") {
        clearSelection();
      } else if (event.key.toLowerCase() === "u") {
        upgradeSelected();
      } else if (event.key.toLowerCase() === "x") {
        sellSelected();
      } else if (event.key.toLowerCase() === "m") {
        toggleMute();
      } else if (event.key.toLowerCase() === "t") {
        if (selectedTower) {
          const modes = ["first", "strongest", "weakest"] as const;
          const next =
            modes[
              (modes.indexOf(selectedTower.targetMode) + 1) % modes.length
            ]!;
          setTarget(next);
        }
      } else {
        const index = Number(event.key);
        if (index >= 1 && index <= TOWER_TYPES.length) {
          selectType(TOWER_TYPES[index - 1]!);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const phase = snapshot?.phase ?? "prep";
  const isPrep = phase === "prep";
  const isUnstarted = isPrep && snapshot !== null && !snapshot.runStarted;
  const showOverlay =
    phase === "milestone" ||
    phase === "victory" ||
    phase === "defeat" ||
    phase === "ended";
  const upgradePrice =
    selectedTower !== null
      ? upgradeCost(selectedTower.type, selectedTower.level)
      : null;
  const refund = selectedTower ? Math.floor(selectedTower.invested * 0.7) : 0;

  const selectedVisual = selectedTower
    ? (TOWER_LEVEL_VISUALS[selectedTower.type][selectedTower.level - 1] ??
      TOWER_LEVEL_VISUALS[selectedTower.type][0])
    : null;
  const selectedIconUrl = selectedVisual
    ? kenneyTileUrl(selectedVisual.turretTile)
    : selectedTower
      ? TOWER_UI_VISUALS[selectedTower.type].iconUrl
      : "";

  return (
    <main className="game-shell">
      <header className="game-hud">
        <div className="hud-stats">
          <div className="hud-stat core">
            <span>Core</span>
            <strong>{snapshot?.core ?? 20}</strong>
          </div>
          <div className="hud-stat">
            <span>Coins</span>
            <strong>{formatCompact(snapshot?.coins ?? 0)}</strong>
          </div>
          <div className="hud-stat">
            <span>Wave</span>
            <strong>{snapshot?.wave ?? 1}</strong>
          </div>
          <div className="hud-stat">
            <span>Score</span>
            <strong>{formatCompact(snapshot?.score ?? 0)}</strong>
          </div>
          <div className="hud-stat muted">
            <span>Enemies</span>
            <strong>{snapshot?.enemyCount ?? 0}</strong>
          </div>
        </div>
        <div className="hud-actions">
          <button
            className="btn compact"
            type="button"
            aria-label={`Game speed ${speed}x`}
            onClick={cycleSpeed}
          >
            {speed}x
          </button>
          <button className="btn compact" type="button" onClick={togglePause}>
            {paused ? "Resume" : "Pause"}
          </button>
          <button className="btn compact" type="button" onClick={toggleMute}>
            {muted ? "Muted" : "Sound"}
          </button>
          <button className="btn compact" type="button" onClick={openScores}>
            Scores
          </button>
          <button
            className="btn compact"
            type="button"
            onClick={() => setSettingsOpen(true)}
          >
            Settings
          </button>
          <button className="btn compact" type="button" onClick={restart}>
            Restart
          </button>
        </div>
      </header>

      {snapshot && snapshot.bossHp !== null && snapshot.bossMaxHp ? (
        <div className="boss-bar">
          <span>BOSS</span>
          <div className="boss-track">
            <div
              className="boss-fill"
              style={{
                width: `${Math.max(0, (snapshot.bossHp / snapshot.bossMaxHp) * 100)}%`,
              }}
            />
          </div>
        </div>
      ) : null}

      <section className="game-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="game-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => rendererRef.current?.setHoverPad(null)}
          onWheel={handleWheel}
          onContextMenu={(event) => {
            event.preventDefault();
            clearSelection();
          }}
        />
        {!rendererReady && !rendererError ? (
          <div className="game-loading">Preparing the battlefield…</div>
        ) : null}
        {rendererError ? (
          <div className="game-loading error">
            WebGL renderer unavailable: {rendererError}
          </div>
        ) : null}
        {notice ? <div className="notice">{notice}</div> : null}

        {isPrep && snapshot ? (
          <div className="wave-callout">
            <div>
              <span className="wave-callout-label">
                {!snapshot.runStarted
                  ? "READY"
                  : autoWave
                    ? "INCOMING"
                    : "WAVE READY"}
              </span>
              <strong>Wave {snapshot.wave}</strong>
              <small>
                {!snapshot.runStarted
                  ? "Build your defense, then start"
                  : `${
                      snapshot.nextWave
                        ? `${snapshot.nextWave.count} enemies${
                            snapshot.nextWave.boss ? " · boss" : ""
                          }`
                        : "preparing"
                    }${
                      autoWave
                        ? ` · starts in ${Math.max(
                            1,
                            Math.ceil(snapshot.nextWaveIn ?? 0),
                          )}s`
                        : " · start when ready"
                    }`}
              </small>
            </div>
            <button
              className="btn compact"
              type="button"
              onClick={() => setWaveInfoOpen(true)}
            >
              Wave info
            </button>
            {!snapshot.runStarted ? (
              <button
                className="btn primary compact"
                type="button"
                onClick={startGame}
              >
                Start game
              </button>
            ) : !autoWave ? (
              <button
                className="btn primary compact"
                type="button"
                onClick={startWaveNow}
              >
                Start wave
              </button>
            ) : null}
          </div>
        ) : null}

        {selectedTower ? (
          <aside className="tower-panel">
            <div className="tower-panel-head">
              <span
                className="tower-sprite-icon"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${selectedIconUrl})`,
                  borderColor: TOWER_ACCENT[selectedTower.type],
                  backgroundColor: `color-mix(in srgb, ${TOWER_ACCENT[selectedTower.type]} 16%, #eef2f6)`,
                }}
              />
              <strong>{TOWER_DEFS[selectedTower.type].name}</strong>
              <span className="tower-level">Lv {selectedTower.level}</span>
              <button
                className="icon-btn"
                type="button"
                onClick={clearSelection}
              >
                ×
              </button>
            </div>
            <div className="tower-stats">
              <span>DMG {formatCompact(selectedTower.damage)}</span>
              <span>RNG {Math.round(selectedTower.range)}</span>
              <span>
                {selectedTower.type === "laser"
                  ? "BEAM continuous"
                  : `RATE ${selectedTower.fireRate.toFixed(2)}/s`}
              </span>
            </div>
            <div className="target-row">
              {(Object.keys(TARGET_LABEL) as TargetMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`seg ${selectedTower.targetMode === mode ? "active" : ""}`}
                  onClick={() => setTarget(mode)}
                >
                  {TARGET_LABEL[mode]}
                </button>
              ))}
            </div>
            <div className="tower-actions">
              <button
                className="btn primary"
                type="button"
                disabled={
                  upgradePrice === null || (snapshot?.coins ?? 0) < upgradePrice
                }
                onClick={upgradeSelected}
              >
                {upgradePrice === null
                  ? "Max level"
                  : `Upgrade · ${upgradePrice}`}
              </button>
              <button className="btn" type="button" onClick={sellSelected}>
                Sell · {refund}
              </button>
            </div>
          </aside>
        ) : null}

        {showOverlay ? (
          <div className="game-overlay">
            <div className="overlay-card">
              {phase === "milestone" ? (
                <>
                  <p className="eyebrow">MILESTONE · WAVE {snapshot?.wave}</p>
                  <h2>Wave cleared</h2>
                  <p className="muted">Coins, score, and +1 Core awarded.</p>
                  <button
                    className="btn primary"
                    type="button"
                    onClick={continueRun}
                  >
                    Continue
                  </button>
                </>
              ) : null}
              {phase === "victory" ? (
                <>
                  <p className="eyebrow">VICTORY MILESTONE</p>
                  <h2>Wave 50 cleared</h2>
                  <p className="muted">
                    Score {formatCompact(snapshot?.score ?? 0)}. The line holds.
                  </p>
                  <div className="overlay-actions">
                    <button
                      className="btn primary"
                      type="button"
                      onClick={continueRun}
                    >
                      Continue endless
                    </button>
                    <button className="btn" type="button" onClick={endRunNow}>
                      End run & submit
                    </button>
                  </div>
                </>
              ) : null}
              {phase === "defeat" || phase === "ended" ? (
                <>
                  <p className="eyebrow">
                    {phase === "defeat" ? "CORE BREACHED" : "RUN COMPLETE"}
                  </p>
                  <h2>{phase === "defeat" ? "Run ended" : "Run complete"}</h2>
                  <p className="muted">
                    Wave {snapshot?.wave} · Score{" "}
                    {formatCompact(snapshot?.score ?? 0)} ·{" "}
                    {snapshot?.kills ?? 0} kills
                  </p>
                  <p className="best-line">
                    Personal best {formatCompact(best.score)} · Wave {best.wave}
                  </p>
                  <label className="name-field">
                    <span>Name for the board</span>
                    <input
                      value={playerName}
                      maxLength={16}
                      placeholder="Ada"
                      onChange={(event) => savePlayerName(event.target.value)}
                    />
                  </label>
                  <div className="overlay-actions">
                    <button
                      className="btn primary"
                      type="button"
                      onClick={submitRun}
                      disabled={submitted}
                    >
                      {submitted ? "Submitted" : "Submit score"}
                    </button>
                    <button className="btn" type="button" onClick={restart}>
                      New run
                    </button>
                  </div>
                  {submitStatus ? (
                    <p className="submit-status">{submitStatus}</p>
                  ) : null}
                  {board.length > 0 ? (
                    <div className="mini-board">
                      <span>Local top 5</span>
                      {board.slice(0, 5).map((entry, index) => (
                        <div
                          className="mini-row"
                          key={`${entry.createdAt}-${entry.name}`}
                        >
                          <span>
                            {index + 1}. {entry.name}
                          </span>
                          <strong>{formatCompact(entry.score)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {paused && !showOverlay ? (
          <div className="game-overlay">
            <div className="overlay-card">
              <p className="eyebrow">PAUSED</p>
              <h2>Take a breath</h2>
              <div className="overlay-actions">
                <button
                  className="btn primary"
                  type="button"
                  onClick={togglePause}
                >
                  Resume
                </button>
                <button className="btn" type="button" onClick={endRunNow}>
                  End run & submit
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {scoresOpen ? (
          <div className="game-overlay scores-overlay">
            <div className="overlay-card">
              <p className="eyebrow">LEADERBOARD</p>
              <h2>Top scores</h2>
              <div className="score-tabs">
                <button
                  type="button"
                  className={`seg ${scoresTab === "local" ? "active" : ""}`}
                  onClick={() => setScoresTab("local")}
                >
                  Local
                </button>
                <button
                  type="button"
                  className={`seg ${scoresTab === "global" ? "active" : ""}`}
                  onClick={() => setScoresTab("global")}
                >
                  Global
                </button>
              </div>
              <p className="scores-status">{scoresStatus}</p>
              <div className="score-list">
                {(scoresTab === "local" ? board : globalBoard).length === 0 ? (
                  <p className="muted">No scores yet.</p>
                ) : (
                  (scoresTab === "local" ? board : globalBoard).map(
                    (entry, index) => (
                      <div
                        className="score-row"
                        key={`${entry.createdAt}-${entry.name}`}
                      >
                        <span className="score-rank">{index + 1}</span>
                        <span className="score-name">{entry.name}</span>
                        <span className="score-wave">W{entry.wave}</span>
                        <strong>{formatCompact(entry.score)}</strong>
                      </div>
                    ),
                  )
                )}
              </div>
              <div className="overlay-actions">
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => setScoresOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {settingsOpen ? (
          <div className="game-overlay">
            <div className="overlay-card">
              <p className="eyebrow">SETTINGS</p>
              <h2>Focus behavior</h2>
              <div className="settings-row">
                <div>
                  <strong>Auto-pause on focus loss</strong>
                  <small>
                    Pause when the tab/window loses focus. Turn off if you want
                    the wave to keep running in the background.
                  </small>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${autoPause ? "on" : ""}`}
                  aria-label="Auto-pause on focus loss"
                  aria-pressed={autoPause}
                  onClick={toggleAutoPause}
                >
                  {autoPause ? "On" : "Off"}
                </button>
              </div>
              <div className="settings-row">
                <div>
                  <strong>Auto-start waves</strong>
                  <small>
                    Show the incoming-wave notice for 2 seconds and start
                    automatically. Turn off to use the Start wave button.
                  </small>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${autoWave ? "on" : ""}`}
                  aria-label="Auto-start waves"
                  aria-pressed={autoWave}
                  onClick={toggleAutoWave}
                >
                  {autoWave ? "On" : "Off"}
                </button>
              </div>
              <div className="overlay-actions">
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {waveInfoOpen ? (
          <div className="game-overlay">
            <div className="overlay-card">
              <p className="eyebrow">WAVE INTEL</p>
              <h2>
                Wave {snapshot?.nextWave?.wave ?? snapshot?.wave ?? 1}
                {snapshot?.nextWave?.boss ? " · BOSS" : ""}
              </h2>
              {snapshot?.nextWave ? (
                <>
                  <p className="muted">
                    {snapshot.nextWave.count} spawns ·{" "}
                    {snapshot.nextWave.groups.length} enemy groups
                  </p>
                  <div className="wave-groups">
                    {snapshot.nextWave.groups.map((group) => (
                      <div
                        className="wave-group"
                        key={`${group.enemy}-${group.name}`}
                      >
                        <span>{group.name}</span>
                        <strong>×{group.count}</strong>
                      </div>
                    ))}
                  </div>
                  {snapshot.nextWave.boss ? (
                    <p className="boss-warning">
                      Boss wave: high armor, 50% slow resistance, and escorts.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="muted">No wave intel available.</p>
              )}
              <div className="overlay-actions">
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => setWaveInfoOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <footer className="game-dock">
        <div className="build-bar" role="toolbar" aria-label="Build towers">
          {TOWER_TYPES.map((type, index) => {
            const def = TOWER_DEFS[type];
            const affordable = (snapshot?.coins ?? 0) >= def.baseCost;
            return (
              <button
                key={type}
                type="button"
                className={`build-card ${selectedType === type ? "active" : ""} ${
                  affordable ? "" : "unaffordable"
                }`}
                onClick={() => selectType(type)}
                aria-pressed={selectedType === type}
              >
                <span
                  className="tower-sprite-icon"
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${TOWER_UI_VISUALS[type].iconUrl})`,
                    borderColor: TOWER_ACCENT[type],
                    backgroundColor: `color-mix(in srgb, ${TOWER_ACCENT[type]} 14%, #eef2f6)`,
                  }}
                />
                <span className="build-name">
                  {index + 1}. {def.name}
                </span>
                <small>{def.baseCost}</small>
              </button>
            );
          })}
        </div>
        <div className="wave-control">
          <div className="wave-copy">
            <strong>
              {isUnstarted
                ? "Deploy"
                : `Wave ${snapshot?.wave ?? 1}${
                    isPrep ? (autoWave ? " incoming" : " ready") : ""
                  }`}
            </strong>
            <small>
              {isUnstarted
                ? "Build towers, then start"
                : isPrep
                  ? `${
                      autoWave
                        ? `${Math.max(1, Math.ceil(snapshot?.nextWaveIn ?? 0))}s · `
                        : ""
                    }${snapshot?.nextWave?.count ?? 0} enemies${
                      snapshot?.nextWave?.boss ? " · boss" : ""
                    }`
                  : `${snapshot?.enemyCount ?? 0} active`}
            </small>
          </div>
          <button
            className="btn"
            type="button"
            onClick={() => setWaveInfoOpen(true)}
          >
            Wave info
          </button>
          {isUnstarted ? (
            <button className="btn primary" type="button" onClick={startGame}>
              Start game
            </button>
          ) : isPrep && !autoWave ? (
            <button
              className="btn primary"
              type="button"
              onClick={startWaveNow}
            >
              Start wave
            </button>
          ) : null}
        </div>
      </footer>

      {needsLandscape ? (
        <div className="rotate-gate">
          <div className="rotate-card">
            <div className="rotate-phone" aria-hidden="true" />
            <p className="eyebrow">CORE LINE</p>
            <h2>Turn to landscape</h2>
            <p className="muted">
              The battlefield needs the wider screen. Rotate your device, or try
              the landscape lock where your browser supports it.
            </p>
            <div className="overlay-actions">
              <button
                className="btn primary"
                type="button"
                onClick={() => void requestLandscape()}
              >
                Go landscape
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => setNeedsLandscape(false)}
              >
                Play in portrait
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
