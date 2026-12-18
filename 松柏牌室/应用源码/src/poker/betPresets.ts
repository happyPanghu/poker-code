import { BIG_BLIND, type Street } from "./table.ts";


const potRatios = [1 / 5, 1 / 3, 1 / 2, 3 / 4, 1];

function roundStep(value: number, step: number) {
  return Math.round(value / step) * step;
}

export function betPresets(
  street: Street,
  seats: readonly { round: number; total: number }[],
  legal?: { min: number; max: number } | null,
  bigBlind = BIG_BLIND,
) {
  const blindPresets = [1, 2, 3, 4, 5].map(n => n * bigBlind);
  const maxRound = seats.reduce((m, s) => Math.max(m, s.round), 0);
  const pot = seats.reduce((sum, seat) => sum + seat.total, 0);

  if (street === "done") return blindPresets;

  // 翻牌后无人下注：沿用按底池比例的 5 档快捷下注
  if (street !== "preflop" && maxRound === 0) {
    return potRatios.map(ratio => Math.round(pot * ratio));
  }

  // 翻牌前无人加注（最高仅大盲）：沿用 1x-5x 大盲快捷开池
  if (street === "preflop" && maxRound <= bigBlind && (!legal || legal.min <= bigBlind * 2)) {
    return blindPresets;
  }

  // 面对下注或加注（翻前 3-bet/4-bet 或翻后反加）：基于最小合法加注额动态生成 5 档递增筹码
  const currentBet = Math.max(bigBlind, maxRound);
  const minTarget = legal?.min ?? Math.max(currentBet * 2, currentBet + bigBlind);
  const maxTarget = legal?.max ?? Infinity;
  const inc = Math.max(bigBlind, minTarget - currentBet);
  const snap = inc >= bigBlind * 7.5 ? bigBlind * 2.5 : inc >= bigBlind * 3 ? bigBlind : bigBlind / 2;

  const rawTargets = [
    minTarget,
    minTarget + inc,
    minTarget + inc * 2,
    roundStep(Math.max(minTarget + inc * 3, currentBet * 4, currentBet + pot), snap),
    roundStep(Math.max(minTarget + inc * 4, currentBet * 5, currentBet + pot * 1.5), snap),
  ];

  const unique: number[] = [];
  for (const raw of rawTargets) {
    const val = unique.length === 0 ? raw : Math.max(raw, unique.at(-1)! + snap);
    if (val < maxTarget && !unique.includes(val)) unique.push(val);
  }

  // 筹码较浅导致高于上限的档位被过滤时，在 minTarget 与 maxTarget 之间均匀补齐可选档位
  if (Number.isFinite(maxTarget) && maxTarget > minTarget && unique.length < 3) {
    const span = maxTarget - minTarget;
    if (span >= snap * 2) {
      const filled = new Set<number>([minTarget]);
      const slots = Math.min(5, Math.floor(span / snap));
      for (let i = 1; i < slots; i++) {
        const v = roundStep(minTarget + (span * i) / slots, snap);
        if (v > minTarget && v < maxTarget) filled.add(v);
      }
      return [...filled].sort((a, b) => a - b).slice(0, 5);
    }
  }

  return unique;
}

export function sliderTarget(min:number, max:number, pot:number, progress:number, bigBlind = BIG_BLIND) {
  const step = bigBlind / 2;
  if (progress >= 1) return max;
  const raw = min + Math.floor((max - min) * progress ** 3);
  return raw <= pot ? raw : Math.max(min, pot, Math.floor(raw / step) * step);
}
