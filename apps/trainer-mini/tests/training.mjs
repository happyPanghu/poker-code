import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deal,
  step,
  defaults,
  botMove,
  price,
  estimate,
  roster,
} from '../src/training.ts'
import {
  act,
  options,
  sliderTarget,
  evaluateSliderPoint,
  undealtBoard,
  holeLaunch,
  dealDuration,
} from '../src/shared.ts'
function seeded(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
test('one human with one to six independent opponents, chip conservation, recoverable from JSON', () => {
  for (let count = 1; count <= 6; count++) {
    let s = deal(
      { ...defaults, bots: roster.slice(0, count).map((_, i) => i) },
      count,
    )
    const random = seeded(count)
    while (s.table.actor !== -1) {
      const action = s.table.actor ? botMove(s, random) : { kind: 'call' }
      s = step(JSON.parse(JSON.stringify(s)), action)
      assert.ok(s.moves.length < 100)
    }
    assert.equal(s.table.seats.length, count + 1)
    assert.equal(
      s.table.seats.reduce((a, p) => a + p.stack, 0),
      defaults.stack * (count + 1),
    )
    assert.throws(() => act(s.table, 0, { kind: 'call' }))
  }
  assert.throws(() => deal({ ...defaults, bots: [] }))
  assert.throws(() => deal({ ...defaults, bots: [0, 0] }))
})
test('unseen cards do not affect AI choices', () => {
  const a = deal(defaults, 1)
  const b = JSON.parse(JSON.stringify(a))
  assert.notEqual(a.table.actor, 0)
  for (let i = 0; i < b.table.seats.length; i++)
    if (i !== b.table.actor) b.table.seats[i].hole = []
  b.table.deck = []
  assert.deepEqual(botMove(a, seeded(312)), botMove(b, seeded(312)))
})
test('two rounds launch in order before private cards flip', () => {
  for (let count = 2; count <= 7; count++) {
    const time = []
    for (let i = 0; i < count; i++)
      time.push(holeLaunch(count, 1, i, 0), holeLaunch(count, 1, i, 1))
    assert.equal(new Set(time).size, 2 * count)
    assert.ok(Math.max(...time) < dealDuration(count))
  }
})
test('heads up all-in and non-showdown remainder', () => {
  const first = deal({ ...defaults, bots: [0] })
  assert.equal(price(first.table), 0.25)
  const shoved = step(first, { kind: 'raise', to: options(first.table).max })
  const all = step(shoved, { kind: 'call' })
  assert.equal(all.table.board.length, 5)
  assert.equal(all.table.street, 'done')
  const fold = step(first, { kind: 'fold' })
  assert.equal(undealtBoard(fold.table).length, 5)
  assert.equal(fold.table.board.length, 0)
})
test('top, overshoot, retraction, cancellation and legal sizing', () => {
  const start = { pageX: 160, pageY: 430 }
  const p = (x, y, prev) =>
    evaluateSliderPoint(start, { pageX: x, pageY: y }, 200, true, prev)
  for (const y of [200, 230, 235]) assert.equal(p(160, y, 1).progress, 1)
  assert.equal(sliderTarget(40, 1000, 60, 1), 1000)
  assert.ok(p(160, 320, 1).progress < 1)
  assert.equal(p(10, 230, 1).phase, 'cancelled')
  assert.equal(p(160, 426, 1).phase, 'cancelled')
})
test('shared board ties split equity', () => {
  const royal = [10, 11, 12, 13, 14].map((rank) => ({ rank, suit: 'C' }))
  assert.equal(
    estimate(
      [
        { rank: 2, suit: 'D' },
        { rank: 3, suit: 'H' },
      ],
      royal,
      1,
      seeded(17),
    ),
    0.5,
  )
})
