export const SLIDER_HALF_WIDTH = 68;
export const SLIDER_ALLIN_HALF_WIDTH = 84;
export const SLIDER_DEAD_ZONE = 14;
const TOP_RELEASE_SLOP = 6;

export type SliderPhase = "armed" | "active" | "cancelled";

export function evaluateSliderPoint(
  start: { pageX: number; pageY: number },
  point: { pageX: number; pageY: number },
  travel: number,
  hasSlidUp: boolean,
  previousProgress: number | null = null,
): { phase: SliderPhase; progress: number | null; slidUp: boolean } {
  const up = start.pageY - point.pageY;
  const dx = Math.abs(point.pageX - start.pageX);
  // Only retain a previously previewed all-in. Never snap a smaller raise up to max.
  const atOrAboveTop = up >= travel || (previousProgress === 1 && up >= travel - TOP_RELEASE_SLOP);
  const lateralLimit = atOrAboveTop ? SLIDER_ALLIN_HALF_WIDTH : SLIDER_HALF_WIDTH;

  if (!Number.isFinite(up) || !Number.isFinite(dx) || dx > lateralLimit) {
    return { phase: "cancelled", progress: null, slidUp: hasSlidUp };
  }
  if (atOrAboveTop) return { phase: "active", progress: 1, slidUp: true };
  if (up < SLIDER_DEAD_ZONE) {
    return {
      phase: hasSlidUp ? "cancelled" : "armed",
      progress: null,
      slidUp: hasSlidUp,
    };
  }
  const span = Math.max(1, travel - SLIDER_DEAD_ZONE);
  const progress = Math.max(0, Math.min(1, (up - SLIDER_DEAD_ZONE) / span));
  return { phase: "active", progress, slidUp: true };
}
