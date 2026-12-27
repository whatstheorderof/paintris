"use client";

import { RGB, P, REQUEST_PAYS, type Shout as Said } from "@/lib/engine";

// One landing, one chain. Each further pop in the same cascade steps up.
export const CHAIN_NAME = ["Splash", "Double", "Triple", "Paintstorm"];

const css = (c: number) => c === P.Black ? "#9a9ac0" : `rgb(${(RGB[c] ?? [255, 255, 255]).join(",")})`;
const PAINTS = [P.Red, P.Orange, P.Yellow, P.Green, P.Blue, P.Purple].map(css);
const FIRE = ["#ffd24a", "#ff9a2e", "#ff5a36", "#ff9a2e"];

/** The letters' colours: the paint that popped, joined by more paints as the
 *  chain grows, until a Paintstorm uses them all. */
export function shoutColors(chain: number, color: number): string[] {
  if (chain >= 4) return PAINTS;
  const own = css(color);
  const at = Math.max(0, PAINTS.indexOf(own));
  return Array.from({ length: chain }, (_, k) => k ? PAINTS[(at + k * 2) % PAINTS.length] : own);
}

/** The big word over the board when paint pops. It plays once and clears
 *  itself; give it a new key to play again. */
export default function Shout({ said, calm }: { said: Said; calm: boolean }) {
  const blast = said.kind === "blast";
  const chain = Math.min(4, Math.max(1, said.chain)); // a pop always counts as at least one
  const word = blast ? "Kaboom" : CHAIN_NAME[chain - 1];
  const colors = blast ? FIRE : shoutColors(chain, said.color);
  const drops = calm ? 0 : blast ? 22 : 6 + chain * 4;
  return (
    <div className={`shout s${blast ? 4 : chain}${calm ? " calm" : ""}`} role="status">
      {blast && !calm && <i className="shock" style={{ left: `${said.x * 100}%`, top: `${said.y * 100}%` }} />}
      <div className="shout-word" aria-label={word} style={{ ["--n" as string]: word.length }}>
        {Array.from({ length: drops }, (_, i) => {
          const a = (i / drops) * Math.PI * 2 + (i % 3) * 0.3;
          const far = 26 + ((i * 37) % 24);
          return (
            <i key={i} className="shout-drop" aria-hidden style={{
              background: colors[i % colors.length],
              ["--dx" as string]: `${(Math.cos(a) * far).toFixed(1)}cqw`,
              ["--dy" as string]: `${(Math.sin(a) * far * 0.8).toFixed(1)}cqw`,
              ["--s" as string]: 0.5 + ((i * 53) % 10) / 10,
            }} />
          );
        })}
        {word.split("").map((ch, i) => (
          <b key={i} aria-hidden style={{ color: colors[i % colors.length], animationDelay: calm ? "0s" : `${i * 0.035}s` }}>{ch}</b>
        ))}
      </div>
      <div className="shout-points">
        {said.points > 0 && <>
          +{said.points.toLocaleString()}{!blast && said.chain > 1 && <em>×{said.chain}</em>}
          {said.request && <em>×{REQUEST_PAYS} asked for</em>}
        </>}
      </div>
    </div>
  );
}
