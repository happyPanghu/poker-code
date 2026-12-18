import test from 'node:test'
import assert from 'node:assert/strict'
import { roster, choices, groups } from '../src/roster.ts'
import { botMove, deal, defaults, step, price, pool } from '../src/training.ts'
import { preflop, postflop } from '../src/policy.ts'
import { startHand, shuffledDeck } from '../src/shared.ts'

test('stable saved seats and group filters, 30 shared design dimensions', () => {
  assert.deepEqual(
    roster.slice(0, 6).map((b) => b.name),
    ['小松', '小满', '大山', '青柏', '小言', '阿岚'],
  )
  assert.equal(choices('全部').length, 22)
  for (const key of ['name', 'id', 'weights'])
    assert.equal(new Set(roster.map((b) => JSON.stringify(b[key]))).size, 22)
  const all = groups.slice(1).flatMap(choices)
  assert.equal(all.length, 22)
  assert.equal(new Set(all.map((x) => x.index)).size, 22)
  for (const { bot, index } of all) {
    assert.equal(bot, roster[index])
    assert.equal(Object.keys(bot.weights).length, 30)
    for (const n of Object.values(bot.weights))
      assert.ok(Number.isInteger(n) && n >= 0 && n <= 100)
  }
  for (const bots of [[0, 1, 2, 3, 4, 5, 6], [22], [-1], ['1'], [21, 21]])
    assert.throws(() => deal({ ...defaults, bots }))
})

test('every role plays legal hands after reload without seeing other cards', () => {
  let seed = 73
  const rng = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
  for (let i = 0; i < 22; i++)
    for (const count of [1, 6]) {
      const bots = Array.from({ length: count }, (_, j) => (i + j) % 22)
      const stack = count === 1 ? 400 : 1000
      let s = deal({ ...defaults, bots, stack }, 2)
      s.table = startHand(
        s.table.seats.map(({ name }) => ({ name, stack })),
        1,
        shuffledDeck((n) => Math.floor(n * rng())),
      )
      while (s.table.actor !== -1) {
        const t = s.table
        let action = { kind: 'call' }
        if (t.actor) {
          const hidden = structuredClone(s)
          hidden.table.deck = []
          for (const [j, p] of hidden.table.seats.entries())
            if (j !== t.actor) p.hole = []
          const initial = seed
          action = botMove(s, rng)
          seed = initial
          assert.deepEqual(botMove(hidden, rng), action)
        }
        s = step(JSON.parse(JSON.stringify(s)), action)
        assert.ok(s.moves.length < 100)
      }
      assert.equal(
        s.table.seats.reduce((sum, p) => sum + p.stack, 0),
        stack * (count + 1),
      )
    }
})

test('same situations lead to different decisions across the new roles', () => {
  const weights = (id) => roster.find((b) => b.id === id).weights
  let s = deal({ ...defaults, bots: [21], stack: 400 }, 2)
  s.table.seats[1].hole = [
    { rank: 14, suit: 'D' },
    { rank: 14, suit: 'C' },
  ]
  assert.deepEqual(
    preflop(s, weights('R16'), () => 0.3),
    { kind: 'call' },
  )
  assert.deepEqual(
    preflop(s, weights('R12'), () => 0.3),
    { kind: 'raise', to: 400 },
  )
  s = step(step(s, { kind: 'call' }), { kind: 'call' })
  function decision(id, equity, r) {
    return postflop(
      s,
      weights(id),
      equity,
      price(s.table),
      pool(s.table),
      () => r,
    )
  }
  assert.equal(decision('R04', 0.82, 0.45).kind, 'call')
  assert.equal(decision('R06', 0.82, 0.45).kind, 'raise')
  for (let i = 0; i < 4; i++) s = step(s, { kind: 'call' })
  assert.equal(s.table.street, 'river')
  s = step(s, { kind: 'call' })
  assert.ok(decision('R08', 0.91, 0.4).to > pool(s.table))
  s = step(s, { kind: 'raise', to: 40 })
  assert.equal(decision('R11', 0.34, 0.9).kind, 'call')
  assert.equal(decision('R02', 0.34, 0.9).kind, 'fold')
})
