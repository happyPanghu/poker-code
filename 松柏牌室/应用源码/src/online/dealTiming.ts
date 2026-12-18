// Hand.seats follows the same occupied-seat order as startHand in poker/table.
export const flightMs = 320;
export const holeFlipMs = 420;
export const holeStaggerMs = 115;

export function holeLaunch(players: number, dealer: number, seat: number, round: number) {
  const offset = (seat - dealer - 1 + players) % players;
  // Leave enough space to follow a heads-up deal, but cap the wait at a full table.
  const spacing = Math.min(135, Math.round(1080 / (2 * players - 1)));
  return (round * players + offset) * spacing;
}

export function dealDuration(players: number) {
  return holeLaunch(players, 0, 0, 1) + flightMs + 70;
}

export function boardTiming(index: number) {
  const flop = index < 3;
  return {
    launch: 60 + (flop ? index * 105 : 0),
    flip: 60 + flightMs + (flop ? 245 + index * 95 : 35),
  };
}
