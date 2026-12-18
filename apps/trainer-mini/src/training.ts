import {
  act,
  compareHands,
  evaluateHand,
  options,
  shuffledDeck,
  startHand,
  type Action,
  type Table,
  type Card,
} from './shared.ts'

import { levels } from './league.ts'
import { adapt, observe, type Read, type RecordOfPlay } from './opponents.ts'
import { roster, maxBots } from './roster.ts'
import { preflop, postflop } from './policy.ts'
export { roster }
export type Settings = {
  level?: number
  ranked?: boolean
  public?: boolean
  bots: number[]
  stack: number
  reveal: boolean
  runout: boolean
}
export const defaults: Settings = {
  bots: [0, 1, 2],
  stack: 1000,
  reveal: true,
  runout: true,
}
export type Move = {
  player: string
  street: Table['street']
  kind?: NonNullable<Table['last']>['kind']
  text: string
  price?: number
  decision?: {
    call: number
    pot: number
    opponents: number
    invested: number
    stack: number
    timeout?: boolean
  }
}
export type Session = {
  tableId?: number
  remaining?: Card[]
  endedAt?: number
  id: number
  number: number
  settings: Settings
  table: Table
  moves: Move[]
  fromBoard: number
  reads?: Record<number, Read>
}
export function deal(
  settings: Settings,
  number = 1,
  history: RecordOfPlay[] = [],
  tableId?: number,
  deck?: Card[],
): Session {
  if (
    !settings.bots.length ||
    settings.bots.length > maxBots ||
    new Set(settings.bots).size !== settings.bots.length ||
    settings.bots.some((id) => !Number.isInteger(id) || !roster[id])
  )
    throw Error('请选择不同的 AI 对手')
  const players = ['我', ...settings.bots.map((id) => roster[id].name)]
  const id = Math.max(Date.now(), (history[0]?.id ?? 0) + 1)
  return {
    id,
    tableId: tableId ?? id,
    number,
    settings,
    table: startHand(
      players.map((name) => ({ name, stack: settings.stack })),
      (number - 1) % players.length,
      deck,
      settings.level == null ? undefined : levels[settings.level].big,
    ),
    reads: Object.fromEntries(
      settings.bots.map((id) => [id, observe(history, id)]),
    ),
    moves: [],
    fromBoard: 0,
  }
}
export const stages = {
  preflop: '翻牌前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  done: '结束',
}
export const pool = (t: Table) => t.seats.reduce((sum, p) => sum + p.total, 0)
export const keyOf = (c: Card) => c.rank + c.suit
export function price(t: Table) {
  const call = options(t).call
  const cap = t.seats[t.actor].total + call
  const contestable = t.seats.reduce(
    (sum, p) => sum + Math.min(p.total, cap),
    0,
  )
  return call / (contestable + call)
}
export function step(
  session: Session,
  action: Action,
  timeout = false,
): Session {
  const t = session.table
  const table = act(t, t.actor, action)
  const last = table.last!
  const name = { fold: '弃牌', check: '过牌', call: '跟注', raise: '加注到' }[
    last.kind
  ]
  const move: Move = {
    player: t.seats[t.actor].name,
    street: t.street,
    kind: last.kind,
    text:
      (last.allIn ? '全下 · ' : '') +
      name +
      (last.amount ? ' ' + last.amount : ''),
  }
  if (t.actor === 0) {
    const call = options(t).call
    if (call) move.price = Math.round(price(t) * 1000) / 10
    move.decision = {
      call,
      pot: pool(t),
      opponents: t.seats.filter((p) => !p.folded).length - 1,
      invested:
        action.kind === 'raise'
          ? action.to - t.seats[0].round
          : action.kind === 'call'
          ? call
          : 0,
      stack: t.seats[0].stack,
      ...(timeout ? { timeout: true } : {}),
    }
  }
  return {
    ...session,
    table,
    moves: [...session.moves, move],
    fromBoard: t.board.length,
  }
}

// Only the acting seat's cards, public board and chip counts enter the simulations.
export function estimate(
  hole: Card[],
  board: Card[],
  opponents: number,
  random = Math.random,
  samples = 96,
) {
  const known = new Set([...hole, ...board].map(keyOf))
  const available = shuffledDeck((n) => n - 1).filter(
    (c) => !known.has(keyOf(c)),
  )
  let wins = 0
  for (let i = 0; i < samples; i++) {
    const deck = available.slice()
    const draw = () => deck.splice(Math.floor(random() * deck.length), 1)[0]
    const run = board.slice()
    while (run.length < 5) run.push(draw())
    const mine = evaluateHand([...hole, ...run])
    let split = 1
    for (let j = 0; j < opponents; j++) {
      const cmp = compareHands(mine, evaluateHand([draw(), draw(), ...run]))
      if (cmp < 0) {
        split = 0
        break
      }
      if (!cmp) split++
    }
    if (split) wins += 1 / split
  }
  return wins / samples
}
export function botMove(session: Session, random = Math.random): Action {
  const t = session.table,
    me = t.seats[t.actor],
    bot = roster[session.settings.bots[t.actor - 1]]
  if (!bot || t.actor <= 0) throw Error('当前不是 AI 回合')
  const weights = adapt(session, bot.weights)
  if (t.street === 'preflop') return preflop(session, weights, random)
  const opponents = t.seats.filter((s) => !s.folded).length - 1
  const equity = estimate(me.hole, t.board, opponents, random)
  return postflop(session, weights, equity, price(t), pool(t), random)
}
export function result(t: Table) {
  const names = new Set(
    t.awards
      .filter((a) => a.kind === 'pot')
      .flatMap((a) => a.shares.map((s) => t.seats[s.seat].name)),
  )
  return [...names].join('、') + (names.size > 1 ? ' 分池' : ' 获胜')
}
