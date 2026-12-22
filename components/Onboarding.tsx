"use client";

import { useRef, useState, type ReactNode } from "react";
import { isIPad } from "@/lib/brand";
import { haptic } from "@/lib/haptics";

// The app's first-launch screens: three pages you swipe or step through.
export default function Onboarding({ title, controls, background, onDone }: {
  title: ReactNode;
  controls: ReactNode;
  background: string;
  onDone: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const LAST = 2;

  const next = () => {
    haptic("light");
    if (page === LAST) return onDone();
    const el = track.current!;
    el.scrollTo({ left: (page + 1) * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="onboard" style={{ background }}>
      <button className="onboard-skip" onClick={onDone} style={{ visibility: page === LAST ? "hidden" : "visible" }}>
        Skip
      </button>
      <div className="onboard-track" ref={track}
        onScroll={(ev) => setPage(Math.round(ev.currentTarget.scrollLeft / ev.currentTarget.clientWidth))}>
        <section aria-label="Welcome">
          {title}
          <p>Every block is wet paint. Pour it, mix it and watch it settle.</p>
        </section>
        <section aria-label="Mixing and popping">
          <div className="mix-demo" aria-hidden><i /><i /><b /></div>
          <h2>Mix and pop</h2>
          <p>Pool one colour until the patch is big enough to pop. Red and blue make purple, and blends pop too.</p>
        </section>
        <section aria-label="Controls">
          <h2>{isIPad() ? "Play by touch" : "Play with your thumb"}</h2>
          {controls}
        </section>
      </div>
      <div className="onboard-dots" aria-hidden>
        {[0, 1, 2].map((i) => <i key={i} className={i === page ? "on" : ""} />)}
      </div>
      <button className="play" onClick={next}>{page === LAST ? "Start painting" : "Continue"}</button>
    </div>
  );
}
