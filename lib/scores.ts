// Score tables. Everything lives on this device today, but entries are kept
// the way an online leaderboard would want them: see docs/leaderboard.md.

import type { Difficulty } from "./engine";

export interface ScoreEntry {
  name: string;
  score: number;
  at: number; // epoch ms; 0 for scores from before times were kept
  difficulty?: Difficulty; // missing means Normal, or a mode without a choice
}

export type Scores = Record<string, ScoreEntry[]>;

export type Period = "day" | "week" | "month" | "all";

export const PERIODS: { id: Period; label: string }[] = [
  { id: "day", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "all", label: "All time" },
];

export const TABLE_SIZE = 5; // places shown on a board

const byScore = (a: ScoreEntry, b: ScoreEntry) => b.score - a.score || a.at - b.at;

/** When the current day, week (from Monday) or month began, local time. */
export function periodStart(period: Period, now = Date.now()): number {
  if (period === "all") return -Infinity;
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (period === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === "month") d.setDate(1);
  return d.getTime();
}

const top = (list: ScoreEntry[], period: Period, now: number) => {
  const from = periodStart(period, now);
  return list.filter((e) => e.at >= from).sort(byScore).slice(0, TABLE_SIZE);
};

/** The board for a mode over a period. Daily runs are stored per day, so the
 *  Daily board gathers them all and lets the period narrow them down. */
export function board(scores: Scores, mode: string, period: Period, now = Date.now()): ScoreEntry[] {
  const list = mode === "daily"
    ? Object.entries(scores).filter(([k]) => k.startsWith("daily-")).flatMap(([, v]) => v)
    : scores[mode] ?? [];
  return top(list, period, now);
}

/** Would this score earn a place on the all-time board for that key? */
export function qualifies(scores: Scores, key: string, score: number): boolean {
  if (score <= 0) return false;
  const list = top(scores[key] ?? [], "all", Date.now());
  return list.length < TABLE_SIZE || score > list[list.length - 1].score;
}

/** Add an entry, keeping only what some board still needs to show. */
export function withScore(list: ScoreEntry[] | undefined, entry: ScoreEntry, now = Date.now()): ScoreEntry[] {
  const all = [...(list ?? []), entry];
  const keep = new Set(PERIODS.flatMap((p) => top(all, p.id, now)));
  return all.filter((e) => keep.has(e)).sort(byScore);
}
