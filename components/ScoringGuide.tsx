"use client";

import { BLOCK, POP_BLOCKS, P } from "@/lib/engine";
import { CHAIN_NAME, shoutColors } from "@/components/Shout";

const RED = "#e5344a", BLUE = "#2f7fe8", YELLOW = "#f7c948";
const MIXES: [string, string, string, string][] = [
  [RED, BLUE, "#762696", "purple"],
  [BLUE, YELLOW, "#3ec96e", "green"],
  [RED, YELLOW, "#f77f3a", "orange"],
];

/** How scoring works, in pictures. Shared by How to play, the pause menu and
 *  the website's side panel, so they can never disagree. */
export default function ScoringGuide() {
  const pop = BLOCK * POP_BLOCKS;
  return (
    <div className="guide">
      <section>
        <div className="g-pool" aria-hidden>
          <span>{Array.from({ length: POP_BLOCKS }, (_, i) => <i key={i} />)}</span>
          <svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
          <span className="g-burst">{Array.from({ length: 8 }, (_, i) => (
            <i key={i} style={{ transform: `rotate(${i * 45}deg) translateY(-19px)` }} />
          ))}</span>
        </div>
        <p>Join {POP_BLOCKS} blocks of one colour to pop them</p>
      </section>

      <section>
        <div className="g-chain">
          {CHAIN_NAME.map((name, i) => {
            const colors = shoutColors(i + 1, P.Red);
            return (
              <div key={name}>
                <em>×{i + 1}{i === 3 && "+"}</em>
                <i style={{
                  height: 18 + i * 20,
                  background: colors.length > 1 ? `linear-gradient(0deg, ${colors.join(", ")})` : colors[0],
                }} />
                <b>{name}</b>
                <small>{(pop * (i + 1)).toLocaleString()}</small>
              </div>
            );
          })}
        </div>
        <p>One pop sets off the next. Points multiply.</p>
      </section>

      <section>
        <div className="g-mix">
          {MIXES.map(([a, b, mix, name]) => (
            <div key={name}>
              <span aria-hidden><i style={{ background: a }} /><i style={{ background: b }} /></span>
              <i style={{ background: mix }} aria-hidden />
              <small>{name}</small>
            </div>
          ))}
        </div>
        <p>Touching colours mix, and mixes pop too</p>
      </section>

      <section>
        <div className="g-bomb" aria-hidden><i /><b /><i /></div>
        <p>Stacked too high? A paint bomb comes to clear what&apos;s below.</p>
      </section>
    </div>
  );
}
