import { createLive } from './live.mjs'
import { GameError } from './game.mjs'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

export const APPID = 'wx28e6cff609d5b944'
const hash = (token) => createHash('sha256').update(token).digest()
const prefix = '/trainer/v1/auth/'
const ttl = 2 * 3600 * 1000
class Failure extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
async function exchange(code, secret, request) {
  const url = new URL('https://api.weixin.qq.com/sns/jscode2session')
  url.search = new URLSearchParams({
    appid: APPID,
    secret,
    js_code: code,
    grant_type: 'authorization_code',
  })
  let reply
  try {
    const response = await request(url, {
      signal: AbortSignal.timeout(6000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error()
    reply = await response.json()
  } catch {
    throw new Failure(502, 'WECHAT_UNAVAILABLE')
  }
  if ([40029, 40163].includes(reply?.errcode))
    throw new Failure(401, 'CODE_EXPIRED')
  if (reply?.errcode === 45011) throw new Failure(429, 'BUSY')
  if (reply?.errcode === 40013 || reply?.errcode === 40125)
    throw new Failure(503, 'WECHAT_CONFIGURATION')
  if (
    reply?.errcode ||
    typeof reply?.openid !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(reply.openid)
  )
    throw new Failure(502, 'WECHAT_UNAVAILABLE')
  return reply.openid
}
async function readCode(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
    throw new Failure(415, 'JSON_REQUIRED')
  req.setEncoding('utf8')
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1024) throw new Failure(413, 'TOO_LARGE')
  }
  let data
  try {
    data = JSON.parse(body)
  } catch {
    throw new Failure(400, 'INVALID_CODE')
  }
  if (
    typeof data?.code !== 'string' ||
    !/^\S{1,256}$/.test(data.code) ||
    Object.keys(data).length !== 1
  )
    throw new Failure(400, 'INVALID_CODE')
  return data.code
}
export function service({
  accounts,
  secret,
  request = fetch,
  game,
  locationKey,
}) {
  if (!secret?.trim()) throw Error('Missing WeChat app secret')
  async function authenticate(req) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
      req.headers.authorization ?? '',
    )?.[1]
    if (!token) return {}
    const digest = hash(token)
    return { digest, account: await accounts.lookup(digest) }
  }
  const live = game && createLive(game, authenticate)
  const server = createServer(
    { requestTimeout: 12000, headersTimeout: 8000 },
    async (req, res) => {
      const send = (status, payload) => {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(JSON.stringify(payload))
      }
      try {
        if (req.method === 'POST' && req.url === prefix + 'wechat') {
          const openid = await exchange(await readCode(req), secret, request)
          const token = randomBytes(32).toString('base64url'),
            expiresAt = Date.now() + ttl
          const uid = await accounts.issue(
            APPID,
            openid,
            hash(token),
            expiresAt,
          )
          return send(200, { uid, token, expiresAt })
        }
        if (game && req.url?.startsWith('/trainer/v1/')) {
          const url = new URL(req.url, 'http://localhost')
          const page = Number(url.searchParams.get('page') ?? 0)
          if (!Number.isSafeInteger(page) || page < 0 || page > 100000)
            throw new Failure(400, 'INVALID')
          if (req.method === 'GET' && url.pathname === '/trainer/v1/rooms') {
            const level = url.searchParams.get('level')
            const rooms = live
              .rooms()
              .filter((r) => level == null || level === String(r.level))
            return send(200, {
              total: rooms.length,
              rows: rooms.slice(page * 20, page * 20 + 20),
            })
          }
          if (req.method === 'GET' && url.pathname === '/trainer/v1/board') {
            const { account } = await authenticate(req)
            return send(200, await game.board(account?.uid, page))
          }
          if (req.method === 'POST' && req.url === '/trainer/v1/game') {
            const { account } = await authenticate(req)
            if (!account) throw new Failure(401, 'UNAUTHORIZED')
            if (
              req.headers['content-type']?.split(';')[0] !== 'application/json'
            )
              throw new Failure(415, 'JSON_REQUIRED')
            req.setEncoding('utf8')
            let body = ''
            for await (const part of req) {
              body += part
              if (body.length > 4096) throw new Failure(413, 'TOO_LARGE')
            }
            let a
            try {
              a = JSON.parse(body)
            } catch {
              throw new Failure(400, 'INVALID')
            }
            if (typeof a?.op !== 'string' || a.op === 'tick')
              throw new Failure(400, 'INVALID')
            if (a.op === 'province') {
              if (
                !locationKey ||
                !Number.isFinite(a.lat) ||
                !Number.isFinite(a.lng) ||
                Math.abs(a.lat) > 90 ||
                Math.abs(a.lng) > 180
              )
                throw new Failure(400, 'LOCATION')
              const q = new URLSearchParams({
                location: [a.lat, a.lng].join(','),
                key: locationKey,
              })
              const response = await request(
                'https://apis.map.qq.com/ws/geocoder/v1/?' + q,
                { signal: AbortSignal.timeout(5000), redirect: 'error' },
              )
              const data = await response.json()
              const region = data.result?.address_component?.province
              if (data.status !== 0 || !region)
                throw new Failure(400, 'LOCATION')
              return send(200, { province: region })
            }
            return send(200, await game.command(account.uid, a.op, a))
          }
        }
        const lookup = req.method === 'GET' && req.url === prefix + 'me'
        const logout = req.method === 'POST' && req.url === prefix + 'logout'
        if (!lookup && !logout) return send(404, { error: 'NOT_FOUND' })
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
          req.headers.authorization ?? '',
        )?.[1]
        if (!token) throw new Failure(401, 'UNAUTHORIZED')
        if (logout) {
          await accounts.revoke(hash(token))
          live?.revoke(hash(token))
          return send(200, { ok: true })
        }
        const current = await accounts.lookup(hash(token))
        if (!current) throw new Failure(401, 'UNAUTHORIZED')
        return send(200, current)
      } catch (e) {
        if (e instanceof GameError) return send(409, { error: e.message })
        if (e instanceof Failure) return send(e.status, { error: e.message })
        send(503, { error: 'SERVICE_UNAVAILABLE' })
      }
    },
  )
  live?.attach(server)
  server.disconnectLive = () => live?.disconnect()
  return server
}
