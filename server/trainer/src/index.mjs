import { league } from './game.mjs'
import { gameStore } from './game-store.mjs'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import { service } from './auth.mjs'
import { connectionOptions, openAccounts } from './store.mjs'

function readSetting(name) {
  const file = process.env[name]
  if (!file) throw Error('Missing ' + name)
  return readFileSync(file, 'utf8').trim()
}
const secret = readSetting('TRAINER_WECHAT_SECRET_FILE')
if (!secret) throw Error('WeChat secret is empty')
const pool = mysql.createPool(
  connectionOptions(JSON.parse(readSetting('TRAINER_MYSQL_CONFIG'))),
)
const accounts = await openAccounts(pool)
const game = await league(gameStore(pool))
const locationKey = process.env.TRAINER_MAP_KEY_FILE
  ? readSetting('TRAINER_MAP_KEY_FILE')
  : undefined
const server = service({ accounts, secret, game, locationKey })
server.listen(Number(process.env.TRAINER_PORT || 4732), '127.0.0.1')
function shutdown() {
  server.disconnectLive()
  server.close(() => pool.end())
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
