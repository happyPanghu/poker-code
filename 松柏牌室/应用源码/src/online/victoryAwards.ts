import type { Pot } from "../poker/table";

export function victoryAwards(awards: readonly Pot[]) {
  const winnings = new Map<number, number>();
  for (const { kind, shares } of awards) {
    if (kind !== "pot") continue;
    for (const { seat, amount } of shares) {
      if (amount > 0) winnings.set(seat, (winnings.get(seat) ?? 0) + amount);
    }
  }
  return winnings;
}
