"use client";

import { useEffect, useRef, useState } from "react";
import { GAME_NAME, IS_NATIVE, isIPad, pageHref } from "@/lib/brand";
import { COLS, ROWS, B, CLEAR_ANIM, FALL_BASE, Engine, P, RGB, COLOR_NAMES, DIFFICULTY, REQUEST_PAYS, type Difficulty, type EngineOpts, type Piece, type Shout as Said } from "@/lib/engine";
import { createPixiRenderer, type PaintRenderer } from "@/lib/pixiRenderer";
import { haptic, setHaptics } from "@/lib/haptics";
import Paywall from "@/components/Paywall";
import { FREE, useStore } from "@/lib/store";
import Onboarding from "@/components/Onboarding";
import { useBoardGestures } from "@/components/useBoardGestures";
import { board, qualifies, withScore, PERIODS, type Period } from "@/lib/scores";
import Shout from "@/components/Shout";
import ScoringGuide from "@/components/ScoringGuide";
import { Sfx, PACKS, AMBIENCES, type PackId, type AmbienceId } from "@/lib/sfx";
import {
  THEMES, PUZZLES, SCORE_TABS, defaultSave, loadSave, persistSave,
  dailySeed, dailyKey,
  type SaveData, type Theme, type PuzzleDef,
} from "@/lib/meta";

const SCALE = 4; // canvas pixels per grid cell, before device pixel ratio

type Screen = "menu" | "themes" | "puzzles" | "settings" | "scores" | "rules" | "play" | "name" | "over";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -!";

type Mode = "classic" | "levels" | "zen" | "rush" | "daily" | "puzzle";
type EndKind = "win" | "lose" | "full" | "end";

interface Setup {
  mode: Mode;
  puzzle?: PuzzleDef;
  difficulty?: Difficulty; // only on the modes that offer a choice
  day?: string; // the board a Daily counts for: the day it was started
}

/** Daily has to be the same for everyone, and each puzzle is tuned by hand. */
const hasDifficulty = (mode: Mode) => mode !== "daily" && mode !== "puzzle";

const DIFFICULTY_BLURB: Record<Difficulty, string> = {
  easy: "slower, pops sooner, half points",
  normal: "the classic pour",
  hard: "faster, bigger pops, double points",
};

function rainbow(t: number): [number, number, number] {
  const h = (t % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] =
    h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x]
    : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
  return [r * 255, g * 255, b * 255];
}

function engineOpts(setup: Setup): EngineOpts {
  switch (setup.mode) {
    case "classic": return { ramp: true, baseSpeed: FALL_BASE * 0.8 };
    case "levels": return { levels: true, baseSpeed: FALL_BASE * 0.85 };
    case "zen": return { zen: true, requests: true, baseSpeed: FALL_BASE * 0.8 };
    case "rush": return { ramp: true, baseSpeed: FALL_BASE * 2.2 };
    case "daily": return { ramp: true, seed: dailySeed(), fixedPieces: true };
    case "puzzle": {
      const p = setup.puzzle!;
      return {
        seed: p.seed, budget: p.budget, targets: p.targets,
        palette: p.palette, noClears: true, mixBoost: 2, stir: true,
      };
    }
  }
}

const runName = (setup: Setup) =>
  setup.puzzle?.name ?? MODE_LABEL[setup.mode]
    + (setup.difficulty && setup.difficulty !== "normal" ? `, ${DIFFICULTY[setup.difficulty].name}` : "");

const MODE_LABEL: Record<Mode, string> = {
  classic: "Classic", levels: "Levels", zen: "Zen", rush: "Rush",
  daily: "Daily", puzzle: "Puzzle",
};

// Each mode is a paint chip on the menu, in one of the game's own paints,
// numbered like the cards at a paint counter.
const MODE_CHIPS: [Mode, string, string, string][] = [
  ["classic", "endless, speeds up", "#e5344a", "01"],
  ["zen", "no losing, just paint", "#3ec96e", "02"],
  ["levels", "climb the ranks", "#f77f3a", "03"],
  ["rush", "twice the pour", "#2f7fe8", "04"],
  ["daily", "same paint for everyone", "#f7c948", "05"],
];

// Tiles carry dark text, so the two deepest paints are lifted a little.
const TILE_TINT: Record<string, string> = { "#e5344a": "#f0586b", "#2f7fe8": "#5a9bf2", "#9b4fd6": "#b47fe6" };

