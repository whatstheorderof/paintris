"use client";

import { useEffect } from "react";

// Mounted only in the iOS app build. Small fixes for running inside WKWebView
// rather than Safari; it renders nothing.
export default function NativeShell() {
  useEffect(() => {
    // Ask WebKit to treat game audio as ambient (iOS 17+): it mixes with the
    // player's own music and follows the silent switch, matching the native
    // AVAudioSession category set in AppDelegate.swift.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) {
      try {
        nav.audioSession.type = "ambient";
      } catch {
        /* older WebKit */
      }
    }

    // Links (the zaney.dev credit) must open in Safari, not replace the game
    // inside the app's web view.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.origin === window.location.origin) return;
      // mailto: links are left to the web view, which hands them to Mail.
      if (a.protocol === "mailto:") return;
      e.preventDefault();
      window.open(a.href, "_blank", "noopener");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
