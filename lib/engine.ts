// Paintris core engine: a falling-sand style paint simulation on a cell grid.
// Tetromino pieces fall as rigid bodies, then burst into loose paint particles
// that flow, mix, and settle. Connected same-colour zones above a size
// threshold clear with combos.

// A 10 x 20 block playfield, the classic proportion — anything shorter fills
// up before you can build a colour zone worth clearing. Each block is B cells
// on a side, giving the paint room to splash and pool. Constants further down
// that depend on cell counts are tuned for this grid.
// B is the one knob for fidelity: cells per block edge. Everything below that
// is a distance or a speed is expressed as a multiple of it, so raising B
// makes the paint finer without changing how the game plays.
export const B = 18; // grid cells per tetromino block edge
export const COLS = B * 10;
export const ROWS = B * 20;

export const FALL_BASE = B * 0.121; // cells per frame at normal gravity

export enum P {
  Empty = 0,
  Red,
  Blue,
  Yellow,
  Green,
  Black,
  Purple,
  Orange,
  White,
  Rainbow,
  Metallic,
  Explosive,
  Magnetic,
  Frozen,
  Hot,
  Mirror,
  Bomb, // the paint bomb: only ever a falling piece, never settled paint
}

// Per-colour paint behaviour.
// fall: chance to fall an extra cell per step (density)
// flow: chance to flow sideways when resting on paint (wateriness)
// stick: chance to refuse to move at all (stickiness)
// Flat arrays indexed by colour rather than an object map: this is read for
// every painted cell every frame, and a keyed lookup there is the single
// hottest cost in the simulation.
const FALL = new Float32Array(24);
const FLOW = new Float32Array(24);
const STICK = new Float32Array(24);
{
  const props: [number, number, number, number][] = [
    // colour, fall, flow, stick
    [P.Red, 0.8, 0.1, 0],
    [P.Blue, 0.3, 0.85, 0],
    [P.Yellow, 0.15, 0.45, 0],
    [P.Green, 0.3, 0.05, 0.35],
    [P.Black, 0.95, 0.02, 0.1],
    [P.Purple, 0.5, 0.3, 0],
    [P.Orange, 0.4, 0.35, 0],
    [P.White, 0.3, 0.5, 0],
    [P.Rainbow, 0.4, 0.5, 0],
    [P.Magnetic, 0.5, 0.05, 0.3],
    [P.Hot, 0.7, 0.15, 0],
    [P.Mirror, 0.4, 0.3, 0],
  ];
  for (const [c, fall, flow, stick] of props) {
    FALL[c] = fall;
    FLOW[c] = flow;
    STICK[c] = stick;
  }
}

export const RGB: Record<number, [number, number, number]> = {
  [P.Red]: [229, 52, 74],
  [P.Blue]: [47, 127, 232],
  [P.Yellow]: [247, 201, 72],
  [P.Green]: [62, 201, 110],
  [P.Black]: [44, 44, 56],
  [P.Purple]: [118, 38, 150], // deep plum: tells apart from blue with red-green colour blindness
  [P.Orange]: [247, 127, 58],
  [P.White]: [230, 231, 240],
  [P.Rainbow]: [255, 255, 255], // rendered as animated hue cycle
  [P.Metallic]: [184, 190, 201],
  [P.Explosive]: [255, 92, 40], // only exists as a falling piece
  [P.Magnetic]: [214, 64, 150],
  [P.Frozen]: [150, 214, 236],
  [P.Hot]: [236, 84, 26],
  [P.Mirror]: [186, 170, 222],
  [P.Bomb]: [255, 176, 32],
};

export const COLOR_NAMES: Record<number, string> = {
  [P.Red]: "red",
  [P.Blue]: "blue",
  [P.Yellow]: "yellow",
  [P.Green]: "green",
  [P.Black]: "black",
  [P.Purple]: "purple",
  [P.Orange]: "orange",
  [P.White]: "white",
};

// Unordered primary-pair mixing recipes.
function mixOf(a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (lo === P.Red && hi === P.Blue) return P.Purple;
  if (lo === P.Blue && hi === P.Yellow) return P.Green;
  if (lo === P.Red && hi === P.Yellow) return P.Orange;
  return 0;
}

// The two primaries a secondary was mixed from. Blending only ever happens at
// the boundary between two colours, and the new colour then separates them —
// which caps how much you can ever make. Letting a secondary keep recruiting
// its own parents is what stirring does, and it lifts that cap.
const PARENTS: Record<number, [number, number]> = {
  [P.Purple]: [P.Red, P.Blue],
  [P.Green]: [P.Blue, P.Yellow],
  [P.Orange]: [P.Red, P.Yellow],
};

// Colours that can form clearable zones (rainbow joins them as a wildcard).
function zoneColor(c: number): boolean {
  return (
    c !== P.Empty && c !== P.Metallic && c !== P.Rainbow && c !== P.Frozen && c !== P.Hot
  );
}

const SHAPES: [number, number][][] = [
  [[0, 0], [1, 0], [2, 0], [3, 0]], // I
  [[0, 0], [1, 0], [0, 1], [1, 1]], // O
  [[0, 0], [1, 0], [2, 0], [1, 1]], // T
  [[1, 0], [2, 0], [0, 1], [1, 1]], // S
  [[0, 0], [1, 0], [1, 1], [2, 1]], // Z
  [[0, 0], [0, 1], [1, 1], [2, 1]], // J
  [[2, 0], [0, 1], [1, 1], [2, 1]], // L
];

export interface Piece {
  blocks: [number, number][]; // block coords within the piece
  color: number;
  x: number; // grid cells
  y: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
  g?: number; // gravity; embers barely fall
}

/** A ring of light spreading from a pop or a bomb, drawn by the renderer. */
export interface Ring { x: number; y: number; color: number; age: number; life: number; size: number }

/** The streak a hard-dropped piece leaves behind it. */
export interface Slam { x: number; w: number; from: number; to: number; color: number; age: number }
export const SLAM_LIFE = 12;

export type Difficulty = "easy" | "normal" | "hard";

/** The one source for what each difficulty changes. Normal is the tuning
 *  everything else in this file was measured at. */
export const DIFFICULTY: Record<Difficulty, {
  name: string;
  speed: number; // multiplier on how fast pieces fall
  pop: number; // blocks of one colour that must join to pop
  bombRest: number; // multiplier on how long a paint bomb takes to earn
  points: number; // multiplier on every point
}> = {
  easy: { name: "Easy", speed: 0.75, pop: 6, bombRest: 0.75, points: 0.5 },
  normal: { name: "Normal", speed: 1, pop: 8, bombRest: 1, points: 1 },
  hard: { name: "Hard", speed: 1.4, pop: 10, bombRest: 1.5, points: 2 },
};

