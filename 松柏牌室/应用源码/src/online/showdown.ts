import { bestFiveKeys } from "../poker/hand.ts";
import type { Hand } from "./types";

/** Only a losing showdown participant sees a hint. Never combine different pots. */
export function showdownBoardHint(hand: Hand): Set<number> {
  const { pos, seats, board, awards } = hand;
  const none = new Set<number>();
  if (hand.street !== "done" || !seats[pos] || seats[pos].folded || board.length !== 5) return none;
  const pots = awards.filter(a => a.kind === "pot");
  if (pots.some(pot => pot.shares.some(s => s.seat === pos))) return none;
  const winner = pots[0]?.shares[0];
  if (!winner) return none;
  const hole = seats[winner.seat]?.hole;
  if (hole?.length !== 2) return none;

  // When four or five board cards play, prefer made groups over kickers.
  const best = bestFiveKeys(hole, board);
  const inBest = (card: Hand["board"][number]) => best.has(`${card.rank}${card.suit}`);
  const ranks = [...hole, ...board].filter(inBest).map(card => card.rank);
  const wheel = [14, 2, 3, 4, 5].every(rank => ranks.includes(rank));
  const priority = (rank: number) =>
    ranks.filter(r => r === rank).length * 15 + (wheel && rank === 14 ? 1 : rank);
  const indices = board.map((_, i) => i).filter(i => inBest(board[i]));
  indices.sort((a, b) => priority(board[b].rank) - priority(board[a].rank));
  return new Set(indices.slice(0, 3));
}
