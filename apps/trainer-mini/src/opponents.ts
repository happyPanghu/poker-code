import { roster, type Weights } from './roster.ts'
import type { Move, Session } from './training.ts'

export type RecordOfPlay = { id?: number; bots?: number[]; moves: Move[] }
export type Read = {
  hands: number
  opens: number
  faced: number
  folds: number
  calls: number
}

// Each opponent remembers only public moves at tables it attended.
// Older hands lack a seat list; require a recorded action from that opponent.
export function observe(history: RecordOfPlay[], id: number): Read {
  const stats = { hands: 0, opens: 0, faced: 0, folds: 0, calls: 0 }
  for (const entry of history) {
    if (stats.hands >= 40) break
    if (
      !(
        entry.bots?.includes(id) ??
        entry.moves.some((m) => m.player === roster[id].name)
      )
    )
      continue
    const mine = entry.moves.filter(
      (m) => m.player === '我' && m.kind && !m.decision?.timeout,
    )
    const first = mine.find((m) => m.street === 'preflop')
    if (!first) continue
    stats.hands++
    if (first.kind === 'raise') stats.opens++
    for (const m of mine) {
      if (m.street === 'preflop' || !m.price) continue
      stats.faced++
      if (m.kind === 'fold') stats.folds++
      if (m.kind === 'call') stats.calls++
    }
  }
  return stats
}

export function adjustment(stats?: Read) {
  const { hands = 0, opens = 0, faced = 0, folds = 0, calls = 0 } = stats ?? {}
  // Shrink small samples toward a neutral baseline and cap the effect.
  const gap = (n: number, yes: number, base: number) =>
    n < 8 ? 0 : Math.max(-1, Math.min(1, (yes - base * n) / (0.32 * (n + 12))))
  return {
    open: gap(hands, opens, 0.28),
    fold: gap(faced, folds, 0.4),
    call: gap(faced, calls, 0.45),
  }
}
export function adapt(s: Session, w: Weights): Weights {
  const { table: t } = s
  const read = s.reads?.[s.settings.bots[t.actor - 1]]
  const hero = t.seats[0]
  if (!read || read.hands < 8 || hero.folded || !hero.stack) return w
  const a = adjustment(read)
  const scale = 0.55 + w.exploit / 100
  const change = (weight: number, amount: number) =>
    Math.min(100, Math.max(0, weight + scale * amount))
  if (t.street === 'preflop') {
    const raiser = s.moves.filter((m) => m.kind === 'raise').pop()?.player
    if (raiser !== '我' || !a.open) return w
    return {
      ...w,
      three_bet: change(w.three_bet, 19 * a.open),
      defend: change(w.defend, 15 * a.open),
      vpip: change(w.vpip, 9 * a.open),
    }
  }
  if (
    t.seats.some((p, i) => i !== 0 && i !== t.actor && !p.folded) ||
    (!a.fold && !a.call)
  )
    return w
  const pressure = 17 * a.fold - 12 * a.call
  return {
    ...w,
    pure_bluff: change(w.pure_bluff, pressure),
    semi_bluff: change(w.semi_bluff, pressure * 0.65),
    river_bluff: change(w.river_bluff, pressure),
    value: change(w.value, 15 * a.call),
    overbet: change(w.overbet, 9 * a.call),
  }
}
export function readNote(r?: Read) {
  if (!r || r.hands < 8)
    return '同桌记录 ' + (r?.hands ?? 0) + '/8 手，先按自己的风格打。'
  const a = adjustment(r)
  const lead =
    '最近同桌 ' + r.hands + ' 手，你翻前首次行动加注 ' + r.opens + ' 次。'
  if (r.faced >= 8) {
    if (a.fold > 0.2)
      return (
        lead +
        '翻后面对下注弃牌 ' +
        r.folds +
        '/' +
        r.faced +
        ' 次，单挑时我会多试探。'
      )
    if (a.call > 0.2)
      return (
        lead +
        '翻后面对下注跟注 ' +
        r.calls +
        '/' +
        r.faced +
        ' 次，单挑时我会多打价值。'
      )
  }
  if (a.open > 0.15) return lead + '面对你的加注，我会放宽反加范围。'
  if (a.open < -0.15) return lead + '面对你的加注，我会更挑牌。'
  return lead + '我会继续观察你的节奏。'
}