export interface EngineOpts {
  seed?: number;
  /** Deal pieces from their own seeded stream, so everyone with this seed gets
   *  the same ones. The paint draws on the main stream every frame, which made
   *  the pieces depend on how long you took and where you put things. */
  fixedPieces?: boolean;
  difficulty?: Difficulty;
  /** Ask for one colour at a time; popping it pays REQUEST_PAYS times over.
   *  Gives Zen something to aim for without any way to lose. */
  requests?: boolean;
  zen?: boolean; // canvas never fills
  baseSpeed?: number; // piece gravity, cells per frame
  ramp?: boolean; // speed up as pieces are used
  levels?: boolean; // climb numbered levels by hitting score targets
  calm?: boolean; // softer splashes and far fewer sparks
  budget?: number; // piece limit (puzzle mode)
  targets?: { color: number; pct: number }[]; // colour coverage goals
  plainPieces?: boolean; // no special paints (puzzle mode)
  /** Puzzles are about composing a picture, so paint must stay put — zones
   *  popping would delete the very colour you are trying to accumulate. */
  noClears?: boolean;
  /** Restrict the piece colours, so a puzzle can actually supply what it asks
   *  for instead of drawing evenly from every colour. */
  palette?: number[];
  /** Multiplier on how readily touching colours blend. Puzzles that ask you
   *  to mix need far more of it than the ambient trace amount. */
  mixBoost?: number;
  /** Let a mixed colour keep recruiting the primaries it came from, so a
   *  mixing puzzle can reach a real share of the canvas. */
  stir?: boolean;
}

/** Something worth shouting about, for the big words over the board. */
export interface Shout {
  id: number; // goes up by one each time, so the same word can play twice
  kind: "chain" | "blast";
  chain: number;
  color: number; // the paint that popped
  points: number; // 0 when nobody was playing
  request?: boolean; // it was the colour asked for
  x: number; // where, as a share of the board
  y: number;
}

export type EngineEvent = "land" | "clear" | "boom" | "blast" | "over" | "win" | "level";

// With hold + landing preview, deliberate play makes zones easy to build —
// a higher pop threshold keeps clears feeling earned.
// Scale this with cells-per-block (B*B), not with total board area — it's
// "how many blocks of one colour must connect", which is what a player feels.
/** Cells in one block of paint; a point each. */
export const BLOCK = B * B;
/** Popping the colour that was asked for multiplies its points by this. */
export const REQUEST_PAYS = 3;
const REQUEST_COLORS = [P.Red, P.Blue, P.Yellow, P.Green, P.Purple, P.Orange];
// Pieces that land by themselves pile up in the middle and pop on their own,
// so a game nobody was playing used to earn about 26,000 points a minute.
// Letting the odd piece fall untouched is fine; this many in a row is not play.
export const IDLE_PIECES = 3;
// A bomb is a rescue, so it pays a flat amount. Paying for the paint it
// removed made letting the board fill up worth as much as playing well.
const BOMB_POINTS = 500;
// A crowded canvas fragments into a dozen colours, and the biggest zone
// stalls just under the bar — nothing can ever pop and the board deadlocks.
// So thick paint runs: the fuller it gets, the less it takes to make it go.
const CLEAR_SIZE_FLOODED = B * B * 2.5;
const FLOOD_FROM = 0.5; // fill fraction where the threshold starts easing
const FLOOD_TO = 0.88; // ...and where it bottoms out
// Above this, the canvas must always be able to shed something: a crowded
// board fragments into ever-smaller zones, so easing the bar alone can chase
// a target it never catches and the game deadlocks.
const DROWNING = 0.78;
const SETTLE_AFTER_END = 240; // frames of slumping paint after a run ends
const LEVEL_STEP = 4000; // score for level 2; each level after costs more
export const CLEAR_ANIM = 32; // frames of glow before removal
// A chain is one landing setting off a cascade, not "clears that happened to
// land near each other in time". Holding soft drop used to keep a combo alive
// forever simply by clearing often, which made PAINTSTORM meaningless.
const COMBO_WINDOW = 120; // frames a cascade may pause before the chain ends
const BOOM_RADIUS = Math.round(B * 3);
// The paint bomb comes to the rescue when the stack gets too high. It opens a
// shaft from where it lands down to the floor, wide enough to matter on a
// ten-block board, and it has to be earned back before it comes again.
export const BOMB_REACH = Math.round(B * 3.4); // half the width of the shaft
const BOMB_LINE = 0.36; // paint above this share of the board counts as high
const BOMB_COLS = 0.3; // ...once it covers this share of the columns
// a narrow tower ends a game just as surely, so it counts too once it is near the top
const BOMB_TOWER_LINE = 0.24;
const BOMB_TOWER_COLS = 0.08;
const BOMB_REST = 18; // pieces before another can arrive, in Zen
// Everywhere else each one takes longer to earn than the last. With a fixed
// rest, even a player dropping pieces at random could never lose.
const BOMB_REST_FIRST = 45;
const BOMB_REST_GROWS = 40;
const PULSE_RADIUS = Math.round(B * 1.93); // white push / magnetic pull
const MIN_PAINT_FOR_TARGETS = COLS * ROWS * 0.18; // goals need a real painting
const SOFT_DROP = B * 0.79; // cells per frame while held
// Sideways movement is stepped, not a continuous slide. A tap moves one
// definite step; holding waits, then repeats. Sliding meant a tap did almost
// nothing and a hold overshot, which is unusable on a touchscreen.
export const STEP = Math.round(B / 2); // cells per step — two steps to a block
const DAS_DELAY = 10; // frames held before auto-repeat starts (~170ms)
const DAS_REPEAT = 4; // frames between repeats (~67ms)
// A piece rests before it locks, so you always get a moment to place it. Time
// to land otherwise shrinks with the stack — under half a second near the top,
// which is where the board used to jam up.
const LOCK_DELAY = 34; // frames resting before it sticks (~0.55s)
const LOCK_RESETS = 10; // how many times moving may restart that clock
const OVERLAP_SLACK = Math.round(B * B * 0.046); // stray cells a piece plows through
// Canvas-full backstop, measured as the share of COLUMNS whose top two rows
// hold paint. Counting cells instead would miss a narrow tower that reaches
// the ceiling in only a few columns.
const TOP_COLS_FULL = 0.55;

