export const FOLD_SETTLE_MS = 2000;
export const SHOWDOWN_SETTLE_MS = 4000;
const AUTO_REVEAL_SETTLE_MS = 5000;

export type RunoutStep = {
  /** 0-based board card index (0..4) */
  index: number;
  /** Visible board count once this card starts flipping (1..5) */
  count: number;
  /** Delay from runout start when this card starts flipping (ms) */
  dealAt: number;
  /** Flip animation duration for this card (ms) */
  flipMs: number;
  /** Delay from runout start when this card finishes flipping (ms) */
  doneAt: number;
};

/** Flop cards (0, 1, 2) flip in 1s; Turn & River (3, 4) flip in 2s. */
export function runoutCardFlipMs(boardIndex: number): number {
  return boardIndex >= 3 ? 2000 : 1000;
}

/** Flop cards (0, 1, 2) pause 1s before dealing; Turn & River (3, 4) pause 2s before dealing. */
export function runoutCardGapMs(boardIndex: number): number {
  return boardIndex >= 3 ? 2000 : 1000;
}

export function buildRunoutSchedule(
  fromBoardCount: number,
  toBoardCount: number,
): { steps: RunoutStep[]; totalRevealMs: number } {
  const steps: RunoutStep[] = [];
  let cursor = 0;
  const start = Math.max(0, fromBoardCount);
  const end = Math.min(5, toBoardCount);
  for (let index = start; index < end; index++) {
    const gap = runoutCardGapMs(index);
    const flipMs = runoutCardFlipMs(index);
    const dealAt = cursor + gap;
    const doneAt = dealAt + flipMs;
    steps.push({ index, count: index + 1, dealAt, flipMs, doneAt });
    cursor = doneAt;
  }
  return { steps, totalRevealMs: cursor };
}

/**
 * Exact settlement delay before dealing the next hand:
 * - Fold win (no showdown): 2s
 * - Normal showdown (no new board cards run out): 4s
 * - Either automatic reveal option: 5s even for a fold
 * - All-in runout: add the per-card timeline before the display window
 */
export function settlementDelayMs({
  prevBoardCount,
  finalBoardCount,
  showdown,
  autoReveal = false,
}: {
  prevBoardCount: number;
  finalBoardCount: number;
  showdown: boolean;
  autoReveal?: boolean;
}): number {
  const displayMs = autoReveal ? AUTO_REVEAL_SETTLE_MS : showdown ? SHOWDOWN_SETTLE_MS : FOLD_SETTLE_MS;
  if (showdown && finalBoardCount > prevBoardCount) {
    const { totalRevealMs } = buildRunoutSchedule(prevBoardCount, finalBoardCount);
    return totalRevealMs + displayMs;
  }
  return displayMs;
}

export type RunoutReveal = {
  hand: number;
  from: number;
  startedAt: number;
};

/**
 * Pure server-timestamp-driven runout state so the very first render of an all-in
 * settlement immediately hides undealt runout cards and reveals them 1-by-1:
 * - Cards 1–3 (Flop): 1s gap + 1s flip
 * - Last 2 cards (Turn & River): 2s gap + 2s flip
 */
export function computeRunoutState(
  length: number,
  street: string | undefined,
  runoutReveal: RunoutReveal | null | undefined,
  hand: number,
  nowMs: number,
): { count: number; settling: boolean; runoutFrom: number } | null {
  if (
    !runoutReveal ||
    runoutReveal.hand !== hand ||
    street !== "done" ||
    length <= runoutReveal.from
  ) {
    return null;
  }
  const elapsed = Math.max(0, nowMs - runoutReveal.startedAt);
  const { steps, totalRevealMs } = buildRunoutSchedule(runoutReveal.from, length);
  if (elapsed >= totalRevealMs) {
    return { count: length, settling: false, runoutFrom: runoutReveal.from };
  }
  let count = runoutReveal.from;
  for (const step of steps) {
    if (elapsed >= step.dealAt) count = step.count;
  }
  return { count, settling: true, runoutFrom: runoutReveal.from };
}
