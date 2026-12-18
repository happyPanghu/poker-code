import { useEffect, useState } from "react";
import type { Street } from "../poker/table";
import {
  buildRunoutSchedule,
  computeRunoutState,
  type RunoutReveal,
} from "../poker/runoutTiming";
import { serverNow } from "./client";

export type { RunoutReveal };

export function useBoardReveal(
  hand: number,
  length: number,
  street: Street | undefined,
  runoutReveal?: RunoutReveal | null,
) {
  const [tickNow, setTickNow] = useState(serverNow);
  const revealHand = runoutReveal?.hand;
  const revealFrom = runoutReveal?.from;
  const revealStartedAt = runoutReveal?.startedAt;

  useEffect(() => {
    if (
      revealHand == null ||
      revealFrom == null ||
      revealStartedAt == null ||
      revealHand !== hand ||
      street !== "done" ||
      length <= revealFrom
    ) {
      return;
    }
    const now = serverNow();
    const elapsed = Math.max(0, now - revealStartedAt);
    const { steps, totalRevealMs } = buildRunoutSchedule(revealFrom, length);
    if (elapsed >= totalRevealMs) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    const wakeAt = (ms: number) => {
      const wait = Math.max(0, ms - elapsed);
      timers.push(setTimeout(() => setTickNow(serverNow()), wait + 10));
    };
    for (const step of steps) {
      if (step.dealAt > elapsed) wakeAt(step.dealAt);
    }
    wakeAt(totalRevealMs);
    return () => timers.forEach(clearTimeout);
  }, [hand, length, street, revealHand, revealFrom, revealStartedAt]);

  const live = computeRunoutState(
    length,
    street,
    runoutReveal,
    hand,
    Math.max(tickNow, serverNow()),
  );
  const count = live ? live.count : length;
  const settling = live ? live.settling : false;
  const runoutFrom = live ? live.runoutFrom : length;
  const visibleStreet = settling
    ? count < 3
      ? "preflop"
      : count === 3
        ? "flop"
        : count === 4
          ? "turn"
          : "river"
    : street;
  return { count, settling, visibleStreet, runoutFrom };
}
