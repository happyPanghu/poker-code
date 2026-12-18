import type { Card } from './shared.ts'
import { result, stages, type Session } from './training.ts'
import { keyDecision } from './review.ts'

type Totals = {
  count: number
  net: number
  wins: number
  losses: number
  worst: number
  worstHand: number
  lost: number
  calls: number
  raises: number
  timeouts: number
}
export type Entry = {
  level?: number
  ranked?: boolean
  id: number
  number: number
  outcome: string
  bots?: number[]
  complete?: boolean
  board: Card[]
  hole: Card[]
  moves: Session['moves']
  tableId?: number
  endedAt?: number
  stack?: number
  delta?: number
  totals?: Totals
  opponents?: { hole: Card[]; delta: number; folded: boolean }[]
}
export type TableLog = { key: number; hands: Entry[] }
export const historyLimit = 100
export const isBigLoss = (net?: number, stack?: number) =>
  net !== undefined && !!stack && net <= -stack / 2
export const tableCode = (id: number) => id.toString(36).toUpperCase()
export function logEntry(s: Session): Entry {
  const t = s.table
  const complete = t.street === 'done'
  const basic = {
    id: s.id,
    number: s.number,
    board: t.board,
    hole: t.seats[0].hole,
    moves: s.moves,
    bots: s.settings.bots,
    complete,
    outcome: complete ? result(t) : stages[t.street],
  }
  if (!complete) return basic
  const stack = s.settings.stack
  return {
    ...basic,
    tableId: s.tableId ?? s.id,
    endedAt: s.endedAt ?? Date.now(),
    level: s.settings.level,
    ranked: s.settings.ranked,
    stack,
    delta: t.seats[0].stack - stack,
    opponents: t.seats
      .slice(1)
      .map((p) => ({ hole: p.hole, delta: p.stack - stack, folded: p.folded })),
  }
}

// Carry the full table totals forward when an old hand leaves the detail window.
export function recordHand(history: Entry[], s: Session): Entry[] {
  if (s.table.street !== 'done' || history[0]?.id === s.id) return history
  const hand = logEntry(s)
  const delta = hand.delta!
  const prev =
    history[0]?.tableId === hand.tableId ? history[0]?.totals : undefined
  const totals = prev
    ? { ...prev }
    : {
        count: 0,
        net: 0,
        wins: 0,
        losses: 0,
        worst: 0,
        worstHand: 0,
        lost: 0,
        calls: 0,
        raises: 0,
        timeouts: 0,
      }
  totals.count++
  totals.net += delta
  if (delta > 0) totals.wins++
  if (delta < 0) {
    totals.losses++
    totals.lost -= delta
    if (delta < totals.worst) {
      totals.worst = delta
      totals.worstHand = s.number
    }
    const move = s.moves[keyDecision(s.moves)]
    if (move?.decision?.timeout) totals.timeouts++
    else if (move?.kind === 'call') totals.calls++
    else if (move?.kind === 'raise') totals.raises++
  }
  return [{ ...hand, totals }, ...history].slice(0, historyLimit)
}

export function groupTables(history: Entry[]) {
  const tables: TableLog[] = []
  for (const hand of history) {
    const group = tables[tables.length - 1]
    const previous = group?.hands[group.hands.length - 1]
    // Old records had no table ID. Only infer a run from matching seats and consecutive numbers.
    const same =
      previous &&
      (hand.tableId !== undefined
        ? previous.tableId === hand.tableId
        : previous.tableId === undefined &&
          hand.number + 1 === previous.number &&
          hand.bots?.join(',') === previous.bots?.join(','))
    if (same) group.hands.push(hand)
    else tables.push({ key: hand.tableId ?? hand.id, hands: [hand] })
  }
  return tables
}

export function advice(totals: Totals) {
  const share = Math.round((-totals.worst / Math.max(1, totals.lost)) * 100)
  const summary =
    '第 ' +
    totals.worstHand +
    ' 手损失最大，亏了 ' +
    -totals.worst +
    '，占所有亏损手合计的 ' +
    share +
    '%。'
  if (totals.timeouts > 0)
    return (
      summary +
      '有 ' +
      totals.timeouts +
      ' 手亏损涉及超时。先检查是否需要加时，别让倒计时替你做决定。'
    )
  if (totals.calls > 0 && totals.calls >= totals.raises)
    return (
      summary +
      '亏损手中有 ' +
      totals.calls +
      ' 手的关键操作是跟注。先按可争夺的底池算跟注门槛，再考虑对方有哪些更弱的牌会这样下注。'
    )
  if (totals.raises > 0)
    return (
      summary +
      '亏损手中有 ' +
      totals.raises +
      ' 手的关键操作是加注。回看下注尺度，区分哪些牌能让更弱的牌跟注，哪些牌需要对手弃牌才能获利。'
    )
  return (
    summary + '回看进池时的位置和前面的加注，优先检查是否在不利位置投入太多。'
  )
}
