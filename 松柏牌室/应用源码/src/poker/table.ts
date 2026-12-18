import { compareHands, evaluateHand } from "./hand.ts";
import type { Card, Suit } from "./hand.ts";

const BIG = 20;
export const SMALL_BLIND = 10;
export const BIG_BLIND = BIG;

export type Street = "preflop" | "flop" | "turn" | "river" | "done";
export type Action = { kind: "fold" | "call" } | { kind: "raise"; to: number };
type Seat = {
  name: string;
  stack: number;
  hole: Card[];
  folded: boolean;
  total: number;
  round: number;
  faced: number | null;
};
export type Pot = {
  kind: "pot" | "refund";
  amount: number;
  shares: { seat: number; amount: number }[];
};
export type Table = {
  bigBlind?: number;
  seats: Seat[];
  dealer: number;
  small: number;
  big: number;
  deck: Card[];
  board: Card[];
  street: Street;
  actor: number;
  bet: number;
  increment: number;
  awards: Pot[];
  revision: number;
  last: {
    seat: number;
    kind: "fold" | "check" | "call" | "raise";
    amount: number;
    allIn: boolean;
  } | null;
};

export function shuffledDeck(
  randomIndex = (n: number) => Math.floor(Math.random() * n),
): Card[] {
  const deck: Card[] = [];
  for (const suit of ["S", "H", "D", "C"] as Suit[]) {
    for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit });
  }
  // Offline practice only. Network play needs a server-owned secure shuffle.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function pay(p: Seat, amount: number) {
  p.stack -= amount;
  p.round += amount;
  p.total += amount;
}

export function startHand(
  entries: { name: string; stack: number }[],
  dealer = 0,
  deck = shuffledDeck(),
  bigBlind = BIG,
): Table {
  const n = entries.length;
  if (
    ![2, 10, BIG].includes(bigBlind) ||
    n < 2 ||
    n > 9 ||
    !Number.isInteger(dealer) ||
    dealer < 0 ||
    dealer >= n ||
    entries.some((p) => !Number.isSafeInteger(p.stack) || p.stack < 1) ||
    !Number.isSafeInteger(entries.reduce((sum, p) => sum + p.stack, 0))
  )
    throw Error("座位或筹码无效");
  deck = [...deck];
  const seats: Seat[] = entries.map((p) => ({
    ...p,
    hole: [],
    folded: false,
    total: 0,
    round: 0,
    faced: null,
  }));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) seats[(dealer + i) % n].hole.push(deck.pop()!);
  }
  const small = n === 2 ? dealer : (dealer + 1) % n;
  const big = (small + 1) % n;
  pay(seats[small], Math.min(bigBlind / 2, seats[small].stack));
  pay(seats[big], Math.min(bigBlind, seats[big].stack));
  const t: Table = {
    seats,
    dealer,
    small,
    big,
    deck,
    board: [],
    street: "preflop",
    actor: -1,
    ...(bigBlind === BIG ? {} : { bigBlind }),
    bet: bigBlind,
    increment: bigBlind,
    awards: [],
    revision: 0,
    last: null,
  };
  advance(t, big);
  return t;
}

export function nextHand(t: Table): Table | null {
  if (t.street !== "done") throw Error("本手尚未结束");
  const remaining = t.seats.filter((p) => p.stack > 0);
  if (remaining.length < 2) return null;
  // At a heads-up transition the last big blind must not post the big blind twice.
  const after = remaining.length === 2 ? t.big : t.dealer;
  const clockwise = [
    ...t.seats.slice(after + 1),
    ...t.seats.slice(0, after + 1),
  ];
  const first = remaining.indexOf(clockwise.find((p) => p.stack > 0)!);
  const button = remaining.length === 2 ? 1 - first : first;
  return startHand(
    remaining.map(({ name, stack }) => ({ name, stack })),
    button, undefined, t.bigBlind,
  );
}

function drawBoardCards(deck: Card[], count: number) {
  deck.pop(); // burn
  return Array.from({length:count}, () => deck.pop()!);
}

export function undealtBoard(t: Table) {
  if (t.street !== "done" || t.board.length === 5) return [];
  const deck = [...t.deck], cards: Card[] = [];
  while (t.board.length + cards.length < 5) {
    const count = t.board.length + cards.length === 0 ? 3 : 1;
    if (deck.length < count + 1) return [];
    cards.push(...drawBoardCards(deck, count));
  }
  return cards;
}

function dealStreet(t: Table) {
  const count = t.street === "preflop" ? 3 : 1;
  t.street =
    t.street === "preflop" ? "flop" : t.street === "flop" ? "turn" : "river";
  t.board.push(...drawBoardCards(t.deck, count));
  t.seats.forEach((p) => {
    p.round = 0;
    p.faced = null;
  });
  t.bet = 0;
  t.increment = t.bigBlind ?? BIG;
}

