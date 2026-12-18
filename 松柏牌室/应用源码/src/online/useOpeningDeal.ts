import { useEffect, useState } from "react";
import { Animated, Easing, Platform } from "react-native";
import { serverNow } from "./client";
import { dealDuration, holeFlipMs, holeStaggerMs } from "./dealTiming";
import type { Room } from "./types";

type Intro = {
  number: number | null;
  phase: "dealing" | "revealing" | "ready";
  clock: Animated.Value | null;
};

export function useOpeningDeal(room: Room, canvasReady: boolean, motion: boolean) {
  const hand = room.hand;
  const number = hand ? room.number : null;
  const eligible = motion && room.status === "playing" && hand?.street === "preflop";
  const [intro, setIntro] = useState<Intro>({ number: null, phase: "ready", clock: null });
  let current = intro;
  if (number !== intro.number) {
    // Check freshness on receipt, before the loading screen fades. Later preflop
    // actions must not cut short a deal already in progress.
    const since = hand?.turnSince ?? (room.deadline == null ? null : room.deadline - room.seconds * 1000);
    const age = since == null ? Infinity : serverNow() - since;
    const deal = eligible && !room.recentActions?.length &&
      (intro.number !== null || (age >= -250 && age < 2000));
    current = deal
      ? { number, phase: "dealing", clock: new Animated.Value(0) }
      : { number, phase: "ready", clock: null };
    setIntro(current);
  } else if (!eligible && intro.phase !== "ready") {
    current = { number, phase: "ready", clock: null };
    setIntro(current);
  }

  const { phase, clock } = current;
  const count = hand?.seats.length ?? 0;
  const hasCards = !!hand?.seats[hand.pos]?.hole.length;
  const running = canvasReady && phase === "dealing";
  useEffect(() => {
    if (!running || !clock) return;
    const duration = dealDuration(count);
    const animation = Animated.timing(clock, {
      toValue: duration,
      duration,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start(({ finished }) => {
      if (finished) setIntro(last => last.clock === clock
        ? { number, phase: hasCards ? "revealing" : "ready", clock: null } : last);
    });
    return () => animation.stop();
  }, [running, clock, number, count, hasCards]);

  // The private card views unmount when the app goes into the background.
  // A missed completion callback must never leave the action dock locked.
  useEffect(() => {
    if (phase !== "revealing") return;
    const timer = setTimeout(() => {
      setIntro(last => last.number === number && last.phase === "revealing" ? { ...last, phase: "ready" } : last);
    }, holeFlipMs + holeStaggerMs + 250);
    return () => clearTimeout(timer);
  }, [phase, number]);
  function finishReveal() {
    setIntro(last => last.number === number && last.phase === "revealing" ? { ...last, phase: "ready" } : last);
  }
  return { phase, clock, running, finishReveal };
}