export const lineups = ['随机单挑', '风格混桌', '进攻专场'] as const
export function lineup(
  mode: (typeof lineups)[number],
  current: number[],
  rng = Math.random,
) {
  const groups =
    mode === '随机单挑'
      ? ['单挑']
      : mode === '风格混桌'
        ? ['进攻', '稳健', '应变']
        : ['进攻', '进攻', '进攻']
  const picked: number[] = []
  for (const group of groups) {
    const pool = roster
      .map((_, i) => i)
      .filter((i) => roster[i].group === group && !picked.includes(i))
    const fresh = pool.filter((i) => !current.includes(i))
    const choices = fresh.length ? fresh : pool
    picked.push(choices[Math.floor(rng() * choices.length)])
  }
  return picked
}

// Scripted AI dialogue, independent of live hole cards and future board cards.
const voices: Record<string, [string, string, string, string]> = {
  B01: [
    '先看看你怎么打。',
    '换个节奏试试。',
    '这手节奏刚好。',
    '下手再找机会。',
  ],
  B02: ['我等得住。', '选好时机就出手。', '耐心有回报。', '这次看走眼了。'],
  B03: ['今天打快一点？', '跟得上吗？', '就喜欢这种大池。', '够干脆，再来！'],
  B04: ['我先坐稳。', '这回我加一点。', '稳住了。', '还得再小心些。'],
  B05: [
    '一起多看几张牌吧。',
    '偶尔也得抢一次。',
    '跟到最后还行。',
    '看牌也有代价。',
  ],
  B06: ['河牌见分晓。', '压力给到你了。', '这手够刺激。', '这次你扛住了。'],
  R01: [
    '位置好，我就多玩几手。',
    '我再加一档。',
    '这场交锋过瘾。',
    '你接得漂亮。',
  ],
  R02: ['先把范围收一收。', '该出手了。', '机会等到了。', '该重新算一下了。'],
  R03: ['我喜欢多看一街。', '接着往下打。', '节奏接上了。', '这一街没接好。'],
  R04: ['慢点打，时间还早。', '这次不等了。', '慢一点也能赢。', '等得有点久。'],
  R05: ['留点空间到河牌。', '现在正是时候。', '时机正好。', '节奏要再调调。'],
  R06: ['我不爱拖。', '这池可以再大些。', '打得痛快！', '这次冲过头了。'],
  R07: [
    '我会注意你的尺度。',
    '这个大小挺有意思。',
    '机会抓到了。',
    '尺度得再想想。',
  ],
  R08: ['单挑才有意思。', '这次换个大尺度。', '这手够尽兴。', '这轮你更敢打。'],
  R09: [
    '我喜欢看转牌怎么变。',
    '这轮换我带节奏。',
    '主动权拿到了。',
    '节奏被你打断了。',
  ],
  R10: ['小底池也有门道。', '一点点就好。', '积少成多。', '这点没算准。'],
  R11: [
    '我会记住你的下注。',
    '轮到我出题了。',
    '这次判断对了。',
    '下手再读一次。',
  ],
  R12: [
    '先数数还有多少盲。',
    '筹码够打这一下。',
    '筹码用对了。',
    '深度要再算算。',
  ],
  R13: [
    '先看看谁的筹码多。',
    '试试你的承受力。',
    '这手打得舒服。',
    '压力回到我了。',
  ],
  R14: [
    '翻前就可以较量。',
    '再往上走一步。',
    '开局就有机会。',
    '下手换个开局。',
  ],
  R15: ['别忽略盲位。', '换我试探一下。', '这手守住了。', '这次没守住。'],
  R16: ['单挑别急着下结论。', '换个打法。', '藏得够久了。', '下次得换个节奏。'],
}
export function voice(id: number, event: 'hello' | 'raise' | 'win' | 'loss') {
  return voices[roster[id].id][{ hello: 0, raise: 1, win: 2, loss: 3 }[event]]
}
export function reaction(s: Session, seat: number) {
  const p = s.table.seats[seat],
    id = s.settings.bots[seat - 1]
  if (s.table.street === 'done') {
    const diff = p.stack - s.settings.stack
    if (diff) return voice(id, diff > 0 ? 'win' : 'loss')
    return '这手打平了。'
  }
  if (p.folded) return '这一手我先旁观。'
  const last = s.moves.filter((m) => m.player === p.name).pop()
  if (last?.kind === 'raise') return voice(id, 'raise')
  if (last?.kind === 'check') return '先过一下，看看大家的选择。'
  if (last?.kind === 'call') return '这个价格，我愿意继续。'
  return '还没出手呢，看看这局怎么走。'
}
