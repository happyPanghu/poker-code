export type Suit = "S" | "H" | "D" | "C";
export type Card = { rank: number; suit: Suit };
export type HandRank = { category: number; tiebreak: number[] };
export const CATEGORY_NAMES = [
  "高牌",
  "一对",
  "两对",
  "三条",
  "顺子",
  "同花",
  "葫芦",
  "四条",
  "同花顺",
] as const;

export function currentHandLabel(hole: Card[], board: Card[], format: "detail" | "category" = "detail"): string {
  if (hole.length !== 2) return "";
  const rankText = (rank: number) => ({ 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>)[rank] ?? String(rank);
  const { category, tiebreak } = board.length >= 3
    ? evaluateHand([...hole, ...board])
    : { category: Number(hole[0].rank === hole[1].rank), tiebreak: [Math.max(hole[0].rank, hole[1].rank)] };
  if (category === 8 && tiebreak[0] === 14) return "皇家同花顺";
  if (format === "category") return CATEGORY_NAMES[category];
  const high = rankText(tiebreak[0]);
  if (category === 0) return high + " 高牌";
  if (category === 2) return `两对 ${high}、${rankText(tiebreak[1])}`;
  if (category === 6) return `葫芦 ${high} 带 ${rankText(tiebreak[1])}`;
  if (category === 4 || category === 8) {
    const low = tiebreak[0] === 5 ? "A" : rankText(tiebreak[0] - 4);
    return `${CATEGORY_NAMES[category]}（${low}–${high}）`;
  }
  if (category === 5) return `同花 · ${high} 高`;
  return `${CATEGORY_NAMES[category]} ${high}`;
}

/** Compare two ranks: positive means a wins. */
export function compareHands(a: HandRank, b: HandRank): number {
  if (a.category !== b.category) return a.category - b.category;
  for (let i = 0; i < Math.max(a.tiebreak.length, b.tiebreak.length); i++) {
    const diff = (a.tiebreak[i] ?? 0) - (b.tiebreak[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function rankFive(cards: Card[]): HandRank {
  const counts = new Map<number, number>();
  for (const card of cards)
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  const ranks = [...counts.keys()].sort((a, b) => b - a);
  const groups = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || b[0] - a[0],
  );
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const straightHigh =
    ranks.length === 5
      ? ranks[0] - ranks[4] === 4
        ? ranks[0]
        : ranks.join(",") === "14,5,4,3,2"
          ? 5
          : 0
      : 0;
  if (flush && straightHigh) return { category: 8, tiebreak: [straightHigh] };
  if (groups[0][1] === 4)
    return { category: 7, tiebreak: [groups[0][0], groups[1][0]] };
  if (groups[0][1] === 3 && groups[1][1] === 2)
    return { category: 6, tiebreak: [groups[0][0], groups[1][0]] };
  if (flush) return { category: 5, tiebreak: ranks };
  if (straightHigh) return { category: 4, tiebreak: [straightHigh] };
  if (groups[0][1] === 3)
    return {
      category: 3,
      tiebreak: [
        groups[0][0],
        ...groups
          .slice(1)
          .map(([rank]) => rank)
          .sort((a, b) => b - a),
      ],
    };
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    return {
      category: 2,
      tiebreak: [
        Math.max(groups[0][0], groups[1][0]),
        Math.min(groups[0][0], groups[1][0]),
        groups[2][0],
      ],
    };
  }
  if (groups[0][1] === 2)
    return {
      category: 1,
      tiebreak: [
        groups[0][0],
        ...groups
          .slice(1)
          .map(([rank]) => rank)
          .sort((a, b) => b - a),
      ],
    };
  return { category: 0, tiebreak: ranks };
}

/** Evaluate the best 5-card hand from 5–7 unique standard cards. */
export function evaluateHand(cards: Card[]): HandRank {
  if (cards.length < 5 || cards.length > 7)
    throw new Error("Expected 5 to 7 cards");
  const seen = new Set<string>();
  for (const card of cards) {
    if (
      !Number.isInteger(card.rank) ||
      card.rank < 2 ||
      card.rank > 14 ||
      !["S", "H", "D", "C"].includes(card.suit)
    )
      throw new Error("Invalid card");
    const key = card.rank + card.suit;
    if (seen.has(key)) throw new Error("Duplicate card");
    seen.add(key);
  }
  let best: HandRank | undefined;
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) {
            const candidate = rankFive([
              cards[a],
              cards[b],
              cards[c],
              cards[d],
              cards[e],
            ]);
            if (!best || compareHands(candidate, best) > 0) best = candidate;
          }
  if (!best) throw new Error("No hand");
  return best;
}

/** Return the exact card keys (`${rank}${suit}`) forming the best 5-card hand from 2 hole + 3–5 board cards. */
export function bestFiveKeys(hole: Card[], board: Card[]): Set<string> {
  const cards = [...hole, ...board];
  if (cards.length < 5 || cards.length > 7) return new Set();
  let bestRank: HandRank | undefined;
  let bestCombo: Card[] = [];
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) {
            const combo = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const candidate = rankFive(combo);
            if (!bestRank || compareHands(candidate, bestRank) > 0) {
              bestRank = candidate;
              bestCombo = combo;
            }
          }
  return new Set(bestCombo.map((c) => `${c.rank}${c.suit}`));
}
