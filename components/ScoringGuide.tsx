"use client";

import { BLOCK, DIFFICULTY, IDLE_PIECES, P, REQUEST_PAYS, type Difficulty } from "@/lib/engine";
import { CHAIN_NAME, shoutColors } from "@/components/Shout";

const RED = "#e5344a", BLUE = "#2f7fe8", YELLOW = "#f7c948";
const MIXES: [string, string, string, string][] = [
  [RED, BLUE, "#762696", "purple"],
  [BLUE, YELLOW, "#3ec96e", "green"],
  [RED, YELLOW, "#f77f3a", "orange"],
];

/** How scoring works, in pictures. Shared by How to play, the pause menu and
 *  the website's side panel, so they can never disagree. */
export default function ScoringGuide({ difficulty }: { difficulty: Difficulty }) {
  const { pop: blocks, points } = DIFFICULTY[difficulty];
  const pop = BLOCK * blocks * points;
  return (
    <div className="guide">
      <section>
        <div className="g-pool" aria-hidden>
          <span>{Array.from({ length: blocks }, (_, i) => <i key={i} />)}</span>
          <svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
          <span className="g-burst">{Array.from({ length: 8 }, (_, i) => (
            <i key={i} style={{ transform: `rotate(${i * 45}deg) translateY(-19px)` }} />
          ))}</span>
        </div>
        <p>Join {blocks} blocks of one colour to pop them</p>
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

      <section>
        <div className="g-ask" aria-hidden><i /><b>×{REQUEST_PAYS}</b></div>
        <p>Zen asks for a colour. Pop that one for {REQUEST_PAYS} times the points.</p>
      </section>

      <section>
        <div className="g-levels">
          {(Object.keys(DIFFICULTY) as Difficulty[]).map((id) => (
            <div key={id} className={id === difficulty ? "on" : ""}>
              <b>{DIFFICULTY[id].name}</b>
              <small>{DIFFICULTY[id].pop} to pop</small>
              <small>points ×{DIFFICULTY[id].points}</small>
            </div>
          ))}
        </div>
        <p>Harder pours faster and pays more. Daily and Puzzle are the same for everyone.</p>
      </section>

      <section>
        <p className="g-only">Points need a player. Let {IDLE_PIECES} pieces in a row land untouched and scoring pauses until you move one.</p>
      </section>
    </div>
  );
}
