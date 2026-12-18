// Offline integration sweep. Include both short and deep stacks, round-trip storage every action.
import { recordHand } from '../src/history.ts'
import assert from 'node:assert/strict'
import { botMove, deal, defaults, roster, step } from '../src/training.ts'
import { shuffledDeck, startHand, options } from '../src/shared.ts'
import { keyDecision, review } from '../src/review.ts'
import { adapt } from '../src/opponents.ts'
let seed = 4091
const rng = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
let hands = 0,
  moves = 0,
  adjusted = 0,
  notes = 0,
  largest = 0
const seen = new Set()
for (const count of [1, 3, 6]) {
  const history = []
  for (let n = 0; n < 132; n++) {
    const ids = Array.from(
      { length: count },
      (_, k) =>
        (Math.floor(n / 12) * 2 + k + (count === 1 ? 1 : 0)) % roster.length,
    )
    const settings = { ...defaults, bots: ids, stack: [400, 1000, 5000][n % 3] }
    let s = deal(settings, n + 1, history)
    s.table = startHand(
      s.table.seats.map((p) => ({ name: p.name, stack: settings.stack })),
      s.table.dealer,
      shuffledDeck((k) => Math.floor(k * rng())),
    )
    while (s.table.street !== 'done') {
      const seat = s.table.actor,
        legal = options(s.table)
      let a
      if (seat > 0) {
        const id = ids[seat - 1]
        seen.add(id)
        const w = roster[id].weights
        if (adapt(s, w) !== w) adjusted++
        a = botMove(s, rng)
      } else if (legal.canRaise && rng() < 0.34) {
        a = {
          kind: 'raise',
          to: rng() < 0.12 ? legal.max : Math.min(legal.max, legal.min + 20),
        }
      } else a = { kind: legal.call && rng() < 0.26 ? 'fold' : 'call' }
      s = JSON.parse(JSON.stringify(step(s, a)))
      moves++
      assert(s.moves.length < 160)
    }
    assert.equal(
      s.table.seats.reduce((sum, p) => sum + p.stack, 0),
      settings.stack * (count + 1),
    )
    const e = recordHand(history, s)[0]
    assert.equal(e.delta + e.opponents.reduce((sum, p) => sum + p.delta, 0), 0)
    history.unshift(e)
    history.length = Math.min(100, history.length)
    const index = keyDecision(e.moves)
    if (index >= 0) {
      const note = review(e, index)
      assert.ok(note.tip && note.equity >= 0 && note.equity <= 100)
      notes++
    }
    largest = Math.max(
      largest,
      Buffer.byteLength(JSON.stringify({ settings, history, active: s })),
    )
    hands++
  }
}
assert.equal(seen.size, 22)
assert(adjusted > 0)
assert(largest < 1024 * 1024)
console.log(
  JSON.stringify(
    { seed: 4091, roles: seen.size, hands, moves, adjusted, notes, largest },
    null,
    2,
  ),
)
