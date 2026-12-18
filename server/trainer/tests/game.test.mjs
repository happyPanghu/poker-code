import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { WebSocket } from 'ws'
import { league, watchView, boardPage } from '../src/game.mjs'
import { service } from '../src/auth.mjs'
import { weekMs, weekStart } from '../../../apps/trainer-mini/src/league.ts'

function memory() {
  const players = new Map(),
    scores = new Map(),
    settled = []
  return {
    players,
    settled,
    active: () => [...players].filter(([, p]) => p.due),
    read: (uid) => players.get(uid),
    scores: (week) =>
      [...scores.values()].filter((s) => s.week === week && s.joined),
    commit(uid, p, score, result) {
      players.set(uid, p)
      if (score) scores.set(score.week + uid, { ...score, uid })
      if (result) settled.push(result.net)
    },
  }
}
const start = { name: '晚风', bots: [0], level: 0, public: true, version: 0 }
const action = (v, kind = 'fold') => ({
  version: v.version,
  hand: v.session.id,
  revision: v.session.table.revision,
  action: { kind },
})
test('server rejects tier jumps, client scores, double clicks and expired actions; restores pending AI hands', async () => {
  const db = memory()
  let now = Date.now()
  const init = () => league(db, { clock: () => now, timers: false })
  let game = await init()
  const command = (op, a) => game.command('A', op, a)
  await assert.rejects(command('start', { ...start, level: 1 }), /LOCKED/)
  const v = await command('start', { ...start, stack: 999999, net: 99 })
  assert.equal(v.session.table.seats[0].stack, 99)
  assert.equal(v.session.table.deck.length, 0)
  assert.deepEqual(v.session.table.seats[1].hole, [])
  const results = await Promise.allSettled([
    command('act', action(v)),
    command('act', action(v)),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.deepEqual(db.settled, [-1])
  const done = await command('sync', {})
  assert.equal(done.progress.stats[0].net, -1)
  assert.equal(done.session.remaining.length, 5)
  const publicView = watchView(db.players.get('A')).session
  assert.ok(publicView.table.seats.every((p) => p.hole.length === 0))
  assert.ok(
    !publicView.remaining && !publicView.reads && !publicView.moves.length,
  )
  let next = await command('again', {
    hand: v.session.id,
    version: done.version,
  })
  assert.equal(next.session.number, 2)
  game = await init()
  assert.equal((await command('sync', {})).session.id, next.session.id)
  await assert.rejects(
    command('start', { ...start, version: next.version }),
    /ACTIVE/,
  )
  for (let i = 0; i < 24 && next.deadline; i++) {
    now = next.deadline + 1
    await assert.rejects(command('act', action(next)), /STALE/)
    next = await command('tick', {})
  }
  assert.equal(next.progress.stats[0].hands, 2)
  assert.equal(db.settled.length, 2)
})
test('private play requires no public identity and never defaults to open', async () => {
  const game = await league(memory(), { timers: false })
  const first = await game.command('private', 'start', {
    version: 0,
    level: 0,
    bots: [0],
    reveal: false,
    runout: false,
  })
  assert.equal(first.public, false)
  assert.equal(first.session.settings.reveal, false)
  assert.equal(first.session.settings.runout, false)
  await assert.rejects(
    game.command('private', 'privacy', {
      version: 1,
      hand: first.session.id,
      public: true,
      name: '',
    }),
    /NAME/,
  )
})
test('weekly challenge is separate, fixed and cannot be reset by withdrawal or crossing weeks', async () => {
  let now = weekStart(Date.now()) + weekMs - 100
  const db = memory()
  const game = await league(db, { clock: () => now, timers: false })
  const cmd = (op, a) => game.command('A', op, a)
  const join = {
    name: '阿栗',
    province: '北京',
    week: weekStart(now),
    consent: true,
  }
  await assert.rejects(
    cmd('join', { ...join, consent: false, version: 0 }),
    /INVALID/,
  )
  let v = await cmd('join', { ...join, version: 0 })
  v = await cmd('start', { ...start, ranked: true, version: v.version })
  assert.equal(v.public, false)
  assert.deepEqual(v.session.settings.bots, [0, 1, 2])
  assert.equal(v.session.settings.level, 0)
  now += 200
  for (let i = 0; i < 25 && v.deadline; i++) {
    if (v.session.table.actor === 0) v = await cmd('act', action(v))
    else {
      now = v.deadline
      v = await cmd('tick', {})
    }
  }
  assert.equal(v.progress.stats[0].hands, 0)
  assert.equal(v.entry, undefined)
  assert.equal((await db.scores(join.week))[0].hands, 1)
  await assert.rejects(cmd('again', { ...action(v) }), /JOIN/)
  join.week = weekStart(now)
  v = await cmd('join', { ...join, version: v.version })
  db.players.get('A').weeks[join.week].hands = 100
  v = await cmd('withdraw', { version: v.version, week: join.week })
  assert.equal(db.scores(join.week).length, 0)
  v = await cmd('join', { ...join, version: v.version })
  assert.equal(v.entry.hands, 100)
  await assert.rejects(
    cmd('start', { ...start, ranked: true, version: v.version }),
    /LIMIT/,
  )
})
test('500 public slots, ranked tail, threshold and deterministic ties without leaking user ids', () => {
  const data = Array.from({ length: 510 }, (_, i) => ({
    uid: String(i),
    hands: 20,
    net: 50,
    reached: i,
    name: '小松',
    province: '',
  }))
  data.unshift({ uid: 'new', hands: 19, net: 5000 })
  const result = boardPage(data, 1, '509', 9)
  assert.equal(result.rank, 510)
  assert.equal(result.rows.at(-1).rank, 500)
  assert.equal(result.cut, 50)
  assert.ok(!JSON.stringify(result).includes('uid'))
  assert.equal(boardPage(data, 1, '509', 10).rows.length, 0)
})
test(
  'HTTP + sockets: owner, two viewer devices, no hole leakage, reactions, revoke and privacy',
  { timeout: 9000 },
  async (t) => {
    const tokens = {}
    for (const id of ['owner', 'viewer', 'device']) {
      const token = randomBytes(32).toString('base64url')
      tokens[id] = token
    }
    const digest = (v) => createHash('sha256').update(v).digest()
    const accounts = {
      lookup(key) {
        const id = Object.keys(tokens).find((i) =>
          digest(tokens[i]).equals(key),
        )
        if (id)
          return {
            uid: id === 'device' ? 'viewer' : id,
            expiresAt: Date.now() + 60000,
          }
      },
      revoke(key) {
        for (const id in tokens)
          if (digest(tokens[id]).equals(key)) delete tokens[id]
      },
    }
    const db = memory(),
      game = await league(db, { timers: false })
    const server = service({
      accounts,
      game,
      secret: 'fixture',
      locationKey: 'fixture',
      request: async () =>
        Response.json({
          status: 0,
          result: { address_component: { province: '北京市' } },
        }),
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
      server.disconnectLive()
      server.close()
    })
    const base = 'http://127.0.0.1:' + server.address().port + '/trainer/v1/'
    async function api(id, data, path = 'game') {
      const r = await fetch(base + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer ' + tokens[id],
          'content-type': 'application/json',
        },
        body: data && JSON.stringify(data),
      })
      return r.json()
    }
    const view = await api('owner', { op: 'start', ...start })
    assert.equal(
      (await api('owner', { op: 'province', lat: 39, lng: 116 })).province,
      '北京市',
    )
    assert.equal((await api('viewer', { op: 'tick' })).error, 'INVALID')
    assert.equal(
      (await api('viewer', { op: 'act', ...action(view) })).error,
      'STALE',
    )
    async function open(id, type) {
      const socket = new WebSocket(base.replace('http:', 'ws:') + 'live', {
        headers: { authorization: 'Bearer ' + tokens[id] },
      })
      const queue = []
      socket.on('message', (m) => queue.push(JSON.parse(m)))
      await once(socket, 'open')
      socket.send(JSON.stringify({ type, room: view.room }))
      return {
        socket,
        async take(type, fn = () => true) {
          for (let i = 0; i < 120; i++) {
            const index = queue.findIndex((m) => m.type === type && fn(m))
            if (index !== -1) return queue.splice(index, 1)[0]
            await new Promise((r) => setTimeout(r, 10))
          }
          throw Error('missing ' + type)
        },
      }
    }
    const host = await open('owner', 'host')
    await host.take('owner')
    const observer = await open('viewer', 'watch')
    const snap = (await observer.take('table')).value
    assert.ok(snap.session.table.seats.every((s) => s.hole.length === 0))
    assert.deepEqual(snap.session.table.deck, [])
    const other = await open('device', 'watch')
    await other.take('table')
    const rooms = await api('guest', undefined, 'rooms?page=0')
    assert.equal(rooms.rows[0].count, 1)
    assert.equal(rooms.rows[0].name, start.name)
    assert.equal(rooms.total, 1)
    assert.ok(!JSON.stringify(rooms).includes('uid'))
    observer.socket.send(JSON.stringify({ type: 'cheer', id: 1 }))
    observer.socket.send(JSON.stringify({ type: 'cheer', id: 1 }))
    await api('viewer', {}, 'auth/logout')
    await api('owner', { op: 'act', ...action(view) })
    const result = await other.take('table')
    assert.ok(
      result.value.session.table.seats.every((p) => p.hole.length === 0),
    )
    assert.deepEqual((await host.take('reaction')).counts, { 1: 1 })
    await api('owner', {
      op: 'privacy',
      version: 2,
      hand: view.session.id,
      public: false,
    })
    await other.take('ended')
    assert.equal((await api('guest', undefined, 'rooms')).total, 0)
    const reopened = await api('owner', {
      op: 'privacy',
      version: 3,
      hand: view.session.id,
      public: true,
      name: '晚风',
    })
    assert.notEqual(reopened.room, view.room)
    const stale = await open('device', 'watch')
    await stale.take('ended')
  },
)
