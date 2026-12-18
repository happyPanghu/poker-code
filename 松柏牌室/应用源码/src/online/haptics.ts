import { useEffect } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export type HapticKind = "light" | "selection" | "medium" | "heavy" | "none";

let lastHapticAt = 0;

export function tapHaptic(kind: HapticKind = "light") {
  if (kind === "none") return;
  const now = Date.now();
  if (now - lastHapticAt < 45) return;
  lastHapticAt = now;

  if (Platform.OS === "web") {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(
          kind === "heavy" ? 18 : kind === "medium" ? 12 : kind === "selection" ? 6 : 9,
        );
      }
    } catch {
      // ignore unsupported browsers
    }
    return;
  }

  try {
    if (kind === "selection") {
      void Haptics.selectionAsync().catch(() => {});
    } else if (kind === "heavy") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    } else if (kind === "medium") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  } catch {
    // ignore unsupported environments
  }
}

/** Web 端兜底：对原生 button/a 及可交互元素捕获轻震反馈 */
export function useGlobalWebHaptics() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const selector =
      'button, a[href], [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="link"]';
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      const hit = target?.closest?.(selector) as HTMLElement | null;
      if (!hit) return;
      if (
        hit.getAttribute("aria-disabled") === "true" ||
        (hit as HTMLButtonElement).disabled
      ) {
        return;
      }
      const role = hit.getAttribute("role");
      tapHaptic(
        role === "tab" || role === "radio" || role === "checkbox" || role === "switch"
          ? "selection"
          : "light",
      );
    };
    document.addEventListener("pointerdown", onDown, { capture: true, passive: true });
    return () => document.removeEventListener("pointerdown", onDown, { capture: true });
  }, []);
}
