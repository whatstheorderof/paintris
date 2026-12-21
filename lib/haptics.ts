// Taps you can feel, iPhone app only. The plugin is loaded on demand, and the
// website build drops the import entirely.
import { IS_NATIVE } from "./brand";

type Kind = "tick" | "light" | "medium" | "success";

let on = true;
let play: ((k: Kind) => void) | null = null;

export async function setHaptics(enabled: boolean) {
  on = enabled;
  if (!IS_NATIVE || !enabled || play) return;
  const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
  play = (k) => {
    const done =
      k === "tick" ? Haptics.selectionChanged()
      : k === "success" ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: k === "light" ? ImpactStyle.Light : ImpactStyle.Medium });
    done.catch(() => {}); // no haptics hardware
  };
  // selectionChanged only fires inside a selection session
  Haptics.selectionStart().catch(() => {});
}

export function haptic(k: Kind) {
  if (on) play?.(k);
}