// mulberry32 — tiny seedable PRNG so daily runs share a piece sequence
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Engine {
  grid = new Uint8Array(COLS * ROWS);
  clearing = new Uint8Array(COLS * ROWS); // countdown per cell during pop
  /** Zones glowing towards their pop. The pop itself (sparks, word, sound,
   *  haptic) lands on the frame the paint disappears, so they arrive together. */
  private popping: { left: number; color: number; x: number; y: number; n: number; points: number; chain: number; request: boolean; bits: number[] }[] = [];
  /** Frames left in a hit-stop: the world holds still for an instant on a big
   *  pop or a bomb, the way a heavy blow lands. Never in calm motion. */
  private holdFrames = 0;
  private lastHold = -999;
  piece: Piece | null = null;
  next: Piece;
  held: Piece | null = null;
  holdUsed = false; // one hold per drop
  sparks: Spark[] = [];
  rings: Ring[] = [];
  slam: Slam | null = null;
  /** Frames of white left on paint that was just hit (landed on or set down). */
  flash = new Uint8Array(COLS * ROWS);
  private flashLeft = 0; // frames until every flash has faded, so idle frames skip the sweep
  frame = 0;
  score = 0;
  combo = 0;
  comboTimer = 0;
  private shoutLeft = 0; // frames until the current shout is over
  private shouts = 0; // so each one gets its own id
  lastClearSize = 0;
  gameOver = false;
  won = false;
  softDrop = false;
  private wasSoft = false;
  private everSteered = false;
  private steered = false; // the current piece has had some input
  private untouched = 0; // pieces in a row that landed with none
  request = 0; // colour asked for right now, 0 for none
  requestsDone = 0;
  moveDir = 0; // -1 | 0 | 1, held horizontal movement
  private pressed: (-1 | 1)[] = []; // directions held down, latest last
  private dasFrames = 0;
  private lockFrames = 0;
  private lockResets = 0;
  piecesUsed = 0;
  fill = 0; // fraction of the canvas covered in paint
  flooding = false; // canvas crowded enough that paint is running
  level = 1;
  levelFrom = 0; // score at which this level started
  levelAt = LEVEL_STEP; // score that reaches the next level

  shout: Shout | null = null;
  private bombs = 0; // handed out so far
  private bombFrom = 0; // piece count at which another may arrive

  progress: { color: number; pct: number; target: number }[] = [];
  onEvent: (e: EngineEvent, n?: number) => void = () => {};

  private rnd: () => number;
  private pieceRnd: () => number;
  readonly opts: EngineOpts;
  private mixRate = 0.005;
  private stir = false;
  private readonly tuning: (typeof DIFFICULTY)[Difficulty];
  private fallAcc = 0;
  private settleTimer = -1; // countdown after the piece budget runs out

  constructor(opts: EngineOpts = {}) {
    this.opts = opts;
    this.tuning = DIFFICULTY[opts.difficulty ?? "normal"];
    this.rnd = mulberry32(opts.seed ?? (Math.random() * 2 ** 32) | 0);
    this.pieceRnd = opts.fixedPieces && opts.seed != null ? mulberry32(opts.seed) : this.rnd;
    // Stirring is on by default. Without it, blending only ever happens along
    // the seam between two colours and the new colour then separates them, so
    // mixed paint stayed as thin bands that never grew big enough to pop —
    // measured zero mixed-colour clears in a full game. Now it can score.
    this.mixRate = 0.005 * (opts.mixBoost ?? 0.6);
    this.stir = opts.stir ?? true;
    this.next = this.makePiece();
    if (opts.requests) this.askNext();
    if (opts.targets) {
      this.progress = opts.targets.map((t) => ({ color: t.color, pct: 0, target: t.pct }));
    }
  }

  get piecesLeft(): number | null {
    return this.opts.budget != null ? Math.max(0, this.opts.budget - this.piecesUsed) : null;
  }

  /** Frame at which step() first saw the run over (0 while it's live). */
  endedFrame = 0;

  get ended(): boolean {
    return this.gameOver || this.won;
  }

  /** Nobody has touched the last few pieces, so nothing is scoring. A puzzle
   *  scores only at the finish, so there it has nothing to pause. */
  get idle(): boolean {
    return !this.opts.noClears && this.untouched >= IDLE_PIECES;
  }

  private steer() {
    this.everSteered = true;
    this.steered = true;
    this.untouched = 0;
  }

  /** Every point in the game goes through here. Returns what was paid. */
  private award(points: number): number {
    if (!this.everSteered || this.idle) return 0;
    const paid = Math.round(points * this.tuning.points);
    this.score += paid;
    return paid;
  }

  private askNext() {
    const pool = REQUEST_COLORS.filter((c) => c !== this.request);
    this.request = pool[(this.rnd() * pool.length) | 0];
  }

  private makePiece(): Piece {
    const shape = SHAPES[(this.pieceRnd() * SHAPES.length) | 0];
    const r = this.pieceRnd();
    let color: number;
    const base = [P.Red, P.Blue, P.Yellow, P.Green, P.Purple, P.Orange];
    const pool = this.opts.palette;
    if (pool && pool.length) {
      color = pool[(this.pieceRnd() * pool.length) | 0];
    } else if (this.opts.plainPieces) {
      color = r < 0.1 ? P.Black : base[(this.pieceRnd() * base.length) | 0];
    } else if (r < 0.025) color = P.Rainbow;
    else if (r < 0.05) color = P.Explosive;
    else if (r < 0.075) color = P.Metallic;
    else if (r < 0.1) color = P.White;
    else if (r < 0.125) color = P.Magnetic;
    else if (r < 0.15) color = P.Frozen;
    else if (r < 0.175) color = P.Hot;
    else if (r < 0.2) color = P.Mirror;
    else if (r < 0.27) color = P.Black;
    else color = base[(this.pieceRnd() * base.length) | 0];
    return { blocks: shape.map((b) => [...b] as [number, number]), color, x: 0, y: 0 };
  }

  // debug helper: force the colour of the next piece
  forceNext(color: number) {
    this.next.color = color;
  }

  private placeAtSpawn(p: Piece) {
    const w = Math.max(...p.blocks.map((b) => b[0])) + 1;
    p.x = Math.floor((COLS - w * B) / 2 / 2) * 2;
    // Spawn on the canvas rather than above it, so the piece is visible and
    // steerable from the moment it appears.
    p.y = 0;
    this.lockFrames = 0;
    this.lockResets = 0;
  }

  spawn() {
    if (this.ended) return;
    if (this.opts.budget != null && this.piecesUsed >= this.opts.budget) {
      this.piece = null;
      this.settleTimer = 240; // let the paint settle, then judge the canvas
      return;
    }
    this.piecesUsed++;
    this.steered = false;
    this.holdUsed = false;
    this.offerBomb(true); // quick droppers can top out between the regular checks
    this.piece = this.next;
    this.next = this.makePiece();
    this.placeAtSpawn(this.piece);
    // Pieces now spawn on the canvas, so this test is meaningful: no room to
    // put the next piece is what "you hit the top" means.
    // A bomb is the exception: with no room left it goes off where it is.
    if (this.collides(this.piece, 0, 0)) {
      if (this.piece.color === P.Bomb) this.land();
      else if (!this.opts.zen) this.endGame();
    }
  }

  get bombNext(): boolean {
    return this.next.color === P.Bomb;
  }

  /** Swap the next piece for a bomb if the stack is dangerously high. */
  private offerBomb(onlyTowers = false) {
    if (this.opts.noClears || this.piecesUsed < this.bombFrom) return;
    if (this.next.color === P.Bomb || this.held?.color === P.Bomb || this.piece?.color === P.Bomb) return;
    const wide = (line: number) => {
      const row = Math.round(ROWS * line) * COLS;
      let n = 0;
      for (let x = 0; x < COLS; x++) if (this.grid[row + x] !== P.Empty) n++;
      return n / COLS;
    };
    const tower = wide(BOMB_TOWER_LINE) >= BOMB_TOWER_COLS;
    if (!tower && (onlyTowers || wide(BOMB_LINE) < BOMB_COLS)) return;
    this.bombFrom = this.piecesUsed + 
      Math.round((this.opts.zen ? BOMB_REST : BOMB_REST_FIRST + BOMB_REST_GROWS * this.bombs) * this.tuning.bombRest);
    this.bombs++;
    this.next = { blocks: [[0, 0], [1, 0], [0, 1], [1, 1]], color: P.Bomb, x: 0, y: 0 };
  }

  private say(kind: Shout["kind"], color: number, points: number, x: number, y: number, chain = this.combo, request = false) {
    // paint shaken loose by a bomb often pops at once: let the bomb have its moment
    if (kind === "chain" && this.shout?.kind === "blast" && this.shoutLeft > 40) return;
    this.shoutLeft = 110;
    this.shout = {
      id: ++this.shouts, kind, chain, color, points, request,
      x: Math.max(0, Math.min(1, x / COLS)), y: Math.max(0, Math.min(1, y / ROWS)),
    };
  }

  // stash the current piece; bring out the held one (or the next)
  hold() {
    if (!this.piece || this.ended || this.holdUsed) return;
    this.steer();
    const cur = this.piece;
    if (this.held) {
      this.piece = this.held;
    } else {
      this.piece = this.next;
      this.next = this.makePiece();
    }
    this.placeAtSpawn(this.piece);
    this.held = cur;
    this.holdUsed = true;
  }

  // how far the active piece would fall on a hard drop (landing preview)
  ghostDy(): number {
    const p = this.piece;
    if (!p) return 0;
    let dy = 0;
    while (!this.collides(p, 0, dy + 1)) dy++;
    return dy;
  }

  private endGame() {
    this.gameOver = true;
    this.piece = null;
    this.onEvent("over");
  }

  private speed(): number {
    let s = this.opts.baseSpeed ?? FALL_BASE;
    // Gentle enough that a normal-length run barely notices it: about 1.2x by
    // forty pieces, and it takes well over a hundred to reach the cap.
    if (this.opts.ramp) s += Math.min(FALL_BASE * 0.9, this.piecesUsed * FALL_BASE * 0.006);
    if (this.opts.levels) s += Math.min(FALL_BASE * 1.6, (this.level - 1) * FALL_BASE * 0.11);
    return s * this.tuning.speed;
  }

  /** Stop play without the "you topped out" framing — used when the player
   *  walks away. Paint keeps flowing as a backdrop, but nothing scores. */
  finish() {
    this.gameOver = true;
    this.piece = null;
  }

  // Walls and floor are hard; a few stray paint cells are not — wet paint
  // plows through them instead of perching on a single splashed pixel.
  private collides(p: Piece, dx: number, dy: number): boolean {
    let overlap = 0;
    for (const [bx, by] of p.blocks) {
      const x0 = p.x + dx + bx * B;
      const y0 = p.y + dy + by * B;
      if (x0 < 0 || x0 + B > COLS || y0 + B > ROWS) return true;
      for (let y = Math.max(0, y0); y < y0 + B; y++) {
        const row = y * COLS;
        for (let x = x0; x < x0 + B; x++) {
          if (this.grid[row + x] !== P.Empty && ++overlap > OVERLAP_SLACK) return true;
        }
      }
    }
    return false;
  }

  /** Begin moving. Steps once straight away so a quick tap always registers,
   *  however briefly the button was down. */
  press(dir: -1 | 1) {
    this.pressed = [...this.pressed.filter((d) => d !== dir), dir];
    this.moveDir = dir;
    this.dasFrames = DAS_DELAY;
    if (this.ended) return;
    this.steer();
    this.stepSideways(dir);
  }

  release(dir: -1 | 1) {
    this.pressed = this.pressed.filter((d) => d !== dir);
    if (this.moveDir === dir) {
      // letting go of one side carries on with the other if it's still down
      this.moveDir = this.pressed.at(-1) ?? 0;
      this.dasFrames = DAS_DELAY;
    }
  }

  /** Let go of everything. A key or button lifted while the game is paused or
   *  out of focus is never reported, and would stay held down on return. */
  releaseAll() {
    this.pressed = [];
    this.moveDir = 0;
    this.softDrop = false;
  }

  /** One step sideways for a finger dragging the piece. False when a wall or
   *  paint is in the way, so the drag can re-anchor instead of building up. */
  slide(dir: -1 | 1): boolean {
    if (this.ended) return false;
    this.steer();
    return this.stepSideways(dir);
  }

  /** Pull the piece down by up to this many cells, following a finger. It
   *  never locks the piece: the usual resting delay still applies. */
  pull(cells: number) {
    const p = this.piece;
    if (!p || this.ended) return;
    this.steer();
    for (let k = 0; k < cells && !this.collides(p, 0, 1); k++) p.y++;
  }

  /** Move one step sideways, or as far of it as fits. */
  private stepSideways(dir: number): boolean {
    const p = this.piece;
    if (!p) return false;
    let moved = 0;
    for (let k = 0; k < STEP; k++) {
      if (this.collides(p, dir, 0)) break;
      p.x += dir;
      moved++;
    }
    if (moved) this.touchLock();
    return moved > 0;
  }

  /** Placing the piece restarts the lock clock, up to a limit so it can't be
   *  stalled indefinitely. */
  private touchLock() {
    if (this.lockFrames > 0 && this.lockResets < LOCK_RESETS) {
      this.lockFrames = 0;
      this.lockResets++;
    }
  }

  rotate() {
    const p = this.piece;
    if (!p || this.ended) return;
    this.steer();
    const rotated = p.blocks.map(([x, y]) => [y, -x] as [number, number]);
    const minX = Math.min(...rotated.map((b) => b[0]));
    const minY = Math.min(...rotated.map((b) => b[1]));
    const norm = rotated.map(([x, y]) => [x - minX, y - minY] as [number, number]);
    const old = p.blocks;
    p.blocks = norm;
    // nudge back in bounds / off paint if the rotation clips
    for (const dx of [0, -B, B, -2 * B, 2 * B]) {
      if (!this.collides(p, dx, 0)) {
        p.x += dx;
        this.touchLock();
        return;
      }
    }
    p.blocks = old;
  }

  hardDrop() {
    const p = this.piece;
    if (!p || this.ended) return;
    this.steer();
    let dy = 0;
    while (!this.collides(p, 0, dy + 1)) dy++;
    if (dy > B) {
      const w = (Math.max(...p.blocks.map((b) => b[0])) + 1) * B;
      this.slam = { x: p.x, w, from: p.y, to: p.y + dy, color: p.color, age: 0 };
    }
    p.y += dy;
    // a long slam lands with a split-second of weight
    if (dy > 120) this.hitStop(2);
    this.land(dy);
  }

  private pieceCenter(p: Piece): [number, number] {
    const w = Math.max(...p.blocks.map((b) => b[0])) + 1;
    const h = Math.max(...p.blocks.map((b) => b[1])) + 1;
    return [p.x + (w * B) / 2, p.y + (h * B) / 2];
  }

  /** dropped: how far a hard drop slammed it down, in cells (0 for a piece
   *  that settled on its own), so a slam can land harder than a set-down. */
  private land(dropped = 0) {
    const p = this.piece!;
    this.piece = null;
    if (!this.steered) this.untouched++;

    // A chain belongs to exactly one landing, so a combo always means "this
    // drop set off that much". Keeping the chain alive while clears merely
    // kept happening let a held soft drop run a permanent PAINTSTORM.
    this.combo = 0;
    this.comboTimer = 0;

    if (p.color === P.Explosive) {
      this.explode(p);
      return;
    }
    if (p.color === P.Bomb) {
      this.blast(p);
      return;
    }
    const [cx, cy] = this.pieceCenter(p);
    if (p.color === P.White) this.pulse(cx, cy, 1); // shove paint outward
    if (p.color === P.Magnetic) this.pulse(cx, cy, -1); // suck paint inward
    this.stamp(p, p.x);
    if (p.color === P.Mirror) {
      // mirror paint splashes twice — once here, once reflected
      const w = (Math.max(...p.blocks.map((b) => b[0])) + 1) * B;
      this.stamp(p, COLS - p.x - w);
      this.burstSparks(COLS - cx, Math.max(0, cy), p.color, 25);
    }
    this.flashPiece(p);
    this.splash(p, 26 + Math.min(40, dropped / 4), Math.min(1, dropped / 160));
    this.onEvent("land", dropped);
    this.spawn();
  }

  private stamp(p: Piece, originX: number) {
    for (const [bx, by] of p.blocks) {
      const x0 = originX + bx * B;
      const y0 = p.y + by * B;
      for (let y = y0; y < y0 + B; y++) {
        if (y < 0) continue;
        for (let x = x0; x < x0 + B; x++) {
          // splash: some particles spray sideways as the wet paint hits
          let tx = x;
          let ty = y;
          if (this.rnd() < (this.opts.calm ? 0.02 : 0.06)) {
            tx = x + ((this.rnd() * 5) | 0) - 2;
            ty = y + ((this.rnd() * 3) | 0) - 1;
          }
          if (tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) { tx = x; ty = y; }
          const i = ty * COLS + tx;
          if (this.grid[i] === P.Empty) this.grid[i] = p.color;
          else this.grid[y * COLS + x] = p.color;
        }
      }
    }
  }

  // Radial shove (dir=1, white paint) or suction (dir=-1, magnetic paint).
  private pulse(cx: number, cy: number, dir: 1 | -1) {
    const cells: [number, number, number][] = []; // x, y, dist²
    const r = PULSE_RADIUS;
    for (let y = Math.max(0, cy - r); y < Math.min(ROWS, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x < Math.min(COLS, cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r * r || d2 === 0) continue;
        const c = this.grid[y * COLS + x];
        // popping paint stays where its countdown is
        if (c === P.Empty || c === P.Metallic || c === P.Frozen || this.clearing[y * COLS + x]) continue;
        cells.push([x, y, d2]);
      }
    }
    // push processes far cells first so inner paint has room to move out;
    // pull is the reverse
    cells.sort((a, b) => (dir === 1 ? b[2] - a[2] : a[2] - b[2]));
    for (const [x, y] of cells) {
      const sx = Math.sign(x - cx) * dir;
      const sy = Math.sign(y - cy) * dir;
      const tx = x + sx * 2;
      const ty = y + sy * 2;
      if (tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) continue;
      const from = y * COLS + x;
      const to = ty * COLS + tx;
      if (this.grid[to] === P.Empty) {
        this.grid[to] = this.grid[from];
        this.grid[from] = P.Empty;
      }
    }
  }

  private explode(p: Piece) {
    const [cx, cy] = this.pieceCenter(p);
    for (let y = Math.max(0, cy - BOOM_RADIUS); y < Math.min(ROWS, cy + BOOM_RADIUS); y++) {
      for (let x = Math.max(0, cx - BOOM_RADIUS); x < Math.min(COLS, cx + BOOM_RADIUS); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= BOOM_RADIUS * BOOM_RADIUS) {
          const i = y * COLS + x;
          if (this.grid[i] === P.Metallic) continue;
          this.grid[i] = P.Empty;
          this.clearing[i] = 0; // or it would erase the next paint to land here
        }
      }
    }
    this.burstSparks(cx, Math.max(0, cy), P.Explosive, 220);
    this.flashRim(cx - BOOM_RADIUS - 3, cx + BOOM_RADIUS + 3, cy - BOOM_RADIUS - 3);
    this.rings.push({ x: cx, y: Math.max(0, cy), color: P.Explosive, age: 0, life: 28, size: BOOM_RADIUS * 1.6 });
    this.embers(cx, cy, P.Explosive, this.opts.calm ? 6 : 16);
    this.hitStop(4);
    this.award(150);
    this.onEvent("boom");
    this.spawn();
  }

  /** The paint bomb: a round blast where it lands and a shaft down to the
   *  floor beneath it. What it removes flies out as sparks of its own colour. */
  private blast(p: Piece) {
    const [cx, cy] = this.pieceCenter(p);
    const r2 = BOMB_REACH * BOMB_REACH;
    let gone = 0;
    for (let y = Math.max(0, Math.floor(cy - BOMB_REACH)); y < ROWS; y++) {
      // the shaft's sides are a little ragged, so it reads as torn paint
      const reach = BOMB_REACH - 2 + ((this.rnd() * 5) | 0);
      for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(COLS, cx + reach); x++) {
        const dy = y - cy;
        if (dy < 0 && (x - cx) * (x - cx) + dy * dy > r2) continue;
        const i = y * COLS + x;
        const c = this.grid[i];
        if (c === P.Empty) continue;
        this.grid[i] = P.Empty;
        this.clearing[i] = 0;
        if (++gone % 24 === 0) this.fling(x, y, x - cx, c);
      }
    }
    this.burstSparks(cx, cy, P.Bomb, 160);
    this.flashRim(Math.floor(cx - BOMB_REACH - 4), Math.ceil(cx + BOMB_REACH + 4), Math.floor(cy - BOMB_REACH - 4));
    this.rings.push({ x: cx, y: cy, color: P.Bomb, age: 0, life: 34, size: 90 });
    this.embers(cx, cy + 20, P.Bomb, this.opts.calm ? 10 : 30);
    this.say("blast", P.Bomb, this.award(BOMB_POINTS), cx, cy);
    this.hitStop(7);
    this.onEvent("blast", gone);
    this.spawn();
  }

  /** One drop thrown up and outward. */
  private fling(x: number, y: number, side: number, color: number) {
    if (this.sparks.length > 2200) return;
    const k = this.opts.calm ? 0.4 : 1;
    this.sparks.push({
      x, y, color,
      vx: (Math.sign(side) * (0.6 + this.rnd() * 1.8) + (this.rnd() - 0.5)) * k,
      vy: -(1.4 + this.rnd() * 2.6) * k,
      life: 34 + this.rnd() * 34,
    });
  }

  /** Paint left at the edge of a hole flashes white: it flinches. */
  private flashRim(x0: number, x1: number, y0: number) {
    const frames = this.opts.calm ? 3 : 6;
    for (let y = Math.max(1, y0); y < ROWS - 1; y++) {
      for (let x = Math.max(1, x0); x < Math.min(COLS - 1, x1); x++) {
        const i = y * COLS + x;
        if (this.grid[i] === P.Empty) continue;
        if (this.grid[i - 1] === P.Empty || this.grid[i + 1] === P.Empty || this.grid[i - COLS] === P.Empty)
          this.flash[i] = frames;
      }
    }
    this.flashLeft = Math.max(this.flashLeft, frames);
  }

  /** The paint a piece just set down shows white for a few frames: the hit. */
  private flashPiece(p: Piece) {
    const frames = this.opts.calm ? 3 : 5;
    for (const [bx, by] of p.blocks) {
      for (let y = 0; y < B; y++) {
        const gy = p.y + by * B + y;
        if (gy < 0 || gy >= ROWS) continue;
        for (let x = 0; x < B; x++) {
          const gx = p.x + bx * B + x;
          if (gx >= 0 && gx < COLS) this.flash[gy * COLS + gx] = frames;
          this.flashLeft = Math.max(this.flashLeft, frames);
        }
      }
    }
  }

  /** Paint thrown out the way the blow went: from the piece's lower edge,
   *  up and outward to both sides, further the harder it was slammed. */
  private splash(p: Piece, n: number, force: number) {
    if (this.sparks.length > 2200) return;
    const calm = this.opts.calm;
    const count = calm ? Math.ceil(n * 0.3) : n;
    const feet = p.blocks.filter(([bx, by]) => !p.blocks.some(([u, v]) => u === bx && v === by + 1));
    const left = p.x + Math.min(...feet.map(([bx]) => bx)) * B;
    const right = p.x + (Math.max(...feet.map(([bx]) => bx)) + 1) * B;
    const mid = (left + right) / 2;
    for (let k = 0; k < count; k++) {
      const [bx, by] = feet[k % feet.length];
      const x = p.x + (bx + this.rnd()) * B;
      const y = p.y + (by + 1) * B - 1;
      const out = Math.sign(x - mid || this.rnd() - 0.5);
      const v = (0.8 + this.rnd() * (1.4 + 1.6 * force)) * (calm ? 0.45 : 1);
      this.sparks.push({
        x, y, color: p.color,
        vx: out * v * (0.6 + this.rnd() * 0.8),
        vy: -(0.6 + this.rnd() * (1 + 1.6 * force)) * (calm ? 0.5 : 1),
        life: (16 + this.rnd() * 20) * (calm ? 1.4 : 1),
      });
    }
  }

  /** After a pop: a few slow glowing motes that drift up and fade, so you
   *  can still see where it happened, and how big it was. */
  private embers(x: number, y: number, color: number, n: number) {
    for (let k = 0; k < n && this.sparks.length < 2200; k++) {
      this.sparks.push({
        x: x + (this.rnd() - 0.5) * 30, y: y + (this.rnd() - 0.5) * 18, color,
        vx: (this.rnd() - 0.5) * 0.3, vy: -(0.15 + this.rnd() * 0.35), g: -0.002,
        life: 70 + this.rnd() * 60,
      });
    }
  }

  private burstSparks(cx: number, cy: number, color: number, n: number) {
    if (this.sparks.length > 2200) return; // GPU draws them, CPU still moves them
    const calm = this.opts.calm;
    const count = calm ? Math.ceil(n * 0.28) : n;
    for (let k = 0; k < count; k++) {
      const a = this.rnd() * Math.PI * 2;
      // calm sparks drift rather than fly, and linger longer
      const v = (0.5 + this.rnd() * 1.5) * (calm ? 0.45 : 1);
      this.sparks.push({
        x: cx, y: cy,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - (calm ? 0.3 : 0.8),
        life: (20 + this.rnd() * 25) * (calm ? 1.5 : 1), color,
      });
    }
  }

  private stepAcc = 0;
  private lastStepAt = 0;

  // Advance the world to "now" at a fixed 60Hz, regardless of how often or
  // from how many drivers this is called — the engine owns its own clock.
  step() {
    // A finished run lets the paint slump for a few seconds, then the engine
    // stops for good, so a phone left on the results screen isn't still
    // simulating thousands of trickling cells.
    if (this.ended) {
      if (this.endedFrame === 0) this.endedFrame = this.frame;
      else if (this.frame - this.endedFrame > SETTLE_AFTER_END) return;
    }
    const now = performance.now();
    if (this.lastStepAt === 0) this.lastStepAt = now;
    this.stepAcc = Math.min(this.stepAcc + (now - this.lastStepAt), 100);
    this.lastStepAt = now;
    const STEP = 1000 / 60;
    while (this.stepAcc >= STEP) {
      this.stepAcc -= STEP;
      if (this.holdFrames > 0) { this.holdFrames--; continue; }
      this.tick();
    }
  }

  // One frame of the world: piece gravity, paint physics, clears, sparks.
  // The paint keeps flowing even after the game ends — it looks better that way.
  private tick() {
    this.frame++;

    // Pressing soft drop counts as play. A key left held down does not.
    if (this.softDrop && !this.wasSoft && this.piece) this.steer();
    this.wasSoft = this.softDrop;

    if (!this.ended && this.piece) {
      // press() already made the first step; this is the auto-repeat
      if (this.moveDir !== 0 && --this.dasFrames <= 0) {
        this.stepSideways(this.moveDir);
        this.dasFrames = DAS_REPEAT;
      }
      this.fallAcc += this.softDrop ? SOFT_DROP : this.speed();
      let fall = this.fallAcc | 0;
      this.fallAcc -= fall;
      let moved = 0;
      while (moved < fall && !this.collides(this.piece, 0, 1)) {
        this.piece.y++;
        moved++;
      }
      // Resting on the stack doesn't lock it straight away — you get a beat to
      // slide or turn it, which is the only reason the top of the board stays
      // playable once pieces have almost no room to fall.
      if (this.collides(this.piece, 0, 1)) {
        if (++this.lockFrames >= LOCK_DELAY) this.land();
      } else {
        this.lockFrames = 0;
      }
    }

    this.stepPaint();
    this.stepClearing();
    this.stepPopping();
    if (!this.ended && this.frame % 30 === 0) {
      if (!this.opts.noClears) {
        this.findZones();
        this.offerBomb();
      }
      this.checkTargets();
    }

    // puzzle: out of pieces — once the paint settles, judge the canvas
    if (!this.ended && this.settleTimer > 0) {
      this.settleTimer--;
      if (this.settleTimer === 0) {
        this.checkTargets();
        if (!this.won) this.endGame();
      }
    }

    // canvas is full when settled paint crowds the very top of the board
    if (!this.ended && !this.opts.zen && this.frame % 15 === 0) {
      let cols = 0;
      for (let x = 0; x < COLS; x++) {
        if (this.grid[x] !== P.Empty || this.grid[COLS + x] !== P.Empty) cols++;
      }
      if (cols > COLS * TOP_COLS_FULL) this.endGame();
    }

    if (this.comboTimer > 0) this.comboTimer--;
    else this.combo = 0;
    if (this.shoutLeft > 0 && --this.shoutLeft === 0) this.shout = null;

    // levels: each target reached raises the level and the pour speed
    if (this.opts.levels && !this.ended && this.score >= this.levelAt) {
      this.level++;
      this.levelFrom = this.levelAt;
      this.levelAt += LEVEL_STEP + this.level * 1200;
      this.onEvent("level", this.level);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.vy += s.g ?? 0.08;
      s.life--;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
    for (const r of this.rings) r.age++;
    if (this.rings.length) this.rings = this.rings.filter((r) => r.age < r.life);
    if (this.slam && ++this.slam.age >= SLAM_LIFE) this.slam = null;
    if (this.flashLeft > 0) {
      this.flashLeft--;
      for (let i = 0; i < this.flash.length; i++) if (this.flash[i]) this.flash[i]--;
    }
  }

  private checkTargets() {
    const targets = this.opts.targets;
    if (!targets || this.won) return;
    const counts = new Array<number>(32).fill(0);
    let total = 0;
    for (let i = 0; i < this.grid.length; i++) {
      const c = this.grid[i];
      if (c === P.Empty) continue;
      counts[c]++;
      total++;
    }
    this.progress = targets.map((t) => ({
      color: t.color,
      pct: total > 0 ? (counts[t.color] / total) * 100 : 0,
      target: t.pct,
    }));
    if (total < MIN_PAINT_FOR_TARGETS) return;
    if (this.progress.every((p) => p.pct >= p.target)) {
      this.won = true;
      this.piece = null;
      // Puzzles earn nothing from zone pops because they have none, so the
      // finish itself scores — and the fewer pieces it took, the better.
      if (this.opts.budget != null) {
        const spare = Math.max(0, this.opts.budget - this.piecesUsed);
        if (this.everSteered) this.score += 2000 + spare * 400;
      }
      this.onEvent("win");
    }
  }

  private stepPaint() {
    const g = this.grid;
    for (let y = ROWS - 2; y >= 0; y--) {
      const ltr = (y + this.frame) & 1;
      const row = y * COLS;
      for (let k = 0; k < COLS; k++) {
        const x = ltr ? k : COLS - 1 - k;
        const i = row + x;
        const c = g[i];
        if (c === P.Empty || this.clearing[i]) continue;
        const below = i + COLS;

        // metallic drops straight down but never spreads, mixes, or clears
        if (c === P.Metallic) {
          if (g[below] === P.Empty) {
            g[below] = c;
            g[i] = P.Empty;
          }
          continue;
        }

        // Frozen paint is briefly solid — it falls but never spreads or
        // mixes, then thaws into water-blue. Keep the thaw quick: it used to
        // average fourteen seconds, long enough that it sat there holding a
        // hard rectangle while every other colour had flowed into strata.
        if (c === P.Frozen) {
          if (g[below] === P.Empty) {
            g[below] = c;
            g[i] = P.Empty;
          } else if (this.rnd() < 0.0065) {
            g[i] = P.Blue;
          }
          continue;
        }

        // hot paint burns its neighbours, then chars into black
        if (c === P.Hot) {
          if (this.rnd() < 0.03) {
            const d = [1, -1, COLS, -COLS][(this.rnd() * 4) | 0];
            const j = i + d;
            if (!(d === 1 && x === COLS - 1) && !(d === -1 && x === 0) && j >= 0 && j < g.length) {
              const t = g[j];
              if (t === P.Frozen) g[j] = P.Blue; // melts ice instantly
              else if (t !== P.Empty && t !== P.Hot && t !== P.Metallic && !this.clearing[j]) {
                g[j] = P.Empty;
                if (this.rnd() < 0.1) this.burstSparks(x, y, P.Hot, 1);
              }
            }
          }
          if (this.rnd() < 0.0015) {
            g[i] = P.Black;
            continue;
          }
        }

        if (g[below] === P.Empty) {
          g[below] = c;
          g[i] = P.Empty;
          // dense paint drops an extra cell
          if (this.rnd() < FALL[c] && y + 2 < ROWS && g[below + COLS] === P.Empty) {
            g[below + COLS] = c;
            g[below] = P.Empty;
          }
          continue;
        }
        // Buried in its own colour on every side it touches, a cell can't
        // slide, creep, be absorbed or blend, so skip it. Most of a settled
        // board is like this, and it was most of the time spent per frame.
        if (x > 0 && x < COLS - 1 && y > 0 && g[below] === c && g[below - 1] === c && g[below + 1] === c &&
            g[i - 1] === c && g[i + 1] === c && g[i - COLS] === c) continue;
        if (this.rnd() < STICK[c]) continue;

        // Slide down slopes when the diagonal is clear. Requiring the cell
        // beside it to be clear too would hold paint at a steep angle, and
        // mounds would spike into the ceiling with the board half empty.
        const canL = x > 0 && g[below - 1] === P.Empty;
        const canR = x < COLS - 1 && g[below + 1] === P.Empty;
        if (canL || canR) {
          const dir = canL && canR ? (this.rnd() < 0.5 ? -1 : 1) : canL ? -1 : 1;
          g[below + dir] = c;
          g[i] = P.Empty;
          continue;
        }

        // watery colours creep sideways across surfaces
        if (this.rnd() < FLOW[c]) {
          const dir = this.rnd() < 0.5 ? -1 : 1;
          const nx = x + dir;
          if (nx >= 0 && nx < COLS && g[row + nx] === P.Empty) {
            g[row + nx] = c;
            g[i] = P.Empty;
            continue;
          }
        }

        // paint tension: speckles surrounded by another colour get absorbed
        if (this.rnd() < 0.06) {
          const n1 = x > 0 ? g[i - 1] : 0;
          const n2 = x < COLS - 1 ? g[i + 1] : 0;
          const n3 = y > 0 ? g[i - COLS] : 0;
          const n4 = g[below];
          if (n1 && n1 === n2 && (n1 === n3 || n1 === n4) && n1 !== c && zoneColor(n1)) {
            g[i] = n1;
            continue;
          }
          if (n3 && n3 === n4 && (n3 === n1 || n3 === n2) && n3 !== c && zoneColor(n3)) {
            g[i] = n3;
            continue;
          }
        }

        // settled: wet neighbours of mixable colours slowly blend
        if (this.rnd() < this.mixRate) {
          const parents = this.stir ? PARENTS[c] : undefined;
          for (const d of [1, -1, COLS, -COLS]) {
            const j = i + d;
            if (j < 0 || j >= g.length) continue;
            if (d === 1 && x === COLS - 1) continue;
            if (d === -1 && x === 0) continue;
            const m = mixOf(c, g[j]);
            if (m) {
              g[i] = m;
              g[j] = m;
              break;
            }
            // stirred paint keeps taking up the colours it came from
            if (parents && (g[j] === parents[0] || g[j] === parents[1])) {
              g[j] = c;
              break;
            }
          }
        }
      }
    }
  }

  private stepClearing() {
    let removed = 0;
    for (let i = 0; i < this.clearing.length; i++) {
      if (this.clearing[i] > 0) {
        this.clearing[i]--;
        if (this.clearing[i] === 0) {
          this.grid[i] = P.Empty;
          removed++;
        }
      }
    }
    return removed;
  }

  /** How much connected colour it currently takes to pop, given how flooded
   *  the canvas is. Also drives the HUD hint. */
  private clearThreshold(): number {
    let filled = 0;
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] !== P.Empty) filled++;
    this.fill = filled / this.grid.length;
    const t = Math.max(0, Math.min(1, (this.fill - FLOOD_FROM) / (FLOOD_TO - FLOOD_FROM)));
    this.flooding = t > 0.5;
    const full = BLOCK * this.tuning.pop;
    return full + (CLEAR_SIZE_FLOODED - full) * t;
  }

  // Flood-fill connected same-colour zones (rainbow is a wildcard) and mark
  // big ones for clearing.
  private findZones() {
    const g = this.grid;
    const need = this.clearThreshold();
    const seen = new Uint8Array(g.length);
    const stack: number[] = [];
    const zone: number[] = [];
    let cleared = false;
    let biggest: number[] = [];
    let biggestColor = 0;

    for (let start = 0; start < g.length; start++) {
      const c0 = g[start];
      if (!zoneColor(c0)) continue;
      if (seen[start] || this.clearing[start]) continue;

      zone.length = 0;
      stack.length = 0;
      stack.push(start);
      seen[start] = 1;
      while (stack.length) {
        const i = stack.pop()!;
        zone.push(i);
        const x = i % COLS;
        if (x > 0) this.tryFill(i - 1, c0, seen, stack);
        if (x < COLS - 1) this.tryFill(i + 1, c0, seen, stack);
        if (i >= COLS) this.tryFill(i - COLS, c0, seen, stack);
        if (i < g.length - COLS) this.tryFill(i + COLS, c0, seen, stack);
      }

      if (zone.length >= need) {
        this.popZone(zone, c0);
        cleared = true;
      } else if (this.fill > DROWNING && zone.length > biggest.length) {
        biggest = zone.slice();
        biggestColor = c0;
      }
      // Rainbow joins any colour, so a patch that didn't pop leaves it free
      // for the next one that touches it.
      for (const i of zone) if (g[i] === P.Rainbow) seen[i] = 0;
    }

    // Nothing could pop on a drowning canvas — shed the largest zone anyway
    // so the board can never lock into an unplayable state.
    if (!cleared && this.fill > DROWNING && biggest.length >= B * B) {
      this.popZone(biggest, biggestColor);
    }
  }

  private popZone(zone: number[], color: number) {
    for (const i of zone) this.clearing[i] = CLEAR_ANIM;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = COMBO_WINDOW;
    this.lastClearSize = zone.length;

    const asked = color === this.request;
    const points = this.award(zone.length * this.combo * (asked ? REQUEST_PAYS : 1));
    const request = asked && points > 0; // a request waits for someone to be playing
    if (request) {
      this.requestsDone++;
      this.askNext();
    }
    let sx = 0, sy = 0;
    for (const i of zone) { sx += i % COLS; sy += (i / COLS) | 0; }
    this.popping.push({
      left: CLEAR_ANIM, color, x: sx / zone.length, y: sy / zone.length,
      n: zone.length, points, chain: this.combo, request,
      // a scatter of cells from all over the zone, to burst outward from
      bits: Array.from({ length: Math.min(90, 30 + zone.length / 60) }, () => zone[(this.rnd() * zone.length) | 0]),
    });
  }

  /** The moment a glowing zone lets go: it bursts from its middle, harder
   *  the bigger it was, and its word, sound and haptic all land now. */
  private stepPopping() {
    for (const z of this.popping) {
      if (--z.left > 0) continue;
      if (this.ended) continue; // the run is over: no word or sound on the results screen
      this.burstSparks(z.x, z.y, z.color, 40 + Math.min(80, z.n / 60));
      // like a balloon: the whole patch bursts into drops of its own colour,
      // each thrown away from the middle
      const k = this.opts.calm ? 0.4 : 1;
      for (const i of z.bits) {
        if (this.sparks.length > 2200) break;
        const x = i % COLS, y = (i / COLS) | 0;
        const dx = x - z.x, dy = y - z.y, d = Math.hypot(dx, dy) || 1;
        const v = (1 + this.rnd() * 1.8) * k;
        this.sparks.push({ x, y, color: z.color, vx: (dx / d) * v, vy: (dy / d) * v - 1.2 * k, life: 22 + this.rnd() * 26 });
      }
      this.rings.push({ x: z.x, y: z.y, color: z.color, age: 0, life: 26, size: 22 + Math.min(40, z.n / 120) + z.chain * 6 });
      this.embers(z.x, z.y, z.color, this.opts.calm ? 6 : 10 + Math.min(20, z.n / 300));
      this.say("chain", z.color, z.points, z.x, z.y, z.chain, z.request);
      if (z.chain >= 2) this.hitStop(z.chain >= 3 ? 6 : 4);
      this.onEvent("clear", z.chain);
    }
    this.popping = this.popping.filter((z) => z.left > 0);
  }

  private hitStop(frames: number) {
    // spaced out, so a cascade of pops doesn't stutter
    if (this.opts.calm || this.frame - this.lastHold < 30) return;
    this.holdFrames = frames;
    this.lastHold = this.frame;
  }

  private tryFill(j: number, c0: number, seen: Uint8Array, stack: number[]) {
    if (seen[j] || this.clearing[j]) return;
    const c = this.grid[j];
    if (c === c0 || c === P.Rainbow) {
      seen[j] = 1;
      stack.push(j);
    }
  }
}
