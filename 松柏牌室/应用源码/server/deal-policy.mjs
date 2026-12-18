import { shuffledDeck } from "../src/poker/table.ts";
import { randomInt } from "node:crypto";

export function isMonsterPair(a, b) {
  return a.rank === b.rank && a.rank >= 13; // AA or KK
}

export function countMonsterPairs(deck, count) {
  let monsters = 0;
  for (let i = 0; i < count; i++) {
    if (isMonsterPair(deck[51 - i], deck[51 - count - i])) monsters++;
  }
  return monsters;
}

/**
 * 德扑起手牌可玩度评分（削底 · 提腰 · 控顶）：
 * - 降低纯垃圾牌（72o / 83o / 94o 等）出现率；
 * - 重点抬升有翻后博弈深度的腰部牌（同花连张、同花 A、两张高牌、中小对子）；
 * - 对 AA / KK / QQ / AK 等超强牌封顶控频，避免大对子失真扎堆。
 */
export function startingHandScore(a, b) {
  const high = Math.max(a.rank, b.rank);
  const low = Math.min(a.rank, b.rank);
  const suited = a.suit === b.suit;
  const gap = high - low;

  if (gap === 0) {
    if (high >= 13) return 0.72; // AA, KK 严格控顶，保持接近自然概率
    if (high === 12) return 0.78; // QQ 温和控顶
    if (high >= 9) return 0.86; // 99, TT, JJ 优质动作对
    if (high >= 5) return 0.82; // 55-88 暗三条博弈对
    return 0.74; // 22-44
  }

  let score = ((high - 2) * 0.56 + (low - 2) * 0.44) / 12;
  if (suited) score += 0.22;
  if (gap === 1) score += suited && low >= 5 ? 0.22 : 0.15;
  else if (gap === 2) score += suited && low >= 5 ? 0.14 : 0.08;
  else if (gap === 3) score += suited ? 0.06 : 0.02;

  if (high >= 10 && low >= 10) score += 0.12;
  if (high === 14 && suited && score < 0.76) score = 0.76;

  // 压低无连接不同花低牌（72o, 83o, 94o, T3o...）
  if (!suited && gap >= 4 && high <= 11 && low <= 6) score -= 0.16;

  const cap = high === 14 && low === 13 ? 0.82 : 0.9;
  return Math.max(0.04, Math.min(cap, score));
}

export function tableStartingScore(deck, count) {
  let score = 0;
  for (let i = 0; i < count; i++) {
    score += startingHandScore(deck[51 - i], deck[51 - count - i]);
  }
  return score / count;
}

export function roomDeck(
  count,
  mode = "standard",
  strength = "medium",
  randomIndex = randomInt,
  options = {},
) {
  if (mode !== "favored" || count < 2 || count > 4) return shuffledDeck(randomIndex);

  // 按逐座独立可玩度求和加权（exp(beta * sum)），保证 2/3/4 人桌单座分布完全一致
  const beta = { light: 1.25, medium: 2.35, strong: 3.7 }[strength] ?? 2.35;
  const recentMonsters = Math.max(0, Number(options?.recentMonsters ?? 0));
  const candidates = Array.from({ length: 24 }, () => shuffledDeck(randomIndex));

  const weights = candidates.map((deck) => {
    let sum = 0;
    let monsters = 0;
    for (let i = 0; i < count; i++) {
      const a = deck[51 - i];
      const b = deck[51 - count - i];
      sum += startingHandScore(a, b);
      if (isMonsterPair(a, b)) monsters++;
    }
    let w = Math.exp(beta * sum);
    // 全桌级轻量防连出冷却：近 5 手若已发过 AA/KK，则柔和降低再次出 AA/KK 的权重
    if (recentMonsters > 0 && monsters > 0) {
      w *= Math.pow(0.32, monsters * Math.min(recentMonsters, 2));
    }
    // 降低同一手同时多人撞出 AA/KK 的极端扎堆
    if (monsters >= 2) w *= 0.25;
    return w;
  });

  let pick =
    (randomIndex(1000000000) / 1000000000) *
    weights.reduce((total, n) => total + n, 0);
  for (let i = 0; i < candidates.length; i++) {
    pick -= weights[i];
    if (pick < 0) return candidates[i];
  }
  return candidates.at(-1);
}
