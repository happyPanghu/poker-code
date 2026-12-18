import { randomUUID } from 'node:crypto'

export function connectionOptions(config) {
  if (
    config?.database !== 'poker_trainer' ||
    config.user !== 'trainer_auth' ||
    typeof config.host !== 'string' ||
    !config.host.trim() ||
    !Number.isInteger(config.port) ||
    config.port < 1 ||
    config.port > 65535 ||
    typeof config.password !== 'string' ||
    !config.password ||
    Object.keys(config).some(
      (k) =>
        !['host', 'port', 'database', 'user', 'password', 'ssl'].includes(k),
    )
  )
    throw Error(
      'Expected a dedicated poker_trainer database and trainer_auth account',
    )
  return { ...config, connectionLimit: 5, multipleStatements: false }
}

export async function openAccounts(pool) {
  const [[target]] = await pool.query(
    "SELECT DATABASE() AS db, SUBSTRING_INDEX(CURRENT_USER(), '@', 1) AS account",
  )
  if (target.db !== 'poker_trainer' || target.account !== 'trainer_auth')
    throw Error('Unexpected trainer database or account')
  // Check provisioning before listening. The runtime user cannot create tables.
  await pool.query(
    'SELECT trainer_uid FROM poker_trainer.trainer_identities LIMIT 0',
  )
  await pool.query('SELECT digest FROM poker_trainer.trainer_sessions LIMIT 0')
  return {
    async issue(appid, openid, digest, expiresAt) {
      await pool.execute(
        'INSERT INTO poker_trainer.trainer_identities (appid,openid,trainer_uid) VALUES (?,?,?) ON DUPLICATE KEY UPDATE trainer_uid=trainer_uid',
        [appid, openid, randomUUID()],
      )
      const [[identity]] = await pool.execute(
        'SELECT trainer_uid FROM poker_trainer.trainer_identities WHERE appid=? AND openid=?',
        [appid, openid],
      )
      await pool.execute(
        'DELETE FROM poker_trainer.trainer_sessions WHERE expires_at<=? LIMIT 50',
        [Date.now()],
      )
      await pool.execute(
        'INSERT INTO poker_trainer.trainer_sessions (digest,trainer_uid,expires_at) VALUES (?,?,?)',
        [digest, identity.trainer_uid, expiresAt],
      )
      return identity.trainer_uid
    },
    async lookup(digest) {
      const [[row]] = await pool.execute(
        'SELECT trainer_uid,expires_at FROM poker_trainer.trainer_sessions WHERE digest=? AND expires_at>?',
        [digest, Date.now()],
      )
      return row && { uid: row.trainer_uid, expiresAt: Number(row.expires_at) }
    },
    async revoke(digest) {
      await pool.execute(
        'DELETE FROM poker_trainer.trainer_sessions WHERE digest=?',
        [digest],
      )
    },
  }
}
