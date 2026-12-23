// The iPhone app's one-time "full game" purchase. The website is always full.
// The native half is ios/App/App/StorePlugin.swift.
import { useCallback, useEffect, useRef, useState } from "react";
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { IS_NATIVE } from "./brand";

export type BuyResult = "purchased" | "cancelled" | "pending" | "unavailable" | "failed";

/** `unlocked` is missing when the App Store did not say. */
interface Status { unlocked?: boolean; price?: string; testMode: boolean }

interface StorePlugin {
  status(): Promise<Status>;
  buy(): Promise<{ result: BuyResult }>;
  restore(): Promise<{ unlocked?: boolean; cancelled?: boolean }>;
  resetTest(): Promise<void>;
  addListener(e: "change", fn: (s: { unlocked: boolean }) => void): Promise<PluginListenerHandle>;
}

/** What stays free in the app. Everything else comes with the full game. */
export const FREE = {
  modes: ["classic", "zen"],
  themes: ["midnight", "canvas"],
  packs: ["zen", "off"],
  ambiences: ["night", "off"],
};

// Stand-in for when the app build runs in a desktop browser, as the tests do.
// On an iPhone the native plugin always answers instead.
const browserStore = (): Omit<StorePlugin, "addListener"> => {
  const w = window as unknown as { __store?: { owned: boolean; next: BuyResult; price?: string } };
  const s = (w.__store ??= { owned: false, next: "purchased", price: "£3.99" });
  return {
    status: async () => ({ unlocked: s.owned, price: s.price, testMode: true }),
    buy: async () => { if (s.next === "purchased") s.owned = true; return { result: s.next }; },
    restore: async () => ({ unlocked: s.owned }),
    resetTest: async () => { s.owned = false; },
  };
};

const Store = IS_NATIVE
  ? registerPlugin<StorePlugin>("Store", { web: async () => browserStore() as StorePlugin })
  : null;

// Remembered so a paying player never sees a lock flash by at launch, or
// loses anything offline. The App Store's answer replaces it when it arrives.
const KEY = "paintpour-full";

export function useStore() {
  const [full, setFullState] = useState(!IS_NATIVE);
  /** True once the App Store, not just the cache, has answered. */
  const [checked, setChecked] = useState(!IS_NATIVE);
  const [price, setPrice] = useState<string | null>(null);
  const [testMode, setTestMode] = useState(false);
  const busy = useRef(false);

  const setFull = useCallback((v: boolean) => {
    setFullState(v);
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* private mode */ }
  }, []);

  const refresh = useCallback(async () => {
    if (!Store) return;
    try {
      const s = await Store.status();
      if (s.unlocked !== undefined) setFull(s.unlocked);
      setPrice(s.price ?? null);
      setTestMode(s.testMode);
      if (s.unlocked !== undefined) setChecked(true);
    } catch { /* keep what we remembered */ }
  }, [setFull]);

  useEffect(() => {
    if (!Store) return;
    try { if (localStorage.getItem(KEY) === "1") setFullState(true); } catch { /* private mode */ }
    refresh();
    let handle: PluginListenerHandle | undefined;
    Store.addListener("change", (s) => setFull(s.unlocked)).then((h) => { handle = h; }, () => {});
    return () => { handle?.remove(); };
  }, [refresh, setFull]);

  const buy = async (): Promise<BuyResult> => {
    if (!Store || busy.current) return "cancelled";
    busy.current = true;
    try {
      const { result } = await Store.buy();
      if (result === "purchased") setFull(true);
      return result;
    } catch {
      return "failed";
    } finally {
      busy.current = false;
    }
  };

  const restore = async (): Promise<"restored" | "none" | "cancelled" | "failed"> => {
    if (!Store) return "none";
    try {
      const r = await Store.restore();
      if (r.unlocked !== undefined) setFull(r.unlocked);
      return r.unlocked ? "restored" : r.cancelled ? "cancelled" : "none";
    } catch {
      return "failed";
    }
  };

  const resetTest = async () => { await Store?.resetTest(); await refresh(); };

  return { full, checked, price, testMode, refresh, buy, restore, resetTest };
}