function settle(t: Table) {
  const live = t.seats.filter((p) => !p.folded);
  const levels = [
    ...new Set(t.seats.map((p) => p.total).filter((x) => x > 0)),
  ].sort((a, b) => a - b);
  const order = t.seats.map((_, i) => (t.dealer + 1 + i) % t.seats.length);
  const ranks = t.seats.map((p) =>
    !p.folded && live.length > 1 ? evaluateHand([...p.hole, ...t.board]) : null,
  );
  const layers: { seats: number[]; refund: boolean; amount: number }[] = [];
  let prev = 0;
  for (const level of levels) {
    const contributors = order.filter((i) => t.seats[i].total >= level);
    const amount = (level - prev) * contributors.length;
    prev = level;
    const refund = contributors.length === 1;
    const eligible = refund
      ? contributors
      : live.length === 1
        ? [t.seats.indexOf(live[0])]
        : contributors.filter((i) => !t.seats[i].folded);
    const previous = layers[layers.length - 1];
    if (!refund && previous && previous.seats.join() === eligible.join())
      previous.amount += amount;
    else layers.push({ seats: eligible, refund, amount });
  }
  for (const layer of layers) {
    const { refund, amount, seats: contributors } = layer;
    let winners = contributors;
    if (!refund && live.length === 1) winners = [t.seats.indexOf(live[0])];
    if (!refund && live.length > 1) {
      const eligible = contributors.filter((i) => !t.seats[i].folded);
      const best = eligible.reduce((a, b) =>
        compareHands(ranks[a]!, ranks[b]!) >= 0 ? a : b,
      );
      winners = eligible.filter(
        (i) => compareHands(ranks[i]!, ranks[best]!) === 0,
      );
    }
    const shares = winners.map((seat, index) => ({
      seat,
      amount:
        Math.floor(amount / winners.length) +
        Number(index < amount % winners.length),
    }));
    for (const share of shares) t.seats[share.seat].stack += share.amount;
    t.awards.push({ kind: refund ? "refund" : "pot", amount, shares });
  }
  t.actor = -1;
  t.street = "done";
}

function advance(t: Table, after: number) {
  const live = t.seats.filter((p) => !p.folded);
  if (live.length === 1) {
    settle(t);
    return;
  }
  const acting = live.filter((p) => p.stack > 0);
  if (acting.length <= 1) {
    const only = acting[0];
    if (only) {
      t.bet = Math.max(...live.filter((p) => p !== only).map((p) => p.round));
      if (only.round < t.bet) {
        t.actor = t.seats.indexOf(only);
        return;
      }
    }
    while (t.street !== "river") dealStreet(t);
    settle(t);
    return;
  }
  for (let step = 1; step <= t.seats.length; step++) {
    const seat = (after + step) % t.seats.length;
    const p = t.seats[seat];
    if (!p.folded && p.stack > 0 && (p.faced === null || p.round < t.bet)) {
      t.actor = seat;
      return;
    }
  }
  if (t.street === "river") {
    settle(t);
    return;
  }
  dealStreet(t);
  advance(t, t.dealer);
}

export function options(t: Table) {
  const p = t.seats[t.actor];
  if (!p || t.street === "done") throw Error("当前无人行动");
  const call = Math.min(p.stack, Math.max(0, t.bet - p.round));
  const max = p.stack + p.round;
  const min = t.bet + t.increment;
  const reopened = p.faced === null || t.bet - p.faced >= t.increment;
  const canRaise =
    reopened &&
    max > t.bet &&
    t.seats.some((other) => other !== p && !other.folded && other.stack > 0);
  return { call, min, max, canRaise };
}

export function act(state: Table, seat: number, action: Action): Table {
  if (state.street === "done" || seat !== state.actor)
    throw Error("请等待本人行动");
  const limits = options(state);
  const t = {
    ...state,
    seats: state.seats.map((p) => ({ ...p })),
    deck: [...state.deck],
    board: [...state.board],
    awards: [...state.awards],
    revision: state.revision + 1,
  };
  const p = t.seats[seat];
  if (action.kind === "fold") {
    p.folded = true;
    t.last = { seat, kind: "fold", amount: 0, allIn: false };
  } else if (action.kind === "raise") {
    const to = action.to;
    if (
      !limits.canRaise ||
      !Number.isSafeInteger(to) ||
      to <= t.bet ||
      to > limits.max ||
      (to < limits.min && to !== limits.max)
    )
      throw Error("加注金额超出本轮范围");
    const increase = to - t.bet;
    if (increase >= t.increment) t.increment = increase;
    pay(p, to - p.round);
    t.bet = to;
    t.last = { seat, kind: "raise", amount: to, allIn: p.stack === 0 };
  } else {
    pay(p, limits.call);
    t.last = {
      seat,
      kind: limits.call ? "call" : "check",
      amount: limits.call,
      allIn: p.stack === 0,
    };
  }
  p.faced = t.bet;
  advance(t, seat);
  return t;
}
