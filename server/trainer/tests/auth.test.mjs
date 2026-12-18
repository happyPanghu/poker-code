import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import mysql from 'mysql2/promise'
import { service, APPID } from '../src/auth.mjs'
import { connectionOptions, openAccounts } from '../src/store.mjs'
import { authenticate } from '../../../apps/trainer-mini/src/auth.ts'

async function fixture(t, accounts = {}) {
  let requests = 0
  const request = async (url, opts) => {
    requests++
    assert.equal(url.origin, 'https://api.weixin.qq.com')
    assert.equal(url.pathname, '/sns/jscode2session')
    assert.equal(url.searchParams.get('appid'), APPID)
    assert.equal(url.searchParams.get('secret'), 'server-only')
    assert.equal(opts.redirect, 'error')
    const code = url.searchParams.get('js_code')
    if (code === 'timeout') throw Error('secret not for response')
    if (code === 'expired') return Response.json({ errcode: 40029 })
    if (code === 'wrong-secret') return Response.json({ errcode: 40125 })
    return Response.json({
      openid: code === 'other' ? 'user_b' : 'user_a',
      session_key: 'private',
    })
  }
  const server = service({ accounts, request, secret: 'server-only' }).listen(
    0,
    '127.0.0.1',
  )
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const call = async (path, body, token) => {
    const r = await fetch(
      'http://127.0.0.1:' + server.address().port + '/trainer/v1/auth/' + path,
      {
        method: path === 'me' ? 'GET' : 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(body),
      },
    )
    const text = await r.text()
    assert.doesNotMatch(
      text,
      /private|user_a|user_b|server-only|session_key|secret/,
    )
    assert.equal(r.headers.get('cache-control'), 'no-store')
    return { statusCode: r.status, data: JSON.parse(text) }
  }
  return { call, requests: () => requests }
}
test('reject client-provided identities and malformed requests before contacting WeChat', async (t) => {
  const { call, requests } = await fixture(t)
  for (const body of [
    {},
    { code: 'x', openid: 'mine' },
    { code: 'a'.repeat(257) },
    { code: 123 },
  ])
    assert.equal((await call('wechat', body)).statusCode, 400)
  assert.equal((await call('me')).statusCode, 401)
  assert.equal(requests(), 0)
})
test('fail closed on provider or configuration errors without exposing secrets', async (t) => {
  const { call } = await fixture(t)
  for (const [code, status] of [
    ['expired', 401],
    ['timeout', 502],
    ['wrong-secret', 503],
  ])
    assert.equal((await call('wechat', { code })).statusCode, status)
  assert.throws(() => service({ secret: '' }))
})
test('client retries once with a fresh code and only accepts a verified identity', async (t) => {
  const uid = randomUUID()
  const { call } = await fixture(t, { issue: async () => uid })
  const codes = ['expired', 'valid']
  const who = await authenticate(async () => codes.shift(), call)
  assert.equal(who.uid, uid)
  assert.equal(codes.length, 0)
})
const config = {
  host: '127.0.0.1',
  port: Number(process.env.TEST_TRAINER_PORT || 3307),
  user: 'trainer_auth',
  password: process.env.MYSQL_PASSWORD || 'test-only',
  database: 'poker_trainer',
}
test('reject mismatched configuration before connecting', () => {
  for (const patch of [
    { database: 'friends_fixture' },
    { user: 'root' },
    { user: 'friends' },
    { uri: 'mysql://127.0.0.1/friends_fixture' },
    { host: '' },
    { port: undefined },
  ])
    assert.throws(() => connectionOptions({ ...config, ...patch }), /dedicated/)
})
test('a mismatched active connection stops at the first read-only check', async () => {
  for (const target of [
    { db: 'friends_fixture', account: 'trainer_auth' },
    { db: 'poker_trainer', account: 'root' },
  ]) {
    const calls = []
    await assert.rejects(
      openAccounts({
        async query(sql) {
          calls.push(sql)
          return [[target]]
        },
      }),
      /Unexpected trainer/,
    )
    assert.equal(calls.length, 1)
    assert.match(calls[0], /^SELECT DATABASE/)
  }
})
test(
  'trainer cannot read or write another product or create tables',
  { skip: !process.env.TEST_TRAINER_PORT },
  async (t) => {
    const pool = mysql.createPool(connectionOptions(config))
    t.after(() => pool.end())
    for (const sql of [
      'SELECT * FROM friends_fixture.users',
      'INSERT INTO friends_fixture.users VALUES (1)',
      'CREATE TABLE poker_trainer.unwanted (id INT)',
      'DELETE FROM poker_trainer.trainer_identities WHERE 1=0',
    ])
      await assert.rejects(pool.query(sql), {
        code: 'ER_TABLEACCESS_DENIED_ERROR',
      })
  },
)
test(
  'isolated MySQL login, concurrent identity creation, expiry and logout',
  { skip: !process.env.TEST_TRAINER_PORT },
  async (t) => {
    const pool = mysql.createPool(connectionOptions(config))
    t.after(() => pool.end())
    const store = await openAccounts(pool)
    const { call } = await fixture(t, store)
    const [a, b, c] = await Promise.all(
      ['first', 'second', 'other'].map((code) =>
        authenticate(async () => code, call),
      ),
    )
    assert.equal(a.uid, b.uid)
    assert.notEqual(a.uid, c.uid)
    assert.notEqual(a.token, b.token)
    const [[row]] = await pool.query(
      'SELECT COUNT(*) AS n FROM trainer_identities',
    )
    assert.equal(row.n, 2)
    assert.equal((await call('me', undefined, a.token)).data.uid, a.uid)
    assert.equal((await call('logout', {}, a.token)).statusCode, 200)
    assert.equal((await call('me', undefined, a.token)).statusCode, 401)
    assert.equal((await call('me', undefined, b.token)).statusCode, 200)
    const expired = Buffer.alloc(32, 3)
    await store.issue(APPID, 'user_a', expired, Date.now() - 1)
    assert.equal(await store.lookup(expired), undefined)
    assert.equal((await call('me', undefined, b.token)).statusCode, 200)
    assert.equal((await call('me', undefined, c.token)).data.uid, c.uid)
  },
)