// Line icons for the app, drawn on a 24px grid.
const ICONS = {
  back: "M15 5l-7 7 7 7",
  pause: "M9 6v12M15 6v12",
  help: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.200-1.500 2.400M12 17.500v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  trophy: "M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.500c0 3 1.500 4.500 3.700 4.700M16 6h3.500c0 3-1.500 4.500-3.700 4.700M12 14v4M8.500 20h7",
  brush: "M20 4l-9 9M11 13c-2.500-1-5 .5-5 3 0 1.500-.8 2.500-2.500 3 3 1.800 8.500 1 8.500-3 0-1.200-.300-2.200-1-3",
  sliders: "M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
  drag: "M4 12h16M7 8.500L3.500 12 7 15.500M17 8.500l3.500 3.500-3.500 3.500",
  tap: "M19 12a7 7 0 1 1-2.500-5.400M17 3v4h-4",
  down: "M12 4v12M7 11.500l5 5 5-5M6 20h12",
  up: "M12 20V6M7 10.500l5-5 5 5",
  play: "M8 5.500v13l10.500-6.500z",
  sound: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  mute: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5",
  again: "M5 12a7 7 0 1 0 2.500-5.400M7 3v4h4",
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Paint drops a run earns, however it ended. */
const dropsFor = (score: number) => Math.floor(score / 100);

const osCalm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function PaintrisGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nextRef = useRef<HTMLCanvasElement>(null);
  const holdRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const sfxRef = useRef<Sfx>(new Sfx());
  const glossRef = useRef<PaintRenderer | null>(null);
  const ctx2dRef = useRef<CanvasRenderingContext2D | null>(null);
  const setupRef = useRef<Setup>({ mode: "classic" });
  const screenRef = useRef<Screen>("menu");

  const [screen, setScreenState] = useState<Screen>("menu");
  const backTo = useRef<Screen>("menu");
  const backRef = useRef(() => {});
  // start from defaults so SSR and first client render agree, then hydrate
  // the real save from localStorage after mount
  const [save, setSave] = useState<SaveData>(defaultSave);
  // the app holds its menu back until the save is in, so scores and the
  // first-launch screens never pop in late
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const saved = loadSave();
    setSave(saved);
    setInitials(saved.initials.padEnd(3).slice(0, 3).split(""));
    setLoaded(true);
  }, []);
  // Persist on change, skipping the pre-hydration render so the defaults
  // never overwrite a real save.
  const hydrated = useRef(false);
  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    persistSave(save);
  }, [save]);
  const emptyHud = {
    score: 0, shout: null as Said | null, bomb: false,
    piecesLeft: null as number | null,
    flooding: false,
    level: 0, levelPct: 0,
    request: 0, requestsDone: 0, idle: false,
    progress: [] as { color: number; pct: number; target: number }[],
  };
  const [hud, setHud] = useState(emptyHud);
  const [result, setResult] = useState<{ kind: EndKind; score: number; earned: number; best: number }>({
    kind: "end", score: 0, earned: 0, best: 0,
  });
  // arcade-style initials entry, remembered between runs this session
  const [initials, setInitials] = useState(["A", "A", "A"]);
  const [slot, setSlot] = useState(0);
  const [scoreTab, setScoreTab] = useState("classic");
  const [period, setPeriod] = useState<Period>("all");
  const [pauseView, setPauseView] = useState<"main" | "help" | "options">("main");
  const [sureAgain, setSureAgain] = useState(false); // Start over asks twice
  const boardRef = useRef<HTMLDivElement>(null);
  const pendingKey = useRef<string | null>(null);
  // Paused when the player leaves the tab — a phone call shouldn't cost a run.
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const gestures = useBoardGestures(engineRef, canvasRef,
    () => screenRef.current === "play" && !pausedRef.current);
  useEffect(() => { setHaptics(save.haptics); }, [save.haptics]);

  // App only: what the one-time purchase opens up. On the website `full` is
  // always true, so nothing below ever locks.
  const store = useStore();
  const [paywall, setPaywall] = useState(false);
  const [restoreNote, setRestoreNote] = useState("");
  const scoreKick = useRef({ score: 0, n: 0 });
  const locked = (kind: keyof typeof FREE, id: string) => !store.full && !FREE[kind].includes(id);
  // A refunded purchase shouldn't leave paid choices switched on.
  useEffect(() => {
    if (!loaded || !store.checked || store.full) return;
    setSave((prev) => ({
      ...prev,
      theme: FREE.themes.includes(prev.theme) ? prev.theme : "midnight",
      soundPack: FREE.packs.includes(prev.soundPack) ? prev.soundPack : "zen",
      lastPack: FREE.packs.includes(prev.lastPack) ? prev.lastPack : "zen",
      ambience: FREE.ambiences.includes(prev.ambience) ? prev.ambience : "night",
    }));
  }, [loaded, store.checked, store.full]);

  const theme: Theme = THEMES.find((t) => t.id === save.theme) ?? THEMES[0];
  const themeRef = useRef(theme);
  themeRef.current = theme;

  // Keep the audio engine in step with the saved pack, and play one sound on
  // change so you hear what you picked.
  const prevPack = useRef<PackId | null>(null);
  useEffect(() => {
    const sfx = sfxRef.current;
    sfx.pack = save.soundPack;
    if (save.soundPack !== "off") {
      sfx.ensure();
      if (prevPack.current !== null) sfx.land();
    }
    sfx.setAmbience(save.soundPack === "zen" && screenRef.current === "play");
    prevPack.current = save.soundPack;
  }, [save.soundPack]);

  // The background bed layers under any pack, but Silent is a master mute —
  // it stops the music too. The choice is remembered, so leaving Silent
  // brings the same bed back.
  useEffect(() => {
    const sfx = sfxRef.current;
    const want = save.soundPack === "off" ? "off" : save.ambience;
    if (want !== "off") sfx.ensure();
    if (sfx.ambience !== want) sfx.setAmbient(want);
  }, [save.ambience, save.soundPack]);

  const setScreen = (s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  };

  // Leaving the tab pauses the run rather than letting it play on unseen.
  useEffect(() => {
    const leave = () => {
      if (screenRef.current !== "play" || pausedRef.current) return;
      pausedRef.current = true;
      setPaused(true);
      sfxRef.current.setAmbience(false);
      sfxRef.current.suspend();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        leave();
        // Menus play the background track too, and it shouldn't carry on
        // in another tab or app. A paused run stays silent until Resume.
        sfxRef.current.suspend();
      } else if (screenRef.current !== "play") {
        sfxRef.current.resume();
      }
    };
    // Only a genuine loss of focus counts — a stray blur while the window is
    // still focused shouldn't interrupt a run.
    const onBlur = () => {
      if (!document.hasFocus()) leave();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", leave);
    };
  }, []);

  const resume = () => {
    setPaused(false);
    pausedRef.current = false;
    const sfx = sfxRef.current;
    sfx.resume();
    sfx.setAmbience(save.soundPack === "zen");
  };

  // Takes an updater so rapid clicks compose instead of overwriting each
  // other with a stale snapshot; the effect above writes it to storage.
  const updateSave = (fn: (prev: SaveData) => SaveData) => setSave(fn);
  const coachLands = useRef(0);

  // Each mode keeps its own high score; dailies are per-day and each puzzle
  // tracks separately, since they're distinct challenges.
  const bestKey = (setup: Setup) =>
    setup.mode === "daily"
      ? setup.day ?? dailyKey()
      : setup.mode === "puzzle" && setup.puzzle
        ? `puzzle-${setup.puzzle.id}`
        : setup.mode;

  const scoreboard = (setup: Setup) =>
    setup.mode === "puzzle" && setup.puzzle ? `puzzle-${setup.puzzle.id}` : setup.mode;

  /** Put a run in the score tables. The one place a score is saved, so an
   *  online leaderboard can hook in here. */
  const saveRun = (key: string, score: number, name: string) => {
    if (score <= 0) return;
    const { difficulty } = setupRef.current;
    updateSave((prev) => ({
      ...prev,
      best: { ...prev.best, [key]: Math.max(prev.best[key] ?? 0, score) },
      scores: { ...prev.scores, [key]: withScore(prev.scores[key], { name, score, at: Date.now(), difficulty }) },
    }));
  };

  const endGame = (kind: EndKind) => {
    if (screenRef.current !== "play") return;
    const e = engineRef.current;
    if (!e) return;
    // Stop the run for good. Without this the engine kept spawning and
    // scoring in the background after you walked away, and the panel counter
    // carried on climbing on the menu.
    e.finish();
    setPaused(false);
    pausedRef.current = false;
    sfxRef.current.setAmbience(false);
    const setup = setupRef.current;
    const puzzleId = setup.puzzle?.id;
    const firstClear = kind === "win" && puzzleId != null && !save.puzzlesDone.includes(puzzleId);
    const earned = dropsFor(e.score) + (firstClear ? 250 : 0);
    const key = bestKey(setup);
    const best = Math.max(save.best[key] ?? 0, e.score);

    updateSave((prev) => ({
      ...prev,
      drops: prev.drops + earned,
      best: { ...prev.best, [key]: Math.max(prev.best[key] ?? 0, e.score) },
      puzzlesDone:
        firstClear && puzzleId != null && !prev.puzzlesDone.includes(puzzleId)
          ? [...prev.puzzlesDone, puzzleId]
          : prev.puzzlesDone,
    }));
    setResult({ kind, score: e.score, earned, best });
    // earned a place on the board? take their initials first, arcade style
    if (qualifies(save.scores, key, e.score)) {
      pendingKey.current = key;
      slotRef.current = 0;
      setSlot(0);
      nameAt.current = performance.now();
      setScreen("name");
    } else {
      pendingKey.current = null;
      // not an all-time best, but it can still count for today or this week
      saveRun(key, e.score, save.initials);
      setScreen("over");
    }
  };
  const endGameRef = useRef(endGame);
  endGameRef.current = endGame;

  // The board takes a blow in proportion to what hit it: a slammed piece
  // nudges it down, a chain of pops jolts it, the bomb shoves it hard. Out
  // fast, back past where it started, then settled. Not in calm motion.
  const shake = (size: number, down = false) => {
    if (save.reducedMotion || osCalm()) return;
    const ys = down ? [0, 1, -0.35, 0.1, 0] : [0, 1, -0.85, 0.55, -0.3, 0];
    const xs = down ? [0, 0, 0, 0, 0] : [0, -0.45, 0.6, -0.3, 0.15, 0];
    boardRef.current?.animate(
      ys.map((y, i) => ({ transform: `translate(${xs[i] * size}px, ${y * size}px)` })),
      { duration: down ? 180 : 260 + size * 22, easing: "ease-out" });
  };

  const startGame = (chosen: Setup) => {
    if (locked("modes", chosen.mode)) return setPaywall(true);
    const setup = { ...chosen, difficulty: hasDifficulty(chosen.mode) ? save.difficulty : undefined, day: dailyKey() };
    sfxRef.current.ensure();
    setupRef.current = setup;
    // the phone's own Reduce Motion counts as Calm motion: no freezes, softer
    // flashes, fewer sparks
    const e = new Engine({ ...engineOpts(setup), difficulty: setup.difficulty, calm: save.reducedMotion || osCalm() });
    e.onEvent = (ev, n) => {
      // Impact in proportion: a set-down is quiet, a slam lands with weight,
      // and pops grow from a tap to a jolt as the chain climbs.
      if (ev === "land" || ev === "blast" || ev === "boom") {
        // the first-game hints go once a few pieces have been set down
        if (++coachLands.current === 3) updateSave((prev) => (prev.coached ? prev : { ...prev, coached: true }));
      }
      if (ev === "land") {
        const slam = Math.min(1, (n ?? 0) / 160);
        if (slam > 0.15) {
          // a whoosh as it falls, then the thud a beat later on impact
          sfxRef.current.whoosh(slam);
          setTimeout(() => sfxRef.current.land(0.55 + 0.45 * slam), 45);
          haptic(slam > 0.6 ? "medium" : "light");
          shake(1.5 + 2.5 * slam, true);
        } else sfxRef.current.land(0.55);
      }
      // a rush of air, then the blast a beat later, with the flash and buzz
      if (ev === "boom") { sfxRef.current.whoosh(0.8); setTimeout(() => sfxRef.current.boom(), 45); haptic("medium"); shake(4); }
      if (ev === "blast") { sfxRef.current.whoosh(1); setTimeout(() => sfxRef.current.blast(), 45); haptic("success"); shake(7); }
      if (ev === "clear") {
        const chain = n ?? 1;
        sfxRef.current.clear(3 + chain);
        haptic(chain >= 3 ? "success" : chain === 2 ? "medium" : "light");
        if (chain >= 2) shake(chain >= 3 ? 3.5 : 2);
      }
      if (ev === "level") sfxRef.current.level();
      if (ev === "win") { sfxRef.current.clear(8); endGameRef.current("win"); }
      if (ev === "over") endGameRef.current(setupRef.current.mode === "puzzle" ? "lose" : "full");
    };
    e.spawn();
    setPaused(false);
    pausedRef.current = false;
    engineRef.current = e;
    if (typeof window !== "undefined") (window as unknown as { __paintris: Engine }).__paintris = e;
    sfxRef.current.setAmbience(save.soundPack === "zen");
    setScreen("play");
  };

  // Every pause opens on the same simple menu.
  useEffect(() => {
    if (!paused) return;
    setPauseView("main");
    setSureAgain(false);
    engineRef.current?.releaseAll();
    // or a word cut short by the pause would play again on resume
    if (engineRef.current) engineRef.current.shout = null;
    setHud((h) => ({ ...h, shout: null }));
  }, [paused]);

  const startOver = () => {
    if (!sureAgain) return setSureAgain(true);
    const e = engineRef.current;
    if (e) {
      e.finish();
      saveRun(bestKey(setupRef.current), e.score, save.initials);
      updateSave((prev) => ({ ...prev, drops: prev.drops + dropsFor(e.score) }));
    }
    startGame(setupRef.current);
  };

  const pause = () => {
    pausedRef.current = true;
    setPaused(true);
    sfxRef.current.suspend();
  };

  const setPack = (pack: PackId) => updateSave((prev) => ({
    ...prev,
    soundPack: pack,
    lastPack: pack !== "off" ? pack : prev.soundPack !== "off" ? prev.soundPack : prev.lastPack,
  }));
  const audioOn = save.soundPack !== "off";
  const toggleAudio = () => setPack(audioOn ? "off" : save.lastPack === "off" ? "zen" : save.lastPack);
  const cyclePack = () => {
    const i = PACKS.findIndex((p) => p.id === save.soundPack);
    setPack(PACKS[(i + 1) % PACKS.length].id);
  };

  // slotRef is the immediate source of truth: consecutive keystrokes land in
  // consecutive slots even if React hasn't re-rendered between them.
  const slotRef = useRef(0);
  const gotoSlot = (i: number) => {
    slotRef.current = Math.max(0, Math.min(2, i));
    setSlot(slotRef.current);
  };

  const bumpLetter = (i: number, dir: 1 | -1) => {
    gotoSlot(i);
    setInitials((prev) => {
      const next = [...prev];
      const at = ALPHABET.indexOf(next[i]);
      next[i] = ALPHABET[(at + dir + ALPHABET.length) % ALPHABET.length];
      return next;
    });
  };

  const typeLetter = (ch: string) => {
    const i = slotRef.current;
    setInitials((prev) => {
      const next = [...prev];
      next[i] = ch;
      return next;
    });
    gotoSlot(i + 1);
  };

  const submitName = () => {
    const key = pendingKey.current;
    pendingKey.current = null;
    if (key) {
      const name = initials.join("").trim() || "AAA";
      updateSave((prev) => ({ ...prev, initials: name }));
      saveRun(key, result.score, name);
    }
    setScreen("over");
  };
  // The key handler outlives a render, so it goes through these to act on the
  // current save rather than the one it was set up with.
  const startGameRef = useRef(startGame);
  startGameRef.current = startGame;
  const resumeRef = useRef(resume);
  resumeRef.current = resume;
  const nameAt = useRef(0); // when the initials screen came up
  const submitNameRef = useRef(submitName);
  submitNameRef.current = submitName;

  const buyOrSelectTheme = (t: Theme) => {
    updateSave((prev) => {
      if (prev.unlocked.includes(t.id)) return { ...prev, theme: t.id };
      if (prev.drops < t.cost) return prev;
      return {
        ...prev,
        drops: prev.drops - t.cost,
        unlocked: [...prev.unlocked, t.id],
        theme: t.id,
      };
    });
  };

  // render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pixels = new Uint8ClampedArray(COLS * ROWS * 4);
    let img: ImageData | null = null;

    // Per-cell brightness jitter for paint texture. Keep it subtle — too much
    // and each simulation cell reads as a visible pixel.
    const noise = new Float32Array(COLS * ROWS);
    for (let i = 0; i < noise.length; i++) noise[i] = 0.94 + Math.random() * 0.12;

    let raf = 0;
    let alive = true;

    // PixiJS presentation; plain 2D canvas when WebGL is unavailable
    createPixiRenderer(canvas, COLS, ROWS, SCALE, pixels).then((r) => {
      if (!alive) {
        r?.destroy();
        return;
      }
      if (r) {
        glossRef.current = r;
      } else {
        canvas.width = COLS;
        canvas.height = ROWS;
        canvas.style.imageRendering = "pixelated";
        ctx2dRef.current = canvas.getContext("2d");
        img = ctx2dRef.current ? new ImageData(pixels, COLS, ROWS) : null;
      }
    });

    // The simulation runs on an interval clock, not rAF, so paint keeps
    // flowing when the window is occluded and the browser throttles
    // animation frames. The engine regulates its own 60Hz internally.
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    // Several frames can pass in one step on a slow phone, so this counts
    // frames since the last update: waiting to land on an exact multiple of
    // ten could skip every one of them and leave the score frozen.
    let shownFor: Engine | null = null, shownAt = 0;
    const sim = setInterval(() => {
      const e = engineRef.current;
      if (!e || pausedRef.current) return;
      e.step();
      if (e !== shownFor || e.frame - shownAt >= 10) {
        shownFor = e;
        shownAt = e.frame;
        setHud({
          score: e.score, shout: e.shout, bomb: e.bombNext || e.piece?.color === P.Bomb,
          piecesLeft: e.piecesLeft, flooding: e.flooding, progress: e.progress,
          level: e.opts.levels ? e.level : 0,
          request: e.request, requestsDone: e.requestsDone, idle: e.idle,
          levelPct: e.opts.levels
            ? Math.max(0, Math.min(100, ((e.score - e.levelFrom) / (e.levelAt - e.levelFrom)) * 100))
            : 0,
        });
      }
    }, 1000 / 60);

    const render = () => {
      if (!alive) return;
      raf = requestAnimationFrame(render);

      const e = engineRef.current;
      const th = themeRef.current;
      const d = pixels;
      const t = performance.now() * 0.15;
      const [bgTop, bgBot] = [th.bgTop, th.bgBot];

      for (let y = 0; y < ROWS; y++) {
        const mix = y / ROWS;
        const br = bgTop[0] + (bgBot[0] - bgTop[0]) * mix;
        const bg = bgTop[1] + (bgBot[1] - bgTop[1]) * mix;
        const bb = bgTop[2] + (bgBot[2] - bgTop[2]) * mix;
        for (let x = 0; x < COLS; x++) {
          const i = y * COLS + x;
          const o = i * 4;
          const c = e ? e.grid[i] : P.Empty;
          if (c === P.Empty) {
            d[o] = br; d[o + 1] = bg; d[o + 2] = bb; d[o + 3] = 0;
            continue;
          }
          let [r, g, b] = c === P.Rainbow ? rainbow(t + x * 4 + y * 4) : RGB[c];
          let n = noise[i];
          // glossy highlight on exposed paint surfaces
          if (y > 0 && e!.grid[i - COLS] === P.Empty) n *= 1.35;
          // special paints get their own shimmer
          if (c === P.Hot) n *= 1 + 0.3 * Math.sin(t * 0.35 + (i % 7));
          else if (c === P.Frozen && noise[i] > 1.06) n = 1.6;
          else if (c === P.Magnetic) n *= 1 + 0.12 * Math.sin(t * 0.2 + i * 0.3);
          else if (c === P.Mirror) n *= 1 + 0.15 * Math.sin(t * 0.25 + x * 0.5);
          if (e!.flash[i]) {
            // just hit: white for a few frames, fading back to its colour
            const p = e!.flash[i] / 5;
            r = r + (255 - r) * p; g = g + (255 - g) * p; b = b + (255 - b) * p;
          } else if (e!.clearing[i]) {
            // A popping zone winds up: it brightens steadily, shimmering,
            // to white just before it bursts, so the burst reads as the hit.
            const k = 1 - e!.clearing[i] / CLEAR_ANIM;
            const p = Math.min(1, k * k * 0.95 + (0.05 + 0.25 * k) * (Math.sin(t * 0.3 + i) * 0.5 + 0.5));
            r = r + (255 - r) * p; g = g + (255 - g) * p; b = b + (255 - b) * p;
          }
          d[o] = Math.min(255, r * n);
          d[o + 1] = Math.min(255, g * n);
          d[o + 2] = Math.min(255, b * n);
          d[o + 3] = 255;
        }
      }

      // Pixi draws the piece and its preview as crisp geometry; only the 2D
      // fallback bakes them into the low-res grid.
      const bakePiece = !glossRef.current;

      // landing preview: faint outline where the piece would splash down
      if (bakePiece && e?.piece) {
        const p = e.piece;
        const gdy = e.ghostDy();
        if (gdy > B) {
          const [r, g, b] = p.color === P.Rainbow ? rainbow(t) : RGB[p.color];
          for (const [bx, by] of p.blocks) {
            for (let y = 0; y < B; y++) {
              const gy = p.y + by * B + y + gdy;
              if (gy < 0 || gy >= ROWS) continue;
              const ring = y === 0 || y === B - 1;
              for (let x = 0; x < B; x++) {
                if (!ring && x !== 0 && x !== B - 1) continue;
                const gx = p.x + bx * B + x;
                if (gx < 0 || gx >= COLS) continue;
                const o = (gy * COLS + gx) * 4;
                d[o] = d[o] * 0.55 + r * 0.45;
                d[o + 1] = d[o + 1] * 0.55 + g * 0.45;
                d[o + 2] = d[o + 2] * 0.55 + b * 0.45;
              }
            }
          }
        }
      }

      // active piece on top
      if (bakePiece && e?.piece) {
        const p = e.piece;
        for (const [bx, by] of p.blocks) {
          const [r, g, b] = p.color === P.Rainbow
            ? rainbow(t + (bx * 2 + by) * 26)
            : RGB[p.color];
          for (let y = 0; y < B; y++) {
            const gy = p.y + by * B + y;
            if (gy < 0 || gy >= ROWS) continue;
            for (let x = 0; x < B; x++) {
              const gx = p.x + bx * B + x;
              if (gx < 0 || gx >= COLS) continue;
              const o = (gy * COLS + gx) * 4;
              const edge = y === 0 ? 1.3 : y === B - 1 ? 0.8 : 1;
              d[o] = Math.min(255, r * edge);
              d[o + 1] = Math.min(255, g * edge);
              d[o + 2] = Math.min(255, b * edge);
              d[o + 3] = 255;
            }
          }
        }
      }

      // 2D fallback bakes sparks into the grid; Pixi draws them as GPU sprites
      if (e && !glossRef.current) {
        const dark = !th.light;
        for (const s of e.sparks) {
          const x = s.x | 0, y = s.y | 0;
          if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
          const [r, g, b] = s.color === P.Rainbow ? rainbow(t + s.life * 10) : RGB[s.color];
          const o = (y * COLS + x) * 4;
          d[o] = Math.min(255, dark ? r + 70 : r * 0.85);
          d[o + 1] = Math.min(255, dark ? g + 70 : g * 0.85);
          d[o + 2] = Math.min(255, dark ? b + 70 : b * 0.85);
          d[o + 3] = 255;
        }
      }

      if (glossRef.current) {
        const p = e?.piece;
        glossRef.current.draw(t * 0.05, e ? e.sparks : [], th.light,
          p ? { blocks: p.blocks, x: p.x, y: p.y, color: p.color, ghostDy: e!.ghostDy(), cell: B,
              calm: !!e!.opts.calm || reducedMotion.matches } : null,
          e && !e.opts.calm && !reducedMotion.matches ? { slam: e.slam, rings: e.rings } : e ? { slam: null, rings: e.rings } : undefined);
      } else if (ctx2dRef.current && img) {
        // 2D fallback has no mask shader — flatten alpha
        for (let o = 3; o < d.length; o += 4) d[o] = 255;
        ctx2dRef.current.putImageData(img, 0, 0);
      }

      if (e) {
        const drawPreview = (cv: HTMLCanvasElement | null, piece: Piece | null) => {
          if (!cv) return;
          const pctx = cv.getContext("2d")!;
          // drawn on a 64 x 40 grid; the backing store is larger to stay crisp
          const px = cv.width / 64;
          pctx.setTransform(px, 0, 0, px, 0, 0);
          pctx.clearRect(0, 0, 64, 40);
          if (!piece) return;
          // a piece held after turning can be four blocks tall: shrink to fit
          const pw = Math.max(...piece.blocks.map((b) => b[0])) + 1;
          const ph = Math.max(...piece.blocks.map((b) => b[1])) + 1;
          const fit = Math.min(1, 36 / (ph * 14));
          if (IS_NATIVE) pctx.translate((64 - pw * 14 * fit) / 2 - 4 * fit, (40 - ph * 14 * fit) / 2 - 4 * fit);
          pctx.scale(fit, fit);
          if (piece.color === P.Bomb) {
            pctx.fillStyle = "#ff5a36";
            pctx.beginPath(); pctx.arc(18, 19, 13, 0, 7); pctx.fill();
            pctx.fillStyle = "#ffc84a";
            pctx.beginPath(); pctx.arc(18, 19, 7, 0, 7); pctx.arc(31, 6, 3, 0, 7); pctx.fill();
            pctx.strokeStyle = th.light ? "#4a3a2a" : "#e8d8bc";
            pctx.lineWidth = 2;
            pctx.beginPath(); pctx.moveTo(25, 9); pctx.quadraticCurveTo(27, 4, 30, 6); pctx.stroke();
            return;
          }
          for (const [bx, by] of piece.blocks) {
            // rainbow reads as a spectrum across the blocks, not one flat hue
            const [r, g, b] = piece.color === P.Rainbow
              ? rainbow(t + (bx * 2 + by) * 26)
              : RGB[piece.color];
            pctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
            pctx.beginPath();
            pctx.roundRect(4 + bx * 14, 4 + by * 14, 13, 13, 3);
            pctx.fill();
            // a faint ink edge keeps black paint visible on dark canvases
            pctx.strokeStyle = th.light ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.22)";
            pctx.lineWidth = 1;
            pctx.stroke();
          }
        };
        drawPreview(nextRef.current, e.next);
        drawPreview(holdRef.current, e.held);
      }
    };
    raf = requestAnimationFrame(render);
    return () => {
      alive = false;
      clearInterval(sim);
      cancelAnimationFrame(raf);
      glossRef.current?.destroy();
      glossRef.current = null;
    };
  }, []);

  // input
  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      // Cmd+C, Ctrl+S and the like belong to the browser
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const e = engineRef.current;
      const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key; // Caps Lock
      // Someone moving through the page with Tab presses the button they're
      // on. The difficulty choice isn't one: Enter there still starts a game.
      const onButton = !!(ev.target as Element | null)?.closest?.("button:not([role=radio]), a");
      if (screen === "menu") {
        // the app can have the welcome or unlock screen open over the menu
        if (ev.key === "Enter" && !ev.repeat && !onButton && !IS_NATIVE) startGameRef.current({ mode: "classic" });
        return;
      }
      if (screen === "name") {
        // the last presses of the run shouldn't type over the initials
        if (performance.now() - nameAt.current < 700) { ev.preventDefault(); return; }
        if (ev.key === "Enter" && ev.repeat) return;
        if (ev.key === "Enter") { ev.preventDefault(); submitNameRef.current(); return; }
        if (ev.key === "ArrowUp") { ev.preventDefault(); bumpLetter(slotRef.current, 1); return; }
        if (ev.key === "ArrowDown") { ev.preventDefault(); bumpLetter(slotRef.current, -1); return; }
        if (ev.key === "ArrowLeft") { gotoSlot(slotRef.current - 1); return; }
        if (ev.key === "ArrowRight") { gotoSlot(slotRef.current + 1); return; }
        if (ev.key === "Backspace") { ev.preventDefault(); gotoSlot(slotRef.current - 1); return; }
        const ch = ev.key.toUpperCase();
        if (ch.length === 1 && ALPHABET.includes(ch)) { ev.preventDefault(); typeLetter(ch); }
        return;
      }
      if (screen === "over") {
        if (ev.key === "Enter" && !ev.repeat && !onButton) startGameRef.current(setupRef.current);
        return;
      }
      if (screen !== "play" || !e) return;
      // while paused, the only thing the keyboard does is un-pause
      if (pausedRef.current) {
        if (ev.key === "Escape" || (!onButton && !ev.repeat && (ev.key === "Enter" || ev.key === " "))) {
          ev.preventDefault();
          resumeRef.current();
        }
        return;
      }
      // ignore the OS key-repeat; the engine runs its own auto-repeat
      if (ev.key === "ArrowLeft" || key === "a") { if (!ev.repeat) e.press(-1); }
      else if (ev.key === "ArrowRight" || key === "d") { if (!ev.repeat) e.press(1); }
      else if ((ev.key === "ArrowUp" || key === "w" || key === "x") && !ev.repeat) e.rotate();
      else if (ev.key === "ArrowDown" || key === "s") e.softDrop = true;
      else if (ev.key === " ") { ev.preventDefault(); if (!ev.repeat) e.hardDrop(); }
      else if ((key === "c" || ev.key === "Shift") && !ev.repeat) e.hold();
      else if (ev.key === "Escape") {
        if (IS_NATIVE) pause(); // an iPad keyboard shouldn't end a run in one press
        else endGameRef.current("end");
      }
    };
    const up = (ev: KeyboardEvent) => {
      const e = engineRef.current;
      const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (!e) return;
      if (ev.key === "ArrowDown" || key === "s") e.softDrop = false;
      else if (ev.key === "ArrowLeft" || key === "a") e.release(-1);
      else if (ev.key === "ArrowRight" || key === "d") e.release(1);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [screen]);

  // App only: swipe in from the left edge to go back, as everywhere on iPhone.
  const swipeBack = IS_NATIVE && !paywall && ["themes", "puzzles", "settings", "scores", "rules"].includes(screen);
  useEffect(() => {
    if (!swipeBack) return;
    let from: { x: number; y: number } | null = null;
    const start = (ev: TouchEvent) => {
      const t = ev.touches[0];
      from = ev.touches.length === 1 && t.clientX < 28 ? { x: t.clientX, y: t.clientY } : null;
    };
    const end = (ev: TouchEvent) => {
      if (!from) return;
      const t = ev.changedTouches[0];
      const dx = t.clientX - from.x;
      if (dx > 70 && dx > 2 * Math.abs(t.clientY - from.y)) backRef.current();
      from = null;
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchend", end);
    };
  }, [swipeBack]);

  const btn = (label: string, fn: () => void, hold?: (on: boolean) => void) => (
    <button
      className={`ctl${/[a-z]/.test(label) ? " word" : ""}`}
      aria-label={({ "←": "Move left", "→": "Move right", "⟳": "Turn" } as Record<string, string>)[label]}
      onPointerDown={(ev) => { ev.preventDefault(); hold ? hold(true) : fn(); }}
      onPointerUp={() => hold?.(false)}
      onPointerLeave={() => hold?.(false)}
    >
      {IS_NATIVE && label === "⟳" ? <Icon name="tap" /> : label}
    </button>
  );

  // Hand-set wordmark: each letter a different paint, nudged off the
  // baseline, and a few of them slowly dripping.
  const titleWord = (
    <h1 className="title" aria-label={GAME_NAME}>
      {GAME_NAME.split("").map((ch, i) =>
        ch === " " ? <span key={i} className="title-gap" aria-hidden /> : (
          <span key={i} className={`drip${[0, 3, 6].includes(i) ? " runs" : ""}`} aria-hidden
            style={{ animationDelay: `${i * 0.9}s` }}>{ch}</span>
        )
      )}
    </h1>
  );

  const overTitle: Record<EndKind, string> = {
    win: "Masterpiece", lose: "Out of paint", full: "Canvas full", end: "Brushes down",
  };

  const playing = screen === "play";
  const setup = setupRef.current;
  // the guide describes the run in hand, or what the menu is set to
  const guideDifficulty = playing ? setup.difficulty ?? "normal" : save.difficulty;

  const difficultyPicker = (
    <div className="difficulty">
      <div className="periods" role="radiogroup" aria-label="Difficulty">
        {(Object.keys(DIFFICULTY) as Difficulty[]).map((id) => (
          <button key={id} role="radio" aria-checked={save.difficulty === id} className={save.difficulty === id ? "on" : ""}
            onClick={() => { haptic("light"); updateSave((prev) => ({ ...prev, difficulty: id })); }}>
            {DIFFICULTY[id].name}
          </button>
        ))}
      </div>
      <small>{DIFFICULTY_BLURB[save.difficulty]}</small>
    </div>
  );

  // Which game this is, in its own paint, so it can't be mistaken for another.
  const modeName = (
    <label className="mode-name">
      <i aria-hidden style={{ background: MODE_CHIPS.find(([m]) => m === setup.mode)?.[2] ?? "#9b4fd6" }} />
      {setup.puzzle ? MODE_LABEL.puzzle : runName(setup)}
    </label>
  );

  // One list of controls, used everywhere the controls are explained. The
  // app is played by touch, so it describes gestures instead of keys.
  const controlsList = IS_NATIVE ? (
    <ul className="gestures">
      <li><Icon name="drag" /><span><b>Drag</b> to move</span></li>
      <li><Icon name="tap" /><span><b>Tap</b> to turn</span></li>
      <li><Icon name="down" /><span><b>Flick down</b> to drop</span></li>
      <li><Icon name="up" /><span><b>Swipe up</b> to hold</span></li>
      {isIPad() && <li className="keys-note">With a keyboard: arrows move and turn, space drops, C holds.</li>}
    </ul>
  ) : (
    <ul className="keylist">
      <li><span className="keys"><kbd>←</kbd><kbd>→</kbd></span> move</li>
      <li><span className="keys"><kbd>↑</kbd></span> rotate</li>
      <li><span className="keys"><kbd>↓</kbd></span> soft drop</li>
      <li><span className="keys"><kbd>space</kbd></span> slam down</li>
      <li><span className="keys"><kbd>C</kbd></span> hold piece</li>
      <li><span className="keys"><kbd>esc</kbd></span> end session</li>
    </ul>
  );

  const toggleRow = (key: "touchButtons" | "haptics" | "reducedMotion", name: string, blurb: string) => (
    <button
      className={`setting-row${save[key] ? " on" : ""}`}
      role="switch"
      aria-checked={save[key]}
      onClick={() => updateSave((prev) => ({ ...prev, [key]: !prev[key] }))}
    >
      <span className="setting-text">
        <span className="setting-name">{name}</span>
        <small>{blurb}</small>
      </span>
      <span className="toggle" aria-hidden>
        <span className="knob" />
      </span>
    </button>
  );

  // App only. Shared between the settings screen and the pause menu.
  const touchSettings = (
    <>
      {toggleRow("touchButtons", "On-screen buttons", isIPad() ? "adds buttons beside the board" : "adds buttons under the board")}
      {/* no iPad has the hardware, and a switch that does nothing looks broken */}
      {!isIPad() && toggleRow("haptics", "Haptics", "small taps you can feel")}
    </>
  );

  // Canvas can be opened from Settings, and Scores from the end of a game, so
  // there Back returns to where you came from.
  const backToMenu = () => {
    setScreen(backTo.current);
    backTo.current = "menu";
  };
  backRef.current = backToMenu;
  // The app paints its screens in the page colour, so the pinned header and
  // the area behind the notch blend in.
  const screenBg = IS_NATIVE ? theme.page : theme.overlay;
  const heading = (text: string) => IS_NATIVE ? (
    <header className="nav-head">
      <button className="round-btn" onClick={backToMenu} aria-label="Back"><Icon name="back" /></button>
      <h1 className="title small">{text}</h1>
    </header>
  ) : <h1 className="title small">{text}</h1>;
  const backButton = !IS_NATIVE && (
    <button className="play ghost" onClick={backToMenu}>Back</button>
  );

  // Shared between the settings screen and the pause menu.
  const audioSwitch = (
      <button className={`setting-row${audioOn ? " on" : ""}`} role="switch" aria-checked={audioOn} onClick={toggleAudio}>
        <span className="setting-text">
          <span className="setting-name">Audio</span>
          <small>{audioOn ? "sounds and music are on" : "everything is muted"}</small>
        </span>
        <span className="toggle" aria-hidden>
          <span className="knob" />
        </span>
      </button>
  );
  const soundPacks = (
    <>
      <div className="setting-block">
        <span className="setting-name">Sound</span>
        <div className="pack-list">
          {PACKS.map((p) => (
            <button
              key={p.id}
              className={`pack${save.soundPack === p.id ? " on" : ""}`}
              onClick={() => locked("packs", p.id) ? setPaywall(true) : setPack(p.id)}
            >
              <span className="pack-name">{p.name}{locked("packs", p.id) && <Icon name="lock" />}</span>
              <small>{p.blurb}</small>
            </button>
          ))}
        </div>
      </div>
      <div className={`setting-block${save.soundPack === "off" ? " dimmed" : ""}`}>
        <span className="setting-name">Background music</span>
        {save.soundPack === "off" && (
          <small className="block-note">Silent mutes this too — pick a sound to bring it back.</small>
        )}
        <div className="pack-list">
          {AMBIENCES.map((a) => (
            <button
              key={a.id}
              className={`pack${save.ambience === a.id ? " on" : ""}`}
              onClick={() => locked("ambiences", a.id)
                ? setPaywall(true)
                : updateSave((prev) => ({ ...prev, ambience: a.id as AmbienceId }))}
            >
              <span className="pack-name">{a.name}{locked("ambiences", a.id) && <Icon name="lock" />}</span>
              <small>{a.blurb}</small>
            </button>
          ))}
        </div>
      </div>
    </>
  );

  // While a menu covers the board, what's behind it is out of reach for touch
  // and for VoiceOver alike (on the website the side panel stays usable
  // beside the menus, so only the pause menu shuts it).
  const behind = (playing && paused) || (IS_NATIVE && !playing);

  // The score gives a little kick whenever a pop pays out, so the points
  // visibly arrive. A new key replays the animation.
  if (hud.score < scoreKick.current.score) scoreKick.current.score = hud.score;
  else if (hud.score - scoreKick.current.score >= 250) {
    scoreKick.current = { score: hud.score, n: scoreKick.current.n + 1 };
  }
  const kick = { key: scoreKick.current.n, "data-kick": scoreKick.current.n > 0 && !save.reducedMotion ? "" : undefined };

  return (
    <div
      className={`wrap${theme.light ? " light" : ""}${playing ? "" : " menus"}${
        playing && (hud.piecesLeft != null || hud.level > 0 || setup.mode === "zen") ? " extra" : ""}${playing && paused ? " paused" : ""}${save.touchButtons ? " with-buttons" : ""}`}
      {...(IS_NATIVE ? gestures : {})}
      style={{
        background: theme.page, color: theme.ink,
        ["--ink" as string]: theme.ink, ["--page" as string]: theme.page,
        ["--frame" as string]: theme.border,
      }}
    >
      {/* the board sits on the page like a stretched canvas: a grounded
          shadow below it rather than a coloured glow around it */}
      <div className="board" ref={boardRef} style={{ borderColor: theme.border, boxShadow: `0 22px 44px -18px ${theme.glow}, 0 2px 0 ${theme.border}` }}>
        {/* CSS drives the display size; the canvas backing store is far
            larger so the board stays sharp as it scales up */}
        <canvas ref={canvasRef} style={{ aspectRatio: `${COLS} / ${ROWS}` }} />

        {/* A brand-new player's first game: the gestures, quietly, on the
            board itself, until three pieces are down. Many skip the intro. */}
        {IS_NATIVE && playing && !paused && !save.coached && Object.keys(save.scores).length === 0 && (
          <div className="coach" aria-hidden>{controlsList}</div>
        )}

        {playing && paused && (
          <div className="overlay paused-overlay" style={{ background: theme.overlay }}>
            {pauseView === "main" ? (
              <div className="pause-main">
                <div className="pause-head">
                  <h1 className="title small">Paused</h1>
                  <p><span>{runName(setup)}</span>
                    <b>{hud.score.toLocaleString()}</b></p>
                </div>
                <button className="play pause-resume" onClick={resume}><Icon name="play" />Resume</button>
                <div className="pause-tiles">
                  <button role="switch" aria-checked={audioOn} aria-label="Audio" className={audioOn ? "on" : ""} onClick={toggleAudio}>
                    <Icon name={audioOn ? "sound" : "mute"} /><b>{audioOn ? "Sound on" : "Sound off"}</b>
                  </button>
                  <button onClick={() => setPauseView("options")}><Icon name="sliders" /><b>Options</b></button>
                  <button onClick={() => setPauseView("help")}><Icon name="help" /><b>How to play</b></button>
                  <button className={sureAgain ? "sure" : ""} onClick={startOver}>
                    <Icon name="again" /><b>{sureAgain ? "Tap again to restart" : "Start over"}</b>
                  </button>
                </div>
                <button className="play ghost" onClick={() => { resume(); endGameRef.current("end"); }}>
                  End game and save score
                </button>
              </div>
            ) : (
              <>
                <header className="pause-bar">
                  <button className="round-btn" onClick={() => setPauseView("main")} aria-label="Back to pause menu"><Icon name="back" /></button>
                  <h1 className="title small">{pauseView === "help" ? "How to play" : "Options"}</h1>
                </header>
                <div className="pause-panel">
                  {pauseView === "help" ? (
                    <>
                      {!IS_NATIVE && <p className="rule-note">On a phone, use the buttons below the board.</p>}
                      {controlsList}
                      <ScoringGuide difficulty={guideDifficulty} />
                    </>
                  ) : (
                    <div className="settings-list">{audioSwitch}{IS_NATIVE && touchSettings}{soundPacks}</div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {playing && !paused && hud.idle && <div className="flooding idle-note" role="status">{setup.mode === "zen" ? "Zen never ends, but points are paused. Move a piece to carry on" : "Points are paused. Move a piece to carry on"}</div>}

        {playing && !paused && !hud.idle && hud.bomb && <div className="flooding bomb-note">Paint bomb! Aim for the tallest stack</div>}

        {playing && !paused && !hud.idle && !hud.bomb && hud.flooding && (
          <div className="flooding">The paint is running, so patches pop sooner</div>
        )}

        {playing && !paused && hud.shout && <Shout key={hud.shout.id} said={hud.shout} calm={save.reducedMotion || osCalm()} />}

        {paywall && <Paywall store={store} background={theme.page} onClose={() => setPaywall(false)} />}

        {screen === "menu" && IS_NATIVE && loaded && !save.onboarded && (
          <Onboarding title={titleWord} controls={controlsList} background={theme.page}
            onDone={() => updateSave((prev) => ({ ...prev, onboarded: true }))} />
        )}

        {screen === "menu" && IS_NATIVE && (!loaded || save.onboarded) && (
          <div className={`overlay home${loaded ? "" : " loading"}`} style={{ background: theme.page }}>
            <div className="home-title">
              {titleWord}
              <p className="tag">blocks made of wet paint</p>
            </div>
            {difficultyPicker}
            <div className="tiles">
              {[...MODE_CHIPS.map(([mode, blurb, color]) => ({
                name: MODE_LABEL[mode], color, shut: locked("modes", mode),
                blurb: mode === "daily" ? "same for everyone" : blurb,
                best: save.best[mode === "daily" ? dailyKey() : mode],
                go: () => startGame({ mode }),
              })), {
                name: "Puzzle", blurb: "paint to order", color: "#9b4fd6", best: 0, shut: locked("modes", "puzzle"),
                go: () => locked("modes", "puzzle") ? setPaywall(true) : setScreen("puzzles"),
              }].map((t) => (
                <button key={t.name} className="tile" aria-label={t.shut ? `${t.name}, in the full game` : undefined} style={{ backgroundColor: TILE_TINT[t.color] ?? t.color }} onClick={t.go}>
                  {t.shut && <Icon name="lock" />}
                  <span className="tile-name">{t.name}</span>
                  <span className="tile-blurb">{t.best ? `best ${t.best.toLocaleString()}` : t.blurb}</span>
                </button>
              ))}
            </div>
            <nav className="dock">
              {([["rules", "How to play", "help"], ["scores", "Scores", "trophy"],
                ["themes", "Canvas", "brush"], ["settings", "Settings", "sliders"]] as const).map(([to, label, icon]) => (
                <button key={to} onClick={() => setScreen(to)}><Icon name={icon} />{label}</button>
              ))}
            </nav>
          </div>
        )}

        {screen === "menu" && !IS_NATIVE && (
          <div className="overlay" style={{ background: theme.overlay }}>
            {titleWord}
            <p className="tag">blocks made of wet paint</p>
            {difficultyPicker}
            <div className="menu-modes">
              {MODE_CHIPS.map(([mode, blurb, color, no]) => {
                const key = mode === "daily" ? dailyKey() : mode;
                return (
                  <button key={mode} className="mode-btn" style={{ ["--chip" as string]: color }}
                    onClick={() => startGame({ mode })}>
                    <span className="chip-no">No. {no}</span>
                    <span className="chip-name">{MODE_LABEL[mode]}</span>
                    <small>{blurb}</small>
                    <em className="best">
                      {save.best[key] ? `best ${save.best[key].toLocaleString()}` : "no score yet"}
                    </em>
                  </button>
                );
              })}
              <button className="mode-btn" style={{ ["--chip" as string]: "#9b4fd6" }}
                onClick={() => setScreen("puzzles")}>
                <span className="chip-no">No. 06</span>
                <span className="chip-name">Puzzle</span>
                <small>paint to order</small>
                <em className="best">
                  {save.puzzlesDone.length} of {PUZZLES.length} solved
                </em>
              </button>
            </div>
            <nav className="menu-secondary">
              <button className="side-btn" onClick={() => setScreen("rules")}>How to play</button>
              <button className="side-btn" onClick={() => setScreen("scores")}>Scores</button>
              <button className="side-btn" onClick={() => setScreen("themes")}>Canvas</button>
              <button className="side-btn" onClick={() => setScreen("settings")}>Settings</button>
            </nav>
            {/* The website points to the iPhone app, which is called Paint Pour. */}
            {!IS_NATIVE && <a className="app-link" href="/app">Coming to iPhone and iPad as Paint Pour</a>}
            <a className="credit" href="https://zaney.dev" target="_blank" rel="noopener noreferrer">
              a game by zaney.dev
            </a>
          </div>
        )}

        {screen === "puzzles" && (
          <div className="overlay" style={{ background: screenBg }}>
            {heading("Puzzles")}
            <div className="menu-modes puzzle-list">
              {PUZZLES.map((p) => (
                <button key={p.id} className="mode-btn"
                  style={{ ["--chip" as string]: IS_NATIVE && p.targets.length > 1
                    ? `linear-gradient(100deg, ${p.targets.map((tg, i) => `rgb(${RGB[tg.color].join(",")}) ${i * 50}% ${i * 50 + 50}%`).join(", ")})`
                    : `rgb(${RGB[p.targets[0].color].join(",")})` }}
                  onClick={() => startGame({ mode: "puzzle", puzzle: p })}>
                  <span className="chip-no">No. {String(p.id).padStart(2, "0")}</span>
                  <span className="chip-name">{save.puzzlesDone.includes(p.id) ? "✓ " : ""}{p.name}</span>
                  <small>
                    {p.targets.map((tg) => `${tg.pct}% ${COLOR_NAMES[tg.color]}`).join(" + ")}{IS_NATIVE ? <br /> : " · "}{p.budget} pieces
                  </small>
                  <em className="best">
                    {save.best[`puzzle-${p.id}`] ? `best ${save.best[`puzzle-${p.id}`].toLocaleString()}` : "not solved yet"}
                  </em>
                </button>
              ))}
            </div>
            {backButton}
          </div>
        )}

        {screen === "themes" && (
          <div className="overlay" style={{ background: screenBg }}>
            {heading("Canvas")}
            <p className="tag">the surface you paint on — light or dark</p>
            {!IS_NATIVE && <p className="tag drops-line">{save.drops} paint drops earned</p>}
            <div className="swatches">
              {THEMES.map((t) => {
                // canvases are earned with drops on the website, and come with
                // the full game in the app
                const shut = IS_NATIVE && locked("themes", t.id);
                const owned = IS_NATIVE ? !shut : save.unlocked.includes(t.id);
                const selected = save.theme === t.id;
                const affordable = IS_NATIVE || save.drops >= t.cost;
                return (
                  <button
                    key={t.id}
                    className={`swatch${selected ? " selected" : ""}${!owned && !affordable ? " locked" : ""}`}
                    onClick={() => shut ? setPaywall(true)
                      : IS_NATIVE ? updateSave((prev) => ({ ...prev, theme: t.id }))
                      : buyOrSelectTheme(t)}
                    title={owned ? `Paint on ${t.name}` : IS_NATIVE ? `${t.name}, in the full game` : `Unlock ${t.name} for ${t.cost} drops`}
                  >
                    <span
                      className="chip"
                      style={{
                        background: `linear-gradient(180deg, rgb(${t.bgTop.join(",")}), rgb(${t.bgBot.join(",")}))`,
                        borderColor: t.border,
                      }}
                    >
                      {/* sample paint so you can see how colours sit on it */}
                      <i style={{ background: "#e5344a" }} />
                      <i style={{ background: "#2f7fe8" }} />
                      <i style={{ background: "#f7c948" }} />
                    </span>
                    <span className="swatch-text">
                      <span className="swatch-name">{t.name}</span>
                      <span className={`swatch-status${selected ? " on" : ""}${!owned && affordable ? " cost" : ""}`}>
                        {selected
                          ? "✓ in use"
                          : owned
                            ? "tap to use"
                            : shut
                              ? "in the full game"
                            : affordable
                              ? `buy for ${t.cost} drops`
                              : `locked, ${t.cost} drops`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            {backButton}
          </div>
        )}

        {screen === "settings" && (
          <div className="overlay" style={{ background: screenBg }}>
            {heading("Settings")}
            <div className="settings-list">
              {/* the short switches first, so nothing hides below the long lists */}
              {audioSwitch}
              {!IS_NATIVE && soundPacks}
              {IS_NATIVE && touchSettings}
              {toggleRow("reducedMotion", "Calm motion", "gentler splashes, fewer sparks")}
              <button className="setting-row" onClick={() => { backTo.current = "settings"; setScreen("themes"); }}>
                <span className="setting-text">
                  <span className="setting-name">Canvas</span>
                  <small>currently {theme.name}</small>
                </span>
                <span className="setting-go">›</span>
              </button>
              {IS_NATIVE && (
                <>
                  <button className="setting-row" disabled={store.full} onClick={() => setPaywall(true)}>
                    <span className="setting-text">
                      <span className="setting-name">Full game</span>
                      <small>{store.full ? "unlocked, thank you" : "every mode, canvas and sound"}</small>
                    </span>
                    {!store.full && <span className="setting-price">{store.price ?? "›"}</span>}
                  </button>
                  {!store.full && (
                    <button className="link-btn" onClick={async () => {
                      const r = await store.restore();
                      setRestoreNote(r === "restored" ? "Restored. Everything is unlocked."
                        : r === "none" ? "No earlier purchase found for this Apple Account."
                        : r === "failed" ? "The App Store can't be reached right now." : "");
                    }}>Restore purchases</button>
                  )}
                  {restoreNote && <p className="settings-note" role="status">{restoreNote}</p>}
                  {store.full && store.testMode && (
                    <button className="link-btn" onClick={store.resetTest}>Reset test purchase</button>
                  )}
                </>
              )}
              {IS_NATIVE && soundPacks}
              {/* App Review wants the privacy policy reachable inside the app.
                  These are bundled pages, so they open offline. */}
              {IS_NATIVE && (
                <nav className="settings-links" aria-label="About">
                  <a href={pageHref("privacy")}>Privacy policy</a>
                  <a href={pageHref("support")}>Support</a>
                </nav>
              )}
            </div>
            {backButton}
          </div>
        )}

        {screen === "rules" && (
          <div className="overlay" style={{ background: screenBg }}>
            {heading("How to play")}
            {IS_NATIVE && <div className="rules-sheet">{controlsList}</div>}
            <ScoringGuide difficulty={guideDifficulty} />
            {backButton}
          </div>
        )}

        {screen === "scores" && (() => {
          const tabs = [
            ...SCORE_TABS.map((t) => ({ ...t, color: MODE_CHIPS.find(([m]) => m === t.key)?.[2] ?? "#888" })),
            ...PUZZLES.map((p) => ({ key: `puzzle-${p.id}`, label: p.name, color: `rgb(${RGB[p.targets[0].color].join(",")})` })),
          ];
          const rows = board(save.scores, scoreTab, period);
          const most = rows[0]?.score ?? 1;
          const color = tabs.find((t) => t.key === scoreTab)?.color ?? "#888";
          return (
            <div className="overlay" style={{ background: screenBg }}>
              {heading("High scores")}
              <div className="periods" role="tablist" aria-label="Period">
                {PERIODS.map((p) => (
                  <button key={p.id} role="tab" aria-selected={period === p.id} className={period === p.id ? "on" : ""}
                    onClick={() => setPeriod(p.id)}>{p.label}</button>
                ))}
              </div>
              <div className="score-modes">
                {tabs.map((t) => (
                  <button key={t.key} aria-pressed={scoreTab === t.key} className={scoreTab === t.key ? "on" : ""}
                    style={{ ["--dot" as string]: t.color }} onClick={() => setScoreTab(t.key)}>
                    {t.label}
                  </button>
                ))}
              </div>
              {rows.length ? (
                <ol className="ranks" key={`${scoreTab}-${period}`}>
                  {rows.map((row, i) => (
                    <li key={i} style={{ ["--dot" as string]: color, ["--w" as string]: `${Math.max(12, (row.score / most) * 100)}%`, animationDelay: `${i * 0.05}s` }}>
                      <span className="rank">{i + 1}</span>
                      <span className="who">{row.name}{row.difficulty && row.difficulty !== "normal" && <small>{DIFFICULTY[row.difficulty].name}</small>}</span>
                      <span className="pts">{row.score.toLocaleString()}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="no-ranks" style={{ ["--dot" as string]: color }}>
                  <i aria-hidden />
                  <p>No scores {period === "day" ? "today" : period === "all" ? "yet" : `this ${period}`}</p>
                </div>
              )}
              {backButton}
            </div>
          );
        })()}

        {screen === "name" && (
          <div className="overlay" style={{ background: screenBg }}>
            <h1 className="title small">New high score</h1>
            <p className="tag">{result.score.toLocaleString()} points · enter your initials</p>
            <div className="initials">
              {initials.map((ch, i) => (
                <div key={i} className={`slotwrap${slot === i ? " on" : ""}`}>
                  <button className="arrow" onClick={() => bumpLetter(i, 1)} aria-label="next letter">▲</button>
                  <button className="letter" onClick={() => gotoSlot(i)}>{ch === " " ? "_" : ch}</button>
                  <button className="arrow" onClick={() => bumpLetter(i, -1)} aria-label="previous letter">▼</button>
                </div>
              ))}
            </div>
            {!IS_NATIVE && <p className="tag small-tag">type, or use ↑ ↓ ← → · enter to confirm</p>}
            <button className="play" onClick={submitName}>Sign it</button>
          </div>
        )}

        {screen === "over" && (
          <div className="overlay end-screen" style={{ background: screenBg }}>
            <h1 className="title small">{overTitle[result.kind]}</h1>
            {IS_NATIVE ? (
              <div className="end-score">
                <b>{result.score.toLocaleString()}</b>
                <span>{result.score > 0 && result.score >= result.best ? "your best yet"
                  : result.best > 0 ? `best ${result.best.toLocaleString()}` : "no best score yet"}</span>
              </div>
            ) : (
              <p className="tag">score {result.score.toLocaleString()} · best {result.best.toLocaleString()}</p>
            )}
            {result.kind === "lose" && (engineRef.current?.progress.length ?? 0) > 0 && (
              <ul className="near-miss" aria-label="How close you got">
                {engineRef.current!.progress.map((p) => (
                  <li key={p.color} className={p.pct >= p.target ? "hit" : ""}>
                    <i style={{ background: `rgb(${RGB[p.color].join(",")})` }} />
                    {COLOR_NAMES[p.color]} {Math.floor(p.pct)}% <span>of {p.target}%</span>
                  </li>
                ))}
              </ul>
            )}
            {!IS_NATIVE && <p className="tag">+{result.earned} paint drops</p>}
            <button className="play" onClick={() => startGame(setupRef.current)}>
              {result.kind === "win" ? "Paint more" : "Paint again"}
            </button>
            <div className="over-links">
              <button className="play ghost" onClick={() => {
                setScoreTab(scoreboard(setup));
                setPeriod("day");
                backTo.current = "over";
                setScreen("scores");
              }}>
                Scores
              </button>
              <button className="play ghost" onClick={() => { engineRef.current = null; setHud(emptyHud); setScreen("menu"); }}>Menu</button>
            </div>
            <a className="credit" href="https://zaney.dev" target="_blank" rel="noopener noreferrer">
              a game by zaney.dev
            </a>
          </div>
        )}
      </div>

      <aside className="panel" inert={behind}>
        {IS_NATIVE ? (
          <div className="hud">
            <div className="stat hud-score">
              {modeName}
              <div className="val" {...kick}>{hud.score.toLocaleString()}</div>
            </div>
            <div className="slot" aria-label="Next piece">
              <label>Next</label>
              <canvas ref={nextRef} width={256} height={160} />
            </div>
            <button className="slot" aria-label="Hold piece"
              onClick={() => { engineRef.current?.hold(); haptic("light"); }}>
              <label>Hold</label>
              <canvas ref={holdRef} width={256} height={160} />
            </button>
            <button className="round-btn" onClick={pause} aria-label="Pause"><Icon name="pause" /></button>
          </div>
        ) : (<>
        <div className="stat">
          {playing || screen === "over" ? modeName : <label>Score</label>}
          <div className="val" {...kick}>{hud.score.toLocaleString()}</div>
        </div>
        <div className="previews">
          <div className="stat">
            <label>Next</label>
            <canvas ref={nextRef} width={128} height={80} />
          </div>
          <div className="stat">
            <label>Hold</label>
            <canvas ref={holdRef} width={128} height={80} />
          </div>
        </div>
        <div className="panel-actions">
          <button className="endbtn sound-btn" onClick={cyclePack} title="Change sound pack"
            aria-label={`Sound: ${PACKS.find((p) => p.id === save.soundPack)?.name}. Tap to change.`}>
            <span className="act-label">sound</span>{" "}
            {PACKS.find((p) => p.id === save.soundPack)?.name.toLowerCase()}
          </button>
          {playing && (
            <button className="endbtn" onClick={pause}>
              pause
            </button>
          )}
          {/* on phones this lives in the pause menu, to keep the row short */}
          {playing && (
            <button className="endbtn end-only-wide" onClick={() => endGameRef.current("end")}>end session</button>
          )}
        </div>
        </>)}
        {hud.level > 0 && (playing || screen === "over") && (
          <div className="stat level-stat">
            <label>Level {hud.level}</label>
            <div className="bar">
              <span style={{ width: `${hud.levelPct}%`, background: "currentColor" }} />
            </div>
          </div>
        )}
        {playing && setup.mode === "zen" && hud.request > 0 && (
          <div className="stat request-stat">
            <i style={{ background: `rgb(${RGB[hud.request].join(",")})` }} aria-hidden />
            <span><b>Pop {COLOR_NAMES[hud.request]}</b> for ×{REQUEST_PAYS}</span>
            <em>{hud.requestsDone} done</em>
          </div>
        )}
        {hud.piecesLeft != null && playing && (
          <div className="stat pieces-stat">
            <label>Pieces left</label>
            <div className="val">{hud.piecesLeft}</div>
          </div>
        )}
        {hud.progress.length > 0 && playing && (
          <div className="targets">
            {hud.progress.map((p) => (
              <div key={p.color} className="target">
                <label>{COLOR_NAMES[p.color]} {Math.floor(p.pct)}/{p.target}%</label>
                <div className="bar">
                  <span
                    style={{
                      width: `${Math.min(100, (p.pct / p.target) * 100)}%`,
                      background: `rgb(${RGB[p.color].join(",")})`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="box">
          <h3 className="box-title">Controls</h3>
          {controlsList}
        </div>

        <div className="box">
          <h3 className="box-title">How to score</h3>

          <ScoringGuide difficulty={guideDifficulty} />
        </div>
        {/* movement on its own row, drop and hold below — easier to thumb */}
        {(!IS_NATIVE || save.touchButtons) && <div className="touch" inert={behind}>
          <div className="touch-row">
            {btn("←", () => {}, (on) => (on ? engineRef.current?.press(-1) : engineRef.current?.release(-1)))}
            {btn("⟳", () => engineRef.current?.rotate())}
            {btn("→", () => {}, (on) => (on ? engineRef.current?.press(1) : engineRef.current?.release(1)))}
          </div>
          {/* No soft-drop button: two near-identical down arrows confused
              people, and slam covers it. Soft drop is still on the ↓ key. */}
          <div className="touch-row">
            {btn("⤓ drop", () => engineRef.current?.hardDrop())}
            {btn("⇄ hold", () => engineRef.current?.hold())}
          </div>
        </div>}
      </aside>
    </div>
  );
}
