import test from 'node:test'
import assert from 'node:assert/strict'
import {
  levels,
  emptyProgress,
  addResult,
  weekStart,
  weekMs,
} from '../src/league.ts'
import { deal, defaults, step, botMove } from '../src/training.ts'
import { options, betPresets, sliderTarget } from '../src/shared.ts'
test('tier progress uses the most recent hands, separate thresholds and permanent unlocks', () => {
  const p = { ...emptyProgress(), recent: [[], [], []] }
  for (let i = 0; i < 29; i++) addResult(p, 0, i === 0 ? 120 : 0)
  assert.equal(p.unlocked, 0)
  addResult(p, 0, -30)
  assert.equal(p.unlocked, 0)
  addResult(p, 0, 10)
  assert.equal(p.unlocked, 1)
  for (let i = 0; i < 150; i++) addResult(p, 0, -1)
  assert.deepEqual(p.stats[0], { hands: 181, net: -100 })
  assert.equal(p.unlocked, 1)
  for (let i = 0; i < 200; i++) addResult(p, 1, i === 0 ? -100 : 5)
  assert.equal(p.unlocked, 1)
  addResult(p, 1, 5)
  assert.equal(p.unlocked, 2)
  assert.equal(p.stats[1].net, 1000)
})
test('Beijing Monday boundary and year rollover', () => {
  const start = Date.parse('2026-12-28T00:00:00+08:00')
  assert.equal(weekStart(start - 1), start - weekMs)
  assert.equal(weekStart(start), start)
  assert.equal(weekStart(start + weekMs - 1), start)
})
test('all levels, heads up to seven seats, post-flop resets, legal AI, conservation', () => {
  levels.forEach(({ big }, level) => {
    for (let n = 1; n <= 6; n++) {
      let s = deal({
        ...defaults,
        bots: Array.from({ length: n }, (_, i) => i),
        level,
        stack: big * 50,
      })
      const t = s.table
      assert.equal(t.seats[t.small].total, big / 2)
      assert.equal(t.seats[t.big].total, big)
      assert.deepEqual(
        betPresets(t.street, t.seats, options(t), big),
        [1, 2, 3, 4, 5].map((v) => v * big),
      )
      assert.equal(sliderTarget(big * 2, big * 50, big * 2, 1, big), big * 50)
      while (s.table.street === 'preflop') s = step(s, { kind: 'call' })
      assert.equal(options(s.table).min, big)
      while (s.table.street !== 'done')
        s = step(s, s.table.actor ? botMove(s) : { kind: 'call' })
      assert.equal(
        s.table.seats.reduce((v, p) => v + p.stack, 0),
        big * 50 * (n + 1),
      )
    }
  })
})
