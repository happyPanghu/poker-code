import { currentHandLabel, type Card } from './shared.ts'
import { estimate, stages, type Move } from './training.ts'

type Snapshot = { hole: Card[]; board: Card[]; moves: Move[] }
const visibleCards = { preflop: 0, flop: 3, turn: 4, river: 5, done: 5 }
export function keyDecision(moves: Move[]) {
  // Rank decisions by the part of the remaining stack at risk, never by outcome.
  let best = -1,
    highest = -1
  moves.forEach((m, i) => {
    const d = m.decision
    if (m.player !== '我' || !d || !m.kind) return
    const score = d.timeout
      ? 2
      : Math.max(d.call, d.invested) / Math.max(1, d.stack)
    if (score >= highest) {
      best = i
      highest = score
    }
  })
  return best
}
export function review(entry: Snapshot, index: number) {
  const move = entry.moves[index],
    d = move?.decision
  if (!d || !move.kind || move.player !== '我' || move.street === 'done') return
  const board = entry.board.slice(0, visibleCards[move.street])
  if (
    board.length !== visibleCards[move.street] ||
    entry.hole.length !== 2 ||
    d.opponents < 1
  )
    return
  const title = stages[move.street] + ' · ' + move.text
  const hand = currentHandLabel(entry.hole, board)
  const context =
    '底池 ' +
    d.pot +
    ' · ' +
    (d.call ? '需跟 ' + d.call : '可过牌') +
    ' · ' +
    d.opponents +
    ' 位对手'
  const base = { title, context, hand, board }
  if (d.timeout)
    return {
      ...base,
      summary: '本次超时',
      tip: '系统代为操作，本次不计入对手对你的观察。需要更多时间时，点牌桌上的加时。',
    }
  // Fixed samples keep re-opening the same street consistent. Never use later
  // board cards, opponents' actual hands, pot awards or the runout.
  let seed = 9137
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const equity = Math.round(
    estimate(entry.hole, board, d.opponents, random, 256) * 100,
  )
  const price = move.price
  const info = { ...base, equity, price }
  const ahead = equity > 100 / (1 + d.opponents) + 14
  if (move.kind === 'raise') {
    const size = Math.round(
      ((d.invested - d.call) * 100) / Math.max(1, d.pot + d.call),
    )
    const text = d.call ? '加注部分约为补齐后底池的' : '下注约为底池的'
    return {
      ...info,
      summary: size > 100 ? '超池施压' : '主动加注',
      tip:
        text +
        size +
        '%。' +
        (ahead
          ? '考虑哪些更弱的牌愿意跟注。如果只剩强牌会跟，可以缩小尺度。'
          : d.opponents > 1
            ? '多人底池需要让更多人弃牌。复查有哪些听牌能在被跟注后继续。'
            : '这次加注依赖对手弃牌的程度有多大？先列出能被打掉的更好牌。'),
    }
  }
  if (move.kind === 'check')
    return {
      ...info,
      summary: ahead ? '留意薄价值' : '免费过牌',
      tip: ahead
        ? '当时对随机手牌有优势。回想一下，哪些更弱的组合会跟小注？'
        : '过牌可以控制底池。面对后续下注时，先看价格，再决定是否继续。',
    }
  if (!d.call || price === undefined)
    return {
      ...info,
      summary: '可免费过牌',
      tip: '无需投入筹码，优先保留继续参与这手牌的机会。',
    }
  const diff = equity - price
  if (move.kind === 'fold') {
    if (diff > 18)
      return {
        ...info,
        summary: '复查是否弃得太紧',
        tip: '随机手牌基准高于跟注门槛。复查对手主动下注的范围是否足够强，特别是他还可能有哪些诈唬。',
      }
    return {
      ...info,
      summary: '控制风险',
      tip:
        diff < -10
          ? '即使按随机手牌估算，权益也明显低于门槛，弃牌有赔率依据。'
          : '比较对手的价值牌与诈唬组合，再判断这次弃牌是否合适。',
    }
  }
  if (diff < -10)
    return {
      ...info,
      summary: '跟注可能偏松',
      tip:
        '估算权益明显低于跟注门槛。' +
        (move.street === 'river' || d.call === d.stack
          ? '没有后续下注可以弥补差额，重点复查跟注理由。'
          : '需要考虑后续能多赢多少，以及改善后仍落后的风险。'),
    }
  if (diff < 10)
    return {
      ...info,
      summary: '边缘跟注',
      tip: '估算值接近门槛。对手的实际下注范围会影响判断，不能单凭最终输赢评价。',
    }
  return {
    ...info,
    summary: '跟注有空间',
    tip: '随机手牌基准高于门槛。如果对手只用强牌下注，你的实际权益可能更低。',
  }
}
