import { WebSocketServer } from 'ws'
import { ownerView, watchView } from './game.mjs'

export function createLive(game, authenticate) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  })
  const groups = new Map()
  const send = (c, data) => {
    if (c.readyState === 1) {
      if (c.bufferedAmount > 256 * 1024) c.terminate()
      else c.send(JSON.stringify(data))
    }
  }
  function crowd(g) {
    const seen = new Map()
    for (const c of g.viewers) seen.set(c.uid, c)
    return [...seen.values()]
  }
  function audience(g) {
    const people = crowd(g)
    const list = people
      .slice(-50)
      .reverse()
      .map((c) => c.alias)
    for (const c of g.hosts)
      send(c, { type: 'people', list, count: people.length })
    for (const c of g.viewers)
      send(c, {
        type: 'people',
        list: [c.alias, ...list.filter((v) => v.id !== c.alias.id)].slice(
          0,
          50,
        ),
        count: people.length,
      })
  }
  function dismiss(g) {
    for (const c of g.viewers) {
      send(c, { type: 'ended' })
      c.close(1000, 'closed')
    }
    g.viewers.clear()
    g.cheers = {}
    audience(g)
  }
  function publish(uid, p) {
    const g = groups.get(uid)
    if (!g) {
      if (!p.due) game.forget(uid)
      return
    }
    if (g.room !== p.room || !p.public) dismiss(g)
    g.room = p.room
    for (const c of g.hosts)
      send(c, { type: 'owner', value: ownerView(p, game.clock()) })
    if (!p.public) return
    if (g.hand !== p.session.id) {
      g.hand = p.session.id
      g.cheers = {}
    }
    const value = watchView(p)
    for (const c of g.viewers) send(c, { type: 'table', value })
    if (!p.due) flush(g)
  }
  function flush(g) {
    if (!Object.keys(g.cheers).length) return
    const message = { type: 'reaction', counts: g.cheers }
    for (const c of [...g.hosts, ...g.viewers]) send(c, message)
    g.cheers = {}
  }
  function rooms() {
    const out = []
    for (const [id, g] of groups) {
      const p = game.live.get(id)
      if (!p?.public || !g.hosts.size || p.room !== g.room) continue
      out.push({
        room: p.room,
        ...p.profile,
        level: p.session.settings.level,
        bots: p.session.settings.bots.length,
        number: p.session.number,
        count: crowd(g).length,
        updated: p.updated,
      })
    }
    return out.sort((a, b) => b.count - a.count || b.updated - a.updated)
  }
  let serial = 0
  function subscribe(c, msg) {
    if (msg.type === 'host') {
      const p = game.live.get(c.uid)
      if (!p || p.room !== msg.room) {
        send(c, { type: 'sync' })
        return
      }
      let g = groups.get(c.uid)
      if (!g) {
        g = {
          uid: c.uid,
          room: p.room,
          hosts: new Set(),
          viewers: new Set(),
          last: new Map(),
          cheers: {},
          hand: p.session.id,
        }
        groups.set(c.uid, g)
      }
      c.group = g
      g.hosts.add(c)
      send(c, { type: 'owner', value: ownerView(p, game.clock()) })
      audience(g)
    } else if (msg.type === 'watch') {
      const g = [...groups.values()].find((g) => g.room === msg.room)
      const p = g && game.live.get(g.uid)
      if (
        !g ||
        !p?.public ||
        g.uid === c.uid ||
        !g.hosts.size ||
        p.room !== msg.room
      ) {
        send(c, { type: 'ended' })
        return c.close()
      }
      const peer = crowd(g).find((v) => v.uid === c.uid)
      const id = ++serial
      c.alias = peer?.alias ?? {
        id,
        avatar: (id % 8) + 1,
        name: '牌友' + String(id % 10000).padStart(4, '0'),
      }
      c.group = g
      g.viewers.add(c)
      send(c, { type: 'table', value: watchView(p) })
      audience(g)
    } else c.close(1008)
  }
  function receive(c, text) {
    const msg = JSON.parse(text)
    if (!c.group) return subscribe(c, msg)
    const g = c.group
    const p = game.live.get(g.uid)
    if (
      msg.type !== 'cheer' ||
      ![0, 1, 2].includes(msg.id) ||
      !g.viewers.has(c) ||
      !p?.public
    )
      return
    const now = game.clock()
    if (now - (g.last.get(c.uid) ?? -Infinity) < 3000) return
    g.last.set(c.uid, now)
    g.cheers[msg.id] = (g.cheers[msg.id] || 0) + 1
    if (!p.due) flush(g)
  }
  wss.on('connection', (c, account, digest) => {
    c.uid = account.uid
    c.digest = digest
    c.expires = account.expiresAt
    c.alive = true
    c.on('error', () => c.terminate())
    c.on('pong', () => {
      c.alive = true
    })
    c.on('message', (raw) => {
      try {
        receive(c, raw)
      } catch {
        c.close(1008)
      }
    })
    c.on('close', () => {
      const g = c.group
      if (!g) return
      g.hosts.delete(c)
      g.viewers.delete(c)
      if (!g.hosts.size && groups.get(g.uid) === g) {
        groups.delete(g.uid)
        dismiss(g)
        game.forget(g.uid)
      } else audience(g)
    })
  })
  const heartbeat = setInterval(() => {
    for (const c of wss.clients) {
      if (!c.alive || !c.group || Date.now() >= c.expires) c.terminate()
      else {
        c.alive = false
        c.ping()
      }
    }
    for (const g of groups.values())
      for (const [uid, ts] of g.last)
        if (game.clock() - ts > 3000) g.last.delete(uid)
  }, 20000).unref()
  game.listeners.add(publish)
  return {
    rooms,
    revoke(digest) {
      for (const c of wss.clients) if (c.digest.equals(digest)) c.terminate()
    },
    attach(server) {
      server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => socket.destroy())
        try {
          if (req.url !== '/trainer/v1/live') return socket.destroy()
          const { account, digest } = await authenticate(req)
          if (!account || socket.destroyed) return socket.destroy()
          wss.handleUpgrade(req, socket, head, (c) =>
            wss.emit('connection', c, account, digest),
          )
        } catch {
          socket.destroy()
        }
      })
      server.once('close', () => {
        clearInterval(heartbeat)
        game.listeners.delete(publish)
        game.stop()
        wss.close()
      })
    },
    disconnect() {
      for (const c of wss.clients) c.terminate()
    },
  }
}
