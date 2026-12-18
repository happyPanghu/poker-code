import { randomBytes, randomInt } from 'node:crypto'
import {
  deal,
  step,
  botMove,
  roster,
} from '../../../apps/trainer-mini/src/training.ts'
import {
  options,
  shuffledDeck,
  undealtBoard,
  boardTiming,
  dealDuration,
  holeFlipMs,
  holeStaggerMs,
} from '../../../apps/trainer-mini/src/shared.ts'
import {
  levels,
  emptyProgress,
  addResult,
  rankBots,
  rankLimit,
  rankMin,
  weekStart,
  weekMs,
  provinces,
} from '../../../apps/trainer-mini/src/league.ts'

export class GameError extends Error {}
function requireOk(valid, code = 'INVALID') {
  if (!valid) throw new GameError(code)
}
function identity(a) {
  const name = typeof a.name === 'string' ? a.name.trim() : ''
  requireOk(/^[\p{L}\p{N} _-]{1,12}$/u.test(name), 'NAME')
  const avatar =
    Number.isInteger(a.avatar) && a.avatar >= 0 && a.avatar <= roster.length
      ? a.avatar
      : 0
  return { name, avatar }
}
function initial() {
  return {
    version: 0,
    growth: { ...emptyProgress(), recent: levels.map(() => []) },
    due: 0,
    weeks: {},
    history: [],
  }
}
function turn(p, now) {
  const { table: t, fromBoard: from } = p.session
  p.extended = false
  if (t.street === 'done') {
    p.due = 0
    return
  }
  const n = t.board.length
  const wait = !t.revision
    ? dealDuration(t.seats.length) + holeFlipMs + holeStaggerMs
    : n > from
    ? boardTiming(n - 1).flip +
      holeFlipMs +
      Math.max(0, n - 1 - Math.max(2, from - 1)) * 900 +
      50
    : 0
  p.due = now + wait + (t.actor === 0 ? 30000 : 850)
}
function start(p, a, now, again) {
  const old = p.session
  requireOk(!p.due, 'ACTIVE')
  const ranked = again ? old.settings.ranked : a.ranked === true
  const level = ranked ? 0 : again ? old.settings.level : a.level
  requireOk(
    Number.isInteger(level) && level >= 0 && level <= p.growth.unlocked,
    'LOCKED',
  )
  const bots = ranked ? rankBots : again ? old.settings.bots : a.bots
  requireOk(
    Array.isArray(bots) &&
      bots.length >= 1 &&
      bots.length <= 6 &&
      bots.every((i) => Number.isInteger(i) && roster[i]) &&
      new Set(bots).size === bots.length,
  )
  const week = weekStart(now)
  if (ranked) {
    requireOk(p.weeks[week]?.joined && (!again || week === p.week), 'JOIN')
    requireOk(p.weeks[week].hands < rankLimit, 'LIMIT')
  }
  if (!again) {
    p.room = randomBytes(10).toString('hex')
    p.public = !ranked && a.public === true
    p.profile = p.public ? identity(a) : undefined
  }
  const settings = {
    level,
    ranked,
    bots,
    public: p.public,
    stack: levels[level].big * 50,
    reveal: a.reveal !== false,
    runout: a.runout !== false,
  }
  const s = deal(
    settings,
    again ? old.number + 1 : 1,
    ranked ? [] : p.history,
    again ? old.tableId : undefined,
    shuffledDeck((n) => randomInt(n)),
  )
  s.id = Math.max(now, (old?.id || 0) + 1)
  if (!again) s.tableId = s.id
  p.session = s
  p.week = week
  p.promotion = null
  turn(p, now)
}
function settle(p, now) {
  const s = p.session
  s.endedAt = now
  const net = s.table.seats[0].stack - s.settings.stack
  if (s.settings.ranked) {
    const score = p.weeks[p.week]
    score.hands++
    score.net += net
    score.reached = now
  } else {
    const before = p.growth.unlocked
    addResult(p.growth, s.settings.level, net)
    if (before !== p.growth.unlocked) p.promotion = p.growth.unlocked
    // Retain public betting tendencies without storing private cards in the read history.
    p.history.unshift({
      bots: s.settings.bots,
      moves: s.moves.map(({ player, kind, street, price, decision }) => ({
        player,
        kind,
        street,
        price,
        ...(decision?.timeout ? { decision: { timeout: true } } : {}),
      })),
    })
    p.history.length = Math.min(p.history.length, 100)
  }
  return { net }
}
function project(s, watch) {
  const t = s.table,
    done = t.street === 'done'
  const showdown = done && t.seats.filter((seat) => !seat.folded).length > 1
  const seats = t.seats.map((seat, i) => ({
    ...seat,
    hole:
      (!watch && (i === 0 || done)) || (showdown && !seat.folded)
        ? seat.hole
        : [],
  }))
  return {
    id: s.id,
    tableId: s.tableId,
    number: s.number,
    settings: watch
      ? { ...s.settings, reveal: false, runout: false }
      : s.settings,
    fromBoard: s.fromBoard,
    endedAt: s.endedAt,
    table: { ...t, deck: [], seats },
    moves: watch ? [] : s.moves,
    ...(watch
      ? {}
      : { reads: s.reads, remaining: done ? undealtBoard(t) : [] }),
  }
}
export function ownerView(p, now) {
  const { stats, unlocked } = p.growth
  return {
    version: p.version,
    progress: { stats, unlocked },
    week: weekStart(now),
    entry: p.weeks[weekStart(now)],
    room: p.room,
    public: p.public,
    promotion: p.promotion,
    session: p.session ? project(p.session, false) : undefined,
    deadline: p.due,
    extended: p.extended,
    now,
  }
}
export function watchView(p) {
  return {
    room: p.room,
    version: p.version,
    profile: p.profile,
    session: project(p.session, true),
  }
}
export function boardPage(rows, week, uid, page = 0) {
  const sorted = rows
    .filter((r) => r.hands >= rankMin)
    .sort(
      (a, b) =>
        b.net - a.net ||
        b.hands - a.hands ||
        a.reached - b.reached ||
        a.uid.localeCompare(b.uid),
    )
  const rank = sorted.findIndex((r) => r.uid === uid) + 1
  return {
    week,
    end: week + weekMs,
    rank,
    total: sorted.length,
    cut: sorted[499]?.net,
    rows: sorted
      .slice(page * 50, Math.min(500, (page + 1) * 50))
      .map(({ name, province, hands, net, uid: id }, i) => ({
        rank: page * 50 + i + 1,
        name,
        province,
        hands,
        net,
        mine: id === uid,
      })),
  }
}

