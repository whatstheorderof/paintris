"use client";

import { useRef, type PointerEvent, type RefObject } from "react";
import { COLS, STEP, type Engine, type Piece } from "@/lib/engine";
import { haptic } from "@/lib/haptics";

const SLOP = 10; // px a finger may wander and still count as a tap
const TAP_MS = 350;
const GAIN = 1.15; // the piece runs slightly ahead, so edges are a short reach
const FLICK = 0.75; // px per ms at lift-off that turns a drag into a flick
// Dragging up does nothing else, so an unhurried swipe can still mean hold.
const SWIPE_UP = 0.3;
const SWIPE_MS = 500; // or one short upward stroke, even if it ends slowly
const FLICK_MIN = 36; // px a flick has to cover

interface Drag {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  ax: number; // where the last sideways step was taken
  ay: number; // where the last downward pull was taken
  axis: "" | "x" | "y";
  /** The piece under the finger. A new piece never inherits a drop. */
  piece: Piece | null;
  track: { y: number; t: number }[];
}

/** Drag to move, tap to turn, drag down to lower, flick down to drop, swipe up
 *  to hold. Works anywhere on the play screen, not just on the piece. */
export function useBoardGestures(
  engine: RefObject<Engine | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
  active: () => boolean
) {
  const drag = useRef<Drag | null>(null);

  const onPointerDown = (ev: PointerEvent) => {
    if (!active() || drag.current) return;
    if ((ev.target as Element).closest("button, a")) return;
    const { clientX: x, clientY: y, timeStamp: t } = ev;
    drag.current = {
      id: ev.pointerId, x0: x, y0: y, t0: t, ax: x, ay: y, axis: "",
      piece: engine.current?.piece ?? null, track: [{ y, t }],
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const onPointerMove = (ev: PointerEvent) => {
    const d = drag.current;
    const e = engine.current;
    if (!d || d.id !== ev.pointerId) return;
    if (!active() || !e || !canvas.current) { drag.current = null; return; }
    const { clientX: x, clientY: y, timeStamp: t } = ev;
    d.track.push({ y, t });
    while (d.track.length > 2 && t - d.track[0].t > 90) d.track.shift();

    // px on screen per simulation cell
    const cell = canvas.current.getBoundingClientRect().width / COLS;

    if (!d.axis) {
      const dx = Math.abs(x - d.x0), dy = Math.abs(y - d.y0);
      if (Math.max(dx, dy) < SLOP) return;
      d.axis = dx >= dy ? "x" : "y";
      d.ax = x;
      d.ay = y;
    } else if (d.axis === "x" && y - d.ay > cell * STEP * 3) {
      d.axis = "y"; // steered into place, now pulling down
      d.ay = y;
    } else if (d.axis === "y" && Math.abs(x - d.ax) > cell * STEP * 2) {
      d.axis = "x";
      d.ax = x;
    }

    if (d.axis === "x") {
      const step = (cell * STEP) / GAIN;
      while (Math.abs(x - d.ax) >= step) {
        const dir = x > d.ax ? 1 : -1;
        if (!e.slide(dir)) { d.ax = x; break; } // at a wall: turn back at once
        d.ax += dir * step;
        d.ay = y;
        haptic("tick");
      }
    } else if (d.piece === e.piece && y > d.ay) {
      const cells = Math.floor((y - d.ay) / cell);
      e.pull(cells);
      d.ay += cells * cell;
      d.ax = x;
    } else {
      d.ay = Math.max(d.ay, y);
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== ev.pointerId) return;
    drag.current = null;
    const e = engine.current;
    if (!active() || !e) return;
    const { clientX: x, clientY: y, timeStamp: t } = ev;
    const dx = x - d.x0, dy = y - d.y0;
    if (!d.axis) {
      if (t - d.t0 <= TAP_MS) { e.rotate(); haptic("light"); }
      return;
    }
    if (d.piece !== e.piece || Math.abs(dy) < FLICK_MIN || Math.abs(dy) < Math.abs(dx)) return;
    const from = d.track[0];
    const speed = (y - from.y) / Math.max(1, t - from.t);
    if (speed > FLICK) { e.hardDrop(); haptic("medium"); }
    else if (speed < -SWIPE_UP || (dy < 0 && t - d.t0 < SWIPE_MS)) { e.hold(); haptic("light"); }
  };

  const onPointerCancel = (ev: PointerEvent) => {
    if (drag.current?.id === ev.pointerId) drag.current = null;
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
