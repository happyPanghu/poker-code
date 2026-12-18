import assert from 'node:assert/strict'
import test from 'node:test'
import { deal, defaults, step } from '../src/training.ts'
import {
  recordHand,
  logEntry,
  isBigLoss,
  groupTables,
  tableCode,
  advice,
} from '../src/history.ts'
const settings = { ...defaults, bots: [0], stack: 1000 }
const call = { kind: 'call' },
  fold = { kind: 'fold' }
test('only completed hands include all seat pockets, real board and settled net values', () => {
  const s = deal(settings)
  assert.equal(logEntry(s).opponents, undefined)
  assert.deepEqual(recordHand([], s), [])
  const ended = step(s, fold)
  const history = recordHand([], ended)
  assert.equal(history[0].delta, -10)
  assert.equal(history[0].opponents[0].delta, 10)
  assert.deepEqual(history[0].opponents[0].hole, s.table.seats[1].hole)
  assert.deepEqual(history[0].board, [])
  assert.equal(history[0].totals.losses, 1)
  assert.equal(recordHand(history, ended), history)
  const won = step(step(deal(settings, 2, history, s.tableId), call), {
    kind: 'raise',
    to: 70,
  })
  const hand = step(won, fold)
  const result = recordHand(history, hand)
  assert.equal(result[0].opponents[0].folded, true)
  assert.equal(result[0].delta, 20)
  assert.equal(result[0].totals.net, 10)
  assert.equal(result[0].totals.wins, 1)
  assert.equal(groupTables(result).length, 1)
  assert.equal(tableCode(result[0].tableId), tableCode(result[1].tableId))
  const other = step(deal(settings, 1, result), fold)
  assert.equal(groupTables(recordHand(result, other)).length, 2)
})
test('split board returns zero net and no analysis', () => {
  let s = deal(settings)
  const c = (rank) => ({ rank, suit: 'C' })
  s.table.seats[0].hole = [
    { suit: 'D', rank: 14 },
    { suit: 'H', rank: 13 },
  ]
  s.table.seats[1].hole = [
    { suit: 'D', rank: 8 },
    { suit: 'H', rank: 4 },
  ]
  s.table.deck = [c(14), c(3), c(13), c(4), c(12), c(11), c(10), c(5)]
  s = step(step(s, { kind: 'raise', to: 1000 }), call)
  const h = recordHand([], s)[0]
  assert.equal(h.board.length, 5)
  assert.equal(h.delta, 0)
  assert.equal(h.totals.wins + h.totals.losses, 0)
  assert.ok(!isBigLoss(h.delta, h.stack))
})
test('50% threshold is relative to initial stack, inclusive and loss-only', () => {
  for (const stack of [400, 1000, 2000, 5000, 10000]) {
    assert(!isBigLoss(-stack / 2 + 1, stack))
    assert(isBigLoss(-stack / 2, stack))
    assert(isBigLoss(-stack, stack))
    assert(!isBigLoss(stack, stack))
    assert(!isBigLoss(undefined, stack))
  }
})
test('rolling hand limit preserves table totals across reloads and legacy runs do not merge across restarts', () => {
  let history = []
  for (let i = 1; i <= 104; i++) {
    let s = deal(settings, i, history, history[0]?.tableId)
    if (s.table.actor !== 0) s = step(s, call)
    s = step(s, fold)
    history = JSON.parse(JSON.stringify(recordHand(history, s)))
  }
  assert.equal(history.length, 100)
  const { totals } = history[0]
  assert.equal(totals.count, 104)
  assert.equal(totals.net, -1560)
  assert.equal(groupTables(history).length, 1)
  assert.match(advice(totals), /第 2 手/)
  const legacy = [
    { number: 2, bots: [0] },
    { number: 1, bots: [0] },
    { number: 3, bots: [0] },
    { number: 2, bots: [1] },
  ]
  assert.deepEqual(
    groupTables(legacy).map((g) => g.hands.length),
    [2, 1, 1],
  )
})