export async function league(store, { clock = Date.now, timers = true } = {}) {
  const live = new Map(),
    locked = new Map(),
    timing = new Map(),
    listeners = new Set()
  const active = await store.active()
  function schedule(uid, p) {
    clearTimeout(timing.get(uid))
    timing.delete(uid)
    if (p.due && timers) {
      const next = () =>
        command(uid, 'tick', {}).catch((e) => {
          console.error('trainer tick failed', e.code || e.name)
          if (live.get(uid) === p)
            timing.set(uid, setTimeout(next, 2000).unref())
        })
      timing.set(uid, setTimeout(next, Math.max(0, p.due - clock())).unref())
    }
  }
  function update(uid, p) {
    if (p.due || p.public) live.set(uid, p)
    else live.delete(uid)
    schedule(uid, p)
    for (const fn of listeners) fn(uid, p)
  }
  for (const [uid, p] of active) update(uid, p)
  async function run(uid, op, a) {
    const old = live.get(uid) ?? (await store.read(uid)) ?? initial()
    const now = clock(),
      week = weekStart(now)
    if (op === 'sync') return ownerView(old, now)
    if (op === 'tick' && (!old.due || old.due > now)) {
      schedule(uid, old)
      return
    }
    if (op !== 'tick') requireOk(a.version === old.version, 'STALE')
    const p = structuredClone(old)
    const s = p.session
    let score, settlement
    if (op === 'join' || op === 'withdraw') {
      requireOk(a.week === week, 'WEEK')
      const entry = p.weeks[week]
      if (op === 'withdraw') {
        requireOk(entry?.joined, 'JOIN')
        entry.joined = false
        entry.name = ''
        entry.province = ''
        score = entry
      } else {
        requireOk(
          a.consent === true && (!a.province || provinces.includes(a.province)),
        )
        score = p.weeks[week] = {
          week,
          joined: true,
          hands: entry?.hands || 0,
          net: entry?.net || 0,
          reached: entry?.reached || now,
          consent: now,
          name: identity(a).name,
          province: a.province || '',
        }
      }
    } else if (op === 'start' || op === 'again') {
      if (op === 'again')
        requireOk(s?.table.street === 'done' && a.hand === s.id, 'STALE')
      start(p, a, now, op === 'again')
    } else if (op === 'privacy') {
      requireOk(s && !s.settings.ranked && s.id === a.hand)
      if (!p.public && a.public === true)
        p.room = randomBytes(10).toString('hex')
      p.public = s.settings.public = a.public === true
      p.profile = p.public ? identity(a) : undefined
    } else if (op === 'tick' || op === 'act' || op === 'extend') {
      requireOk(s && p.due, 'STALE')
      const t = s.table
      if (op !== 'tick') {
        requireOk(
          s.id === a.hand &&
            t.revision === a.revision &&
            t.actor === 0 &&
            p.due > now,
          'STALE',
        )
      }
      if (op === 'extend') {
        requireOk(!p.extended && !s.settings.ranked)
        p.extended = true
        p.due += 30000
      } else {
        let action
        if (op === 'tick')
          action =
            t.actor === 0
              ? { kind: options(t).call ? 'fold' : 'call' }
              : botMove(s)
        else {
          requireOk(['fold', 'raise', 'call'].includes(a.action?.kind))
          action = a.action
        }
        try {
          p.session = step(s, action, op === 'tick' && t.actor === 0)
        } catch {
          throw new GameError('ACTION')
        }
        turn(p, now)
        if (!p.due) {
          settlement = settle(p, now)
          if (s.settings.ranked) score = p.weeks[p.week]
        }
      }
    } else throw new GameError('INVALID')
    for (const key of Object.keys(p.weeks))
      if (+key < week - weekMs && +key !== p.week) delete p.weeks[key]
    p.version++
    p.updated = now
    await store.commit(uid, p, score, settlement)
    update(uid, p)
    return ownerView(p, now)
  }
  function command(uid, op, a) {
    const job = (locked.get(uid) || Promise.resolve()).then(() =>
      run(uid, op, a),
    )
    const done = job
      .catch(() => {})
      .finally(() => {
        if (locked.get(uid) === done) locked.delete(uid)
      })
    locked.set(uid, done)
    return job
  }
  return {
    command,
    live,
    clock,
    listeners,
    async board(uid, page) {
      const week = weekStart(clock())
      return boardPage(await store.scores(week), week, uid, page)
    },
    forget(uid) {
      if (!live.get(uid)?.due) live.delete(uid)
    },
    stop() {
      for (const timer of timing.values()) clearTimeout(timer)
      timing.clear()
    },
  }
}
