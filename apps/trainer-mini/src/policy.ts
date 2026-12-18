import {
  BIG_BLIND,
  evaluateHand,
  options,
  shuffledDeck,
  type Card,
  type Action,
} from './shared.ts'
import type { Session } from './training.ts'
import type { Weights } from './roster.ts'

// Order all 1,326 combinations once. This is a starting range heuristic, not equity.
function strength(a: Card, b: Card) {
  const high = Math.max(a.rank, b.rank),
    low = Math.min(a.rank, b.rank)
  if (high === low) return 30 + high
  return (
    2 * high + low + (a.suit === b.suit ? 3 : 0) - Math.min(high - low - 1, 4)
  )
}
function rangeBands() {
  const deck = shuffledDeck((n) => n - 1)
  const counts = new Map<number, number>()
  for (let i = 1; i < deck.length; i++)
    for (let j = 0; j < i; j++) {
      const key = strength(deck[i], deck[j])
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  let better = 0
  return new Map(
    [...counts]
      .sort(([a], [b]) => b - a)
      .map(([score, count]) => {
        const band = { better, count }
        better += count
        return [score, band] as const
      }),
  )
}
const bands = rangeBands()

export function preflop(
  { table: t, moves }: Session,
  w: Weights,
  random: () => number,
): Action {
  const me = t.seats[t.actor],
    legal = options(t)
  const [a, b] = me.hole
  const { better, count } = bands.get(strength(a, b))!
  const rank = (better + count * random()) / 1326
  const headsUp = t.seats.length === 2,
    blind = t.actor === t.small || t.actor === t.big
  const late =
    t.actor === t.dealer || (t.actor + 1) % t.seats.length === t.dealer
  const blindSize = t.bigBlind ?? BIG_BLIND
  const opened = t.bet > blindSize
  const depth =
    Math.min(
      me.stack + me.round,
      Math.max(
        ...t.seats.map((p) => (p === me || p.folded ? 0 : p.stack + p.round)),
      ),
    ) / blindSize
  const short = depth <= 20 ? (w.effective_stack - 50) / 500 : 0
  const position = ((late ? 1 : blind ? 0 : -1) * w.position) / 1000
  const shift =
    (headsUp ? 0.27 : t.seats.length <= 4 ? 0.06 : 0) + position + short
  const play =
    0.17 + w.vpip * 0.0038 + shift + (blind ? (w.defend - 35) * 0.002 : 0)
  const raise =
    0.045 +
    w.pfr * 0.004 +
    shift * 0.65 +
    (late && !opened ? (w.steal - 50) * 0.002 : 0)
  const multiple = t.bet / blindSize
  const tax =
    multiple > 15
      ? 0.12
      : multiple > 6
      ? 0.34
      : multiple > 3
      ? 0.58
      : opened
      ? 0.82
      : 1
  const keep = Math.max(0.028, play * tax)
  const bets = moves.filter((m) => m.street === 'preflop' && m.kind === 'raise')
  const raises = bets.length
  // Re-open a premium range after our own open or small-blind trap.
  // Use only recorded public raises, and stop at the fourth bet.
  const lastRaise = bets[raises - 1]
  const reopen =
    me.faced !== null &&
    raises > 0 &&
    raises <= 2 &&
    lastRaise?.player !== me.name &&
    (me.faced === blindSize ||
      moves.some((m) => m.player === me.name && m.kind === 'raise'))
  const attack = opened
    ? raises >= 2
      ? 0.00065 * w.four_bet
      : 0.002 * w.three_bet
    : raise
  const trap =
    t.actor === t.small &&
    !opened &&
    ((headsUp && w.check_raise >= 80 && w.pfr < 40) || w.defend > 90) &&
    random() < 0.7
  if (
    legal.canRaise &&
    (me.faced === null || reopen) &&
    raises < 3 &&
    !trap &&
    rank < Math.min(attack, keep)
  ) {
    const shove = depth <= 20 && w.effective_stack >= 85 && rank < 0.09
    const to = shove
      ? Math.round(depth * blindSize)
      : Math.round(t.bet * (opened ? 3 : 2.5))
    return { kind: 'raise', to: Math.min(legal.max, Math.max(legal.min, to)) }
  }
  return { kind: legal.call && rank > keep ? 'fold' : 'call' }
}

function drawing(hole: Card[], board: Card[]) {
  const cards = [...hole, ...board]
  if (hole.some((c) => cards.filter((d) => d.suit === c.suit).length === 4))
    return true
  const ranks = new Set(cards.map((c) => c.rank))
  if (ranks.has(14)) ranks.add(1)
  for (let low = 1; low <= 10; low++) {
    let hits = 0
    for (let i = low; i < low + 5; i++) if (ranks.has(i)) hits++
    if (hits === 4 && hole.some((c) => c.rank >= low && c.rank < low + 5))
      return true
  }
  return false
}

// Read only public actions and the acting seat's cards. Old moves without kind
// simply provide no signal about who had the initiative on the previous street.
export function postflop(
  { table: t, moves }: Session,
  w: Weights,
  equity: number,
  price: number,
  pot: number,
  random: () => number,
): Action {
  const me = t.seats[t.actor],
    legal = options(t)
  const rivals = t.seats.filter((p) => p !== me && !p.folded)
  const single = rivals.length === 1,
    river = t.street === 'river'
  // A royal flush on the board always splits. Never bluff or fold it.
  if (river && t.board.length === 5) {
    const publicRank = evaluateHand(t.board)
    if (publicRank.category === 8 && publicRank.tiebreak[0] === 14)
      return { kind: 'call' }
  }
  const previous =
    t.street === 'flop' ? 'preflop' : t.street === 'turn' ? 'flop' : 'turn'
  const aggressor = moves
    .filter((m) => m.street === previous && m.kind === 'raise')
    .pop()?.player
  const checked = moves.some(
    (m) =>
      m.street === t.street && m.player === aggressor && m.kind === 'check',
  )
  const continuation =
    t.street === 'flop'
      ? w.flop_cbet
      : t.street === 'turn'
      ? w.double_barrel
      : w.triple_barrel
  const initiative =
    me.faced === 0
      ? w.check_raise
      : aggressor === me.name
      ? continuation
      : w.lead
  const takeover =
    checked && aggressor !== me.name && !legal.call
      ? (w.exploit - 50) / (t.street === 'turn' ? 95 : 190)
      : 0
  const covers =
    single && me.stack >= 2 * rivals[0].stack && rivals[0].stack > 0
  const leverage = covers ? (w.effective_stack - 50) / 200 : 0
  const control = (w.pot_control - 50) / 180
  const thin = single && !legal.call && !river && w.overbet < 20
  const margin =
    0.13 +
    (w.multiway - 50) * 0.001 * (rivals.length - 1) -
    (thin ? 0.12 : 0) -
    takeover * 0.25
  const value = equity > 1 / (rivals.length + 1) + margin
  const blocker = me.hole.some(
    (c) =>
      c.rank === 14 && t.board.filter((d) => d.suit === c.suit).length >= 3,
  )
  const draw = !river && drawing(me.hole, t.board)
  const bluff = river ? w.river_bluff : draw ? w.semi_bluff : w.pure_bluff
  const small = legal.call <= pot * 0.32
  const checkRaise = me.faced === 0 && !!legal.call
  const probe = river && single && small && legal.call > 0 && blocker
  const pressure =
    ((bluff * 0.002 +
      (blocker ? w.blocker * (probe ? 0.003 : 0.001) : 0) +
      takeover * 0.3) *
      (checkRaise ? 0.35 + w.check_raise * 0.013 : 1)) /
    rivals.length
  const credible = river
    ? equity < 0.35 && (!legal.call || probe)
    : draw || equity < 0.32 || takeover > 0
  const slowTurn =
    t.street === 'turn' && aggressor !== me.name
      ? Math.min(0, (w.double_barrel - 50) / 140)
      : 0
  const aggression =
    slowTurn +
    0.55 +
    (initiative - 50) / 100 +
    (w.value - 50) / 150 +
    takeover +
    leverage -
    (river ? 0 : control)
  const canAttack = legal.canRaise && (me.faced === null || me.faced === 0)
  if (
    canAttack &&
    random() <
      (value
        ? Math.min(0.97, Math.max(0.06, aggression))
        : small && credible
        ? pressure
        : 0)
  ) {
    const over = single && river && w.overbet >= 85 && (equity > 0.8 || blocker)
    const size = over ? 1.3 : Math.max(0.3, 0.32 + w.overbet * 0.006 - control)
    const unit = Math.max(1, Math.floor((t.bigBlind ?? BIG_BLIND) / 4))
    const to =
      me.round +
      legal.call +
      Math.round(((pot + legal.call) * size) / unit) * unit
    return { kind: 'raise', to: Math.min(legal.max, Math.max(legal.min, to)) }
  }
  // Adjust to large turn bets according to the role’s risk tolerance.
  const heat =
    legal.call > pot * 0.35 && t.street === 'turn' ? (w.risk - 50) * 0.0014 : 0
  const caution =
    heat + 0.06 + (w.fold - w.call) * 0.0014 + (w.risk - 50) * price * 0.006
  const defend = river
    ? ((single ? w.catch - 50 : 0) + (w.wtsd - 50) * 0.5) * 0.0018
    : 0
  return {
    kind:
      legal.call && equity < Math.max(0.03, price + caution - defend)
        ? 'fold'
        : 'call',
  }
}
