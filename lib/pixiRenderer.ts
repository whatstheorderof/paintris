// PixiJS presentation layer. The CPU-composited paint grid uploads as a
// buffer texture each frame and is drawn by a custom mesh shader that adds
// wet-paint shading (mask-derived normals, blinn specular, moving sheen).
// Sparks render as pooled GPU sprites with additive glow on dark themes —
// far more particles than canvas compositing could afford.
// Returns null when WebGL is unavailable; the caller falls back to 2D.

import { BOMB_REACH, COLS, ROWS, RGB, P, SLAM_LIFE, type Ring, type Slam, type Spark } from "./engine";

const VERT = `
attribute vec2 aVertexPosition;
attribute vec2 aUvs;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = aUvs;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}
`;

const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uSampler;
uniform float uT;
uniform vec2 uPx;
void main() {
  vec4 c = texture2D(uSampler, vUv);
  float a = c.a;
  float ax1 = texture2D(uSampler, vUv - vec2(uPx.x, 0.0)).a;
  float ax2 = texture2D(uSampler, vUv + vec2(uPx.x, 0.0)).a;
  float ay1 = texture2D(uSampler, vUv - vec2(0.0, uPx.y)).a;
  float ay2 = texture2D(uSampler, vUv + vec2(0.0, uPx.y)).a;
  vec3 n = normalize(vec3((ax1 - ax2) * 1.6, (ay2 - ay1) * 1.6, 0.7));
  vec3 L = normalize(vec3(-0.35, 0.55, 0.75));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float diff = 0.88 + 0.24 * max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, H), 0.0), 42.0);
  float sheen = 0.045 * sin((vUv.x - vUv.y) * 20.0 + uT * 0.45);
  vec3 col = c.rgb * mix(1.0, diff, a) + (spec * 0.5 + sheen) * a;
  gl_FragColor = vec4(col, 1.0);
}
`;

// The active piece and its landing preview are drawn as real geometry rather
// than baked into the low-res paint grid, so their edges stay crisp at any
// display size.
export interface PieceDraw {
  blocks: [number, number][];
  x: number;
  y: number;
  color: number;
  ghostDy: number;
  cell: number; // grid cells per block edge
  calm?: boolean; // calm motion or reduced motion: drips hang still
}

// A cheap, stable 0..1 hash so each drip keeps its own size and rhythm.
const hash = (...n: number[]) => {
  let h = 2166136261;
  for (const v of n) h = Math.imul(h ^ (v * 374761393 + 668265263), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};

/** Impact effects drawn over the paint: the streak behind a hard drop and
 *  the rings that spread from pops and bombs. */
export interface Impact { slam: Slam | null; rings: Ring[] }

export interface PaintRenderer {
  draw(t: number, sparks: Spark[], light: boolean, piece: PieceDraw | null, fx?: Impact): void;
  destroy(): void;
}

function hexOf(color: number, t: number, life: number): number {
  if (color === P.Rainbow) {
    const h = ((t * 2 + life * 10) % 360) / 60;
    const x = Math.round((1 - Math.abs((h % 2) - 1)) * 255);
    const seg: [number, number, number][] = [
      [255, x, 0], [x, 255, 0], [0, 255, x], [0, x, 255], [x, 0, 255], [255, 0, x],
    ];
    const [r, g, b] = seg[Math.min(5, h | 0)];
    return (r << 16) | (g << 8) | b;
  }
  const [r, g, b] = RGB[color] ?? [255, 255, 255];
  return (r << 16) | (g << 8) | b;
}

export async function createPixiRenderer(
  canvas: HTMLCanvasElement,
  gridW: number,
  gridH: number,
  scale: number,
  pixels: Uint8ClampedArray
): Promise<PaintRenderer | null> {
  try {
    const PIXI = await import("pixi.js");
    const W = gridW * scale;
    const H = gridH * scale;
    const app = new PIXI.Application({
      view: canvas,
      width: W,
      height: H,
      // Render above CSS size so the board stays sharp on retina displays.
      // autoDensity stays off — CSS owns the display size.
      resolution: Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2),
      autoDensity: false,
      antialias: true,
      autoStart: false,
      backgroundAlpha: 1,
      powerPreference: "high-performance",
    });

    // the paint grid as a live buffer texture (raw alpha = paint mask)
    const data = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    const baseTexture = PIXI.BaseTexture.fromBuffer(data, gridW, gridH, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      alphaMode: PIXI.ALPHA_MODES.NPM,
    });
    const texture = new PIXI.Texture(baseTexture);

    const geometry = new PIXI.Geometry()
      .addAttribute("aVertexPosition", [0, 0, W, 0, W, H, 0, H], 2)
      .addAttribute("aUvs", [0, 0, 1, 0, 1, 1, 0, 1], 2)
      .addIndex([0, 1, 2, 0, 2, 3]);
    const shader = PIXI.Shader.from(VERT, FRAG, {
      uSampler: texture,
      uT: 0,
      uPx: [1 / gridW, 1 / gridH],
    });
    const mesh = new PIXI.Mesh(geometry, shader);
    app.stage.addChild(mesh);

    // impact layer under the piece: drop streaks and pop rings
    const fxGfx = new PIXI.Graphics();
    app.stage.addChild(fxGfx);
    const drawFx = (fx: Impact | undefined, t: number) => {
      fxGfx.clear();
      if (!fx) return;
      const s = fx.slam;
      if (s) {
        // A streak of the piece's paint down the path it fell, brightest
        // where it hit, thinning and fading in a fifth of a second.
        const k = s.age / SLAM_LIFE;
        const hue = hexOf(s.color, t, 0);
        const bands = 16;
        for (let i = 0; i < bands; i++) {
          const a = i / bands, b = (i + 1) / bands;
          const y0 = s.from + (s.to - s.from) * a, y1 = s.from + (s.to - s.from) * b;
          const inset = s.w * (0.18 + 0.3 * k) * (1 - b * 0.6);
          fxGfx.beginFill(hue, 0.42 * b * b * (1 - k))
            .drawRect((s.x + inset) * scale, y0 * scale, (s.w - inset * 2) * scale, (y1 - y0) * scale)
            .endFill();
        }
      }
      for (const r of fx.rings) {
        const k = r.age / r.life;
        const ease = 1 - (1 - k) * (1 - k);
        fxGfx.lineStyle(Math.max(1, (1 - k) * 4 * scale), hexOf(r.color, t, 0), 0.55 * (1 - k))
          .drawCircle(r.x * scale, r.y * scale, r.size * (0.25 + 0.75 * ease) * scale);
      }
      fxGfx.lineStyle(0);
    };

    // crisp vector layer for the falling piece and its landing preview
    const pieceGfx = new PIXI.Graphics();
    app.stage.addChild(pieceGfx);

    const drawPiece = (p: PieceDraw | null, t: number, light: boolean) => {
      pieceGfx.clear();
      if (!p) return;
      const px = p.cell * scale; // block edge in logical pixels

      // The bomb is a ball with a lit fuse, and the shaft it will open shows
      // on the board so you can aim it.
      if (p.color === P.Bomb) {
        const cx = (p.x + p.cell) * scale, cy = (p.y + p.cell) * scale;
        const land = cy + p.ghostDy * scale;
        const beat = 0.5 + 0.5 * Math.sin(t * 0.9);
        const left = Math.max(0, cx - BOMB_REACH * scale), right = Math.min(COLS * scale, cx + BOMB_REACH * scale);
        pieceGfx.beginFill(0xff7a2b, 0.12 + 0.08 * beat)
          .drawRect(left, land, right - left, ROWS * scale - land).endFill();
        pieceGfx.beginFill(0xff7a2b, 0.12 + 0.08 * beat)
          .arc(cx, land, BOMB_REACH * scale, Math.PI, 0).endFill();
        pieceGfx.beginFill(0xffb020, 0.25 + 0.2 * beat).drawCircle(cx, cy, px * (1.08 + 0.12 * beat)).endFill();
        pieceGfx.beginFill(0xff5a36).drawCircle(cx, cy, px * 0.95).endFill();
        pieceGfx.beginFill(0xffb020, 0.35 + 0.5 * beat).drawCircle(cx, cy, px * 0.6).endFill();
        pieceGfx.beginFill(0xffffff, 0.5).drawEllipse(cx - px * 0.36, cy - px * 0.42, px * 0.22, px * 0.13).endFill();
        pieceGfx.lineStyle(px * 0.13, light ? 0x4a3a2a : 0xe8d8bc)
          .moveTo(cx + px * 0.45, cy - px * 0.82).quadraticCurveTo(cx + px * 0.7, cy - px * 1.25, cx + px * 1, cy - px * 1.1)
          .lineStyle(0);
        pieceGfx.beginFill(0xffe27a).drawCircle(cx + px, cy - px * 1.1, px * (0.14 + 0.12 * beat)).endFill();
        return;
      }
      // Rainbow paint has to look like rainbow while it falls, not a single
      // cycling hue that only becomes a spectrum once it lands.
      const rainbowPiece = p.color === P.Rainbow;
      // Black paint vanishes on the dark canvases while it falls, so lift it
      // a little there. Once it lands the gloss shader gives it an edge.
      const hueAt = (bx: number, by: number) =>
        rainbowPiece ? hexOf(P.Rainbow, t + (bx * 2 + by) * 26, 0)
        : p.color === P.Black && !light ? 0x55556a
        : hexOf(p.color, t, 0);
      const r = Math.max(2, px * 0.22);
      const has = new Set(p.blocks.map(([bx, by]) => `${bx},${by}`));
      const at = (bx: number, by: number) => has.has(`${bx},${by}`);

      // One block of the piece, with only its outside corners rounded, so the
      // piece reads as a single slab of paint rather than four separate tiles.
      const slab = (bx: number, by: number, X: number, Y: number, seam = 0.6) => {
        const up = at(bx, by - 1), dn = at(bx, by + 1), lf = at(bx - 1, by), rt = at(bx + 1, by);
        const tl = up || lf ? 0 : r, tr = up || rt ? 0 : r;
        const br = dn || rt ? 0 : r, bl = dn || lf ? 0 : r;
        // overlap seams by a hair so no hairline shows between blocks
        const o = seam;
        const x0 = X - (lf ? o : 0), y0 = Y - (up ? o : 0);
        const x1 = X + px + (rt ? o : 0), y1 = Y + px + (dn ? o : 0);
        pieceGfx.moveTo(x0 + tl, y0)
          .lineTo(x1 - tr, y0).arcTo(x1, y0, x1, y0 + tr, tr)
          .lineTo(x1, y1 - br).arcTo(x1, y1, x1 - br, y1, br)
          .lineTo(x0 + bl, y1).arcTo(x0, y1, x0, y1 - bl, bl)
          .lineTo(x0, y0 + tl).arcTo(x0, y0, x0 + tl, y0, tl)
          .closePath();
      };

      // landing preview: a faint wash where the piece will set down
      if (p.ghostDy > p.cell) {
        for (const [bx, by] of p.blocks) {
          pieceGfx.beginFill(hueAt(bx, by), 0.16);
          slab(bx, by, (p.x + bx * p.cell) * scale, (p.y + by * p.cell + p.ghostDy) * scale, 0);
          pieceGfx.endFill();
        }
      }

      for (const [bx, by] of p.blocks) {
        pieceGfx.beginFill(hueAt(bx, by));
        slab(bx, by, (p.x + bx * p.cell) * scale, (p.y + by * p.cell) * scale);
        pieceGfx.endFill();
      }

      // Wet sheen on the top face.
      let sheenDone = false;
      for (const [bx, by] of p.blocks) {
        const X = (p.x + bx * p.cell) * scale;
        const Y = (p.y + by * p.cell) * scale;
        if (!at(bx, by - 1) && !at(bx - 1, by) && !sheenDone) {
          sheenDone = true;
          pieceGfx.beginFill(0xffffff, 0.24)
            .drawEllipse(X + px * 0.4, Y + px * 0.19, px * 0.24, px * 0.07).endFill();
        }
      }
      drawDrips(p, t, px, hueAt, at);
    };

    // Paint drips under every block edge that faces down. Each one stretches
    // and relaxes at its own pace, and some swell into a bead that lets go.
    // A turn shakes them into new places and they swing for a moment;
    // sliding drags them back the way the piece came.
    const drip = { key: "", lastY: 0, lastX: 0, seed: 0, turns: 0, born: 0, swing: 0, lean: 0 };
    const drawDrips = (
      p: PieceDraw, t: number, px: number,
      hueAt: (bx: number, by: number) => number, at: (bx: number, by: number) => boolean,
    ) => {
      if (p.color === P.Bomb) return;
      const key = p.blocks.map(([bx, by]) => bx * 4 + by).join();
      if (key !== drip.key) {
        const respawn = !drip.key || p.y < drip.lastY - p.cell;
        if (respawn) { drip.seed++; drip.turns = 0; drip.swing = 0; }
        else { drip.turns++; drip.swing = 1; }
        drip.key = key;
        drip.born = t;
        drip.lastX = p.x;
      }
      const calm = !!p.calm;
      const vx = p.x - drip.lastX;
      drip.lastX = p.x;
      drip.lastY = p.y;
      drip.lean += ((calm ? 0 : Math.max(-1, Math.min(1, -vx * 0.35))) - drip.lean) * 0.18;
      drip.swing *= 0.93;
      const grow = calm ? 1 : Math.min(1, (t - drip.born) / 4);
      const ease = 1 - (1 - grow) * (1 - grow);

      for (const [bx, by] of p.blocks) {
        if (at(bx, by + 1)) continue;
        const k = hash(bx, by, drip.seed, drip.turns);
        const spots = k < 0.55 ? [0.22 + k * 0.5] : [0.2 + (k - 0.55) * 0.3, 0.6 + (k - 0.55) * 0.4];
        const color = hueAt(bx, by);
        for (const [i, u] of spots.entries()) {
          const h = hash(bx, by, i, drip.seed, drip.turns, 7);
          const X = (p.x + bx * p.cell) * scale + px * u;
          const Y = (p.y + by * p.cell + p.cell) * scale - 0.5;
          const size = 0.6 + h * 0.5;
          const rate = 0.35 + h * 0.3;
          const wave = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * rate + h * 40);
          let len = px * (0.12 + 0.16 * wave) * size * ease;
          const rb = px * (0.07 + 0.04 * size);
          const sway = (drip.lean * 0.18 + drip.swing * 0.22 * Math.sin((t - drip.born) * 2.2 + i)) * px;

          // Every other drip swells into a bead, lets it go, and starts over.
          let bead = -1;
          if (!calm && h > 0.45) {
            const period = 22 + h * 18;
            const c = ((t + h * 97) % period) / period;
            if (c < 0.82) len += px * 0.22 * size * c * ease;
            else bead = (c - 0.82) / 0.18;
          }
          const tip = X + sway;
          const end = Y + len;
          const sh = rb * 1.9;
          pieceGfx.beginFill(color)
            // a teardrop: wide where it leaves the slab, a thin neck, a round bulb
            .moveTo(X - sh, Y)
            .bezierCurveTo(X - rb * 0.5, Y, (X + tip) / 2 - rb * 0.7, Y + (end - Y) * 0.3, (X + tip) / 2 - rb * 0.7, Y + (end - Y) * 0.55)
            .bezierCurveTo(tip - rb * 0.7, end - rb * 1.1, tip - rb, end - rb * 0.9, tip - rb, end)
            .arc(tip, end, rb, Math.PI, 0, true)
            .bezierCurveTo(tip + rb, end - rb * 0.9, tip + rb * 0.7, end - rb * 1.1, (X + tip) / 2 + rb * 0.7, Y + (end - Y) * 0.55)
            .bezierCurveTo((X + tip) / 2 + rb * 0.7, Y + (end - Y) * 0.3, X + rb * 0.5, Y, X + sh, Y)
            .closePath()
            .endFill();
          if (bead >= 0) {
            // the bead that let go: falls clear and fades
            const fall = end + px * (0.25 + 1.4 * bead * bead);
            pieceGfx.beginFill(color, 1 - bead).drawCircle(tip, fall, rb * (1.15 - 0.4 * bead)).endFill();
          }
        }
      }
    };

    // soft round spark texture
    const g = new PIXI.Graphics();
    g.beginFill(0xffffff, 0.35).drawCircle(8, 8, 8).endFill();
    g.beginFill(0xffffff, 0.6).drawCircle(8, 8, 5).endFill();
    g.beginFill(0xffffff, 1).drawCircle(8, 8, 2.5).endFill();
    const sparkTex = app.renderer.generateTexture(g);
    g.destroy();

    const sparkLayer = new PIXI.Container();
    app.stage.addChild(sparkLayer);
    const pool: InstanceType<typeof PIXI.Sprite>[] = [];

    return {
      draw(t: number, sparks: Spark[], light: boolean, piece: PieceDraw | null, fx?: Impact) {
        baseTexture.update();
        shader.uniforms.uT = t;
        drawFx(fx, t);
        drawPiece(piece, t, light);

        while (pool.length < sparks.length) {
          const s = new PIXI.Sprite(sparkTex);
          s.anchor.set(0.5);
          sparkLayer.addChild(s);
          pool.push(s);
        }
        const blend = light ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
        for (let i = 0; i < pool.length; i++) {
          const sp = pool[i];
          if (i < sparks.length) {
            const k = sparks[i];
            sp.visible = true;
            sp.position.set(k.x * scale, k.y * scale);
            sp.tint = hexOf(k.color, t, k.life);
            sp.alpha = Math.min(1, k.life / 18);
            const sc = 0.35 + Math.min(1, k.life / 45) * 0.55;
            sp.scale.set(sc);
            sp.blendMode = blend;
          } else {
            sp.visible = false;
          }
        }
        app.render();
      },
      destroy() {
        app.destroy(false, { children: true, texture: true, baseTexture: true });
      },
    };
  } catch {
    return null;
  }
}
