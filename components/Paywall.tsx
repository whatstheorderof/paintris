"use client";

import { useState } from "react";
import { AMBIENCES, PACKS } from "@/lib/sfx";
import { THEMES } from "@/lib/meta";
import { FREE, type useStore } from "@/lib/store";
import { haptic } from "@/lib/haptics";

const extra = (all: { id: string }[], free: string[]) => all.filter((x) => !free.includes(x.id)).length;

// The app's unlock screen. The price always comes from the App Store.
export default function Paywall({ store, background, onClose }: {
  store: ReturnType<typeof useStore>;
  background: string;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);

  const run = async (fn: () => Promise<string>) => {
    setWorking(true);
    setNote("");
    setNote(await fn());
    setWorking(false);
  };
  const buy = () => run(async () => {
    const result = await store.buy();
    if (result === "purchased") { haptic("success"); onClose(); }
    return result === "pending" ? "Waiting for approval. Everything unlocks as soon as it's given."
      : result === "unavailable" ? "The App Store can't be reached right now. Try again in a moment."
      : result === "failed" ? "That didn't go through. Try again in a moment."
      : "";
  });
  const restore = () => run(async () => {
    const result = await store.restore();
    if (result === "restored") { haptic("success"); onClose(); }
    return result === "none" ? "No earlier purchase found for this Apple Account."
      : result === "failed" ? "The App Store can't be reached right now. Try again in a moment."
      : "";
  });

  return (
    <div className="paywall" style={{ background }} role="dialog" aria-modal aria-label="Full game">
      <button className="round-btn" onClick={onClose} aria-label="Close">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div className="paywall-body">
        <div className="paywall-dabs" aria-hidden><i /><i /><i /><i /><i /></div>
        <h2>Open the whole paint box</h2>
        <ul>
          <li><b>4 more modes</b> Levels, Rush, Daily and Puzzle</li>
          <li><b>{extra(THEMES, FREE.themes)} more canvases</b> light and dark</li>
          <li><b>{extra(PACKS, FREE.packs)} more sound packs</b> and {extra(AMBIENCES, FREE.ambiences)} background tracks</li>
        </ul>
        <p>Pay once and keep it. No ads, no subscription. Classic and Zen are always free.</p>
      </div>
      <p className="paywall-note" role="status">{note || (store.testMode ? "Test mode: nothing is charged." : "")}</p>
      {store.price ? (
        <button className="play" disabled={working} onClick={buy}>Unlock for {store.price}</button>
      ) : (
        <button className="play" disabled={working} onClick={() => run(async () => {
          await store.refresh();
          return "If the price doesn't appear, check your internet connection.";
        })}>Check the price</button>
      )}
      <button className="link-btn" disabled={working} onClick={restore}>Restore purchases</button>
    </div>
  );
}
