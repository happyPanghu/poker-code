import test from 'node:test'
import assert from 'node:assert/strict'
import {
  observe,
  adapt,
  readNote,
  lineup,
  voice,
  reaction,
} from '../src/opponents.ts'
import { deal, defaults, botMove, step, roster } from '../src/training.ts'
import { review, keyDecision } from '../src/review.ts'
const call = { kind: 'call' }
function history(id, count, kind = 'fold', opening = 'raise') {
  return Array.from({ length: count }, () => ({
    bots: [id],
    moves: [
      { player: '我', street: 'preflop', kind: opening },
      { player: '我', street: 'turn', kind, price: 30 },
    ],
  }))
}
test('seat memory is bounded, anonymous across accounts and ignores automatic folds and missing kinds', () => {
  const entries = history(0, 60)
  const timed = history(0, 1)[0]
  timed.moves[0].decision = { timeout: true }
  const old = {
    moves: [
      { player: '小松', text: '跟注' },
      { player: '我', text: '加注' },
    ],
  }
  const sample = observe([timed, old, ...entries], 0)
  assert.deepEqual(sample, {
    hands: 40,
    opens: 40,
    faced: 40,
    folds: 40,
    calls: 0,
  })
  assert.equal(observe(entries, 1).hands, 0)
  assert.equal(observe([timed, old], 0).hands, 0)
  assert.equal(deal(defaults, 2, entries).reads[0].hands, 40)
  assert.equal(deal(defaults).reads[0].hands, 0)
  assert.match(readNote(sample), /40\/40/)
  assert.match(readNote(observe(entries.slice(0, 7), 0)), /7\/8/)
})

test('same hand and roll against frequent vs rare openers changes real bot decisions', () => {
  function opened(count, action) {
    return step(
      deal({ ...defaults, bots: [0] }, 1, history(0, count, 'fold', action)),
      { kind: 'raise', to: 50 },
    )
  }
  const w = roster[0].weights
  assert.equal(adapt(opened(7, 'raise'), w), w)
  const loose = opened(30, 'raise'),
    tight = opened(30, 'call')
  assert.ok(adapt(loose, w).three_bet > adapt(tight, w).three_bet)
  let changed = 0
  for (let a = 14; a >= 3; a--)
    for (let b = 2; b < a; b++) {
      for (const s of [loose, tight])
        s.table.seats[1].hole = [
          { rank: a, suit: 'C' },
          { rank: b, suit: 'S' },
        ]
      if (
        botMove(loose, () => 0.5).kind === 'raise' &&
        botMove(tight, () => 0.5).kind !== 'raise'
      )
        changed++
    }
  assert.ok(changed > 0)
  assert.equal(w.three_bet, 50)
})

test('more pressure against folds, more value against callers, never at a folded player', () => {
  const flop = (kind) =>
    step(
      step(deal({ ...defaults, bots: [0] }, 1, history(0, 25, kind)), call),
      call,
    )
  const loose = flop('call'),
    tight = flop('fold'),
    w = roster[0].weights
  assert.equal(loose.table.actor, 1)
  assert.ok(adapt(loose, w).value > adapt(tight, w).value)
  assert.ok(adapt(tight, w).pure_bluff > adapt(loose, w).pure_bluff)
  tight.table.seats[0].folded = true
  assert.equal(adapt(tight, w), w)
})

test('trap a premium starting hand, then re-open only when legal', () => {
  let s = deal({ ...defaults, bots: [21] }, 2)
  s.table.seats[1].hole = [
    { rank: 14, suit: 'S' },
    { rank: 14, suit: 'H' },
  ]
  assert.deepEqual(
    botMove(s, () => 0.2),
    call,
  )
  s = step(step(s, call), { kind: 'raise', to: 60 })
  const response = botMove(s, () => 0.2)
  assert.equal(response.kind, 'raise')
  assert.doesNotThrow(() => step(s, response))
})

test('quick lineups rotate, remain distinct, and all 22 voices respond on real events', () => {
  const duel = lineup('随机单挑', [], () => 0)
  assert.equal(duel.length, 1)
  assert.notDeepEqual(
    lineup('随机单挑', duel, () => 0),
    duel,
  )
  assert.deepEqual(
    lineup('风格混桌', []).map((i) => roster[i].group),
    ['进攻', '稳健', '应变'],
  )
  const attack = lineup('进攻专场', [])
  assert.equal(new Set(attack).size, 3)
  assert.ok(attack.every((i) => roster[i].group === '进攻'))
  assert.equal(new Set(roster.map((_, id) => voice(id, 'hello'))).size, 22)
  for (let i = 0; i < roster.length; i++) {
    const s = deal({ ...defaults, bots: [i] }, 2)
    const raised = step(s, { kind: 'raise', to: 50 })
    assert.equal(reaction(raised, 1), voice(i, 'raise'))
    assert.equal(reaction(step(raised, { kind: 'fold' }), 1), voice(i, 'win'))
    assert.equal(reaction(step(s, { kind: 'fold' }), 1), voice(i, 'loss'))
  }
})

test('review uses the visible street only and supports legacy and timeout cases', () => {
  let s = deal({ ...defaults, bots: [0] })
  for (const a of [
    call,
    call,
    { kind: 'raise', to: 40 },
    call,
    call,
    call,
    call,
    call,
  ])
    s = step(s, a)
  assert.equal(s.table.street, 'done')
  const entry = {
    hole: s.table.seats[0].hole,
    board: s.table.board,
    moves: s.moves,
  }
  assert.equal(keyDecision(s.moves), 3)
  const r = review(entry, 3)
  assert.equal(r.board.length, 3)
  assert.equal(r.price, 33.3)
  assert.deepEqual(r, review({ ...entry, board: entry.board.slice(0, 3) }, 3))
  assert.equal(review(entry, 0).board.length, 0)
  assert.equal(review(entry, 2), undefined)
  assert.equal(keyDecision([{ player: '我', text: '跟注' }]), -1)
  const timeout = step(deal({ ...defaults, bots: [0] }), { kind: 'fold' }, true)
  assert.equal(
    review({ ...entry, moves: timeout.moves }, 0).summary,
    '本次超时',
  )
})

test('clearly overpriced river call is flagged regardless of the final outcome', () => {
  const cards = (s) =>
    s.split(' ').map((str) => ({ rank: Number(str.slice(1)), suit: str[0] }))
  const entry = {
    hole: cards('S2 C3'),
    board: cards('D14 H13 S10 H8 C6'),
    moves: [
      {
        player: '我',
        street: 'river',
        kind: 'call',
        text: '跟注 100',
        price: 33.3,
        decision: {
          opponents: 1,
          call: 100,
          invested: 100,
          pot: 200,
          stack: 500,
        },
      },
    ],
  }
  assert.equal(review(entry, 0).summary, '跟注可能偏松')
  assert.deepEqual(
    review(entry, 0),
    review({ ...entry, outcome: '我 获胜' }, 0),
  )
})