test(
  'isolated MySQL stores a hand, weekly score and recovers after restart',
  { skip: !process.env.TEST_TRAINER_PORT },
  async (t) => {
    const { league } = await import('../src/game.mjs')
    const { gameStore } = await import('../src/game-store.mjs')
    const pool = mysql.createPool(connectionOptions(config))
    t.after(() => pool.end())
    const store = await openAccounts(pool)
    const id = await store.issue(
      APPID,
      'table_user',
      Buffer.alloc(32, 89),
      Date.now() + 60000,
    )
    const repository = gameStore(pool)
    const g = await league(repository, { timers: false })
    const profile = { name: '青松', bots: [0], level: 0 }
    const a = await g.command(id, 'start', { version: 0, ...profile })
    const b = await g.command(id, 'act', {
      hand: a.session.id,
      version: 1,
      revision: 0,
      action: { kind: 'fold' },
    })
    assert.equal(b.progress.stats[0].net, -1)
    const c = await g.command(id, 'join', {
      name: '青松',
      province: '北京',
      version: 2,
      week: b.week,
      consent: true,
    })
    assert.equal(c.entry.hands, 0)
    await g.command(id, 'start', { ...profile, version: 3, ranked: true })
    let now = Date.now()
    const restored = await league(repository, {
      timers: false,
      clock: () => now,
    })
    let v = await restored.command(id, 'sync', {})
    for (let i = 0; i < 32 && v.deadline; i++) {
      now = v.deadline + 1
      v = await restored.command(id, 'tick', {})
    }
    assert.equal(v.entry.hands, 1)
    const [row] = await repository.scores(b.week)
    assert.equal(row.hands, 1)
    assert.equal(row.net, v.entry.net)
    assert.equal(row.province, '北京')
    assert.equal(v.progress.stats[0].hands, 1)
  },
)
