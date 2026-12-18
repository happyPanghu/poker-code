import type { Hand } from "./types";

export type AdvanceChoice = "check" | "fold";

export function isNextToAct(hand: Hand) {
  const pending = hand.preselect;
  if (!pending || (pending.faced !== null && pending.canCheck)) return false;
  for (let step = 1; step < hand.seats.length; step++) {
    const index = (hand.actor + step) % hand.seats.length;
    const seat = hand.seats[index];
    if (!seat.folded && seat.stack > 0) return index === hand.pos;
  }
  return false;
}

export function resolveAdvanceChoice(choice: AdvanceChoice, call: number) {
  if (choice === "fold") return "fold";
  return call === 0 ? "call" : null;
}
