// Each accepted action and its optional settlement commit together. The
// revision guard also prevents a stale process from rewriting newer scores.
export function gameStore(pool) {
  return {
    async active() {
      const [rows] = await pool.query(
        'SELECT trainer_uid,payload FROM trainer_players WHERE playing=1',
      )
      return rows.map((r) => [r.trainer_uid, r.payload])
    },
    async read(uid) {
      const [[row]] = await pool.execute(
        'SELECT payload FROM trainer_players WHERE trainer_uid=?',
        [uid],
      )
      return row?.payload
    },
    async scores(week) {
      const [rows] = await pool.execute(
        'SELECT trainer_uid AS uid,nickname AS name,province,hands,net,reached FROM trainer_weekly WHERE week_start=? AND visible=1',
        [week],
      )
      return rows
    },
    async commit(uid, p, score, settlement) {
      const c = await pool.getConnection()
      try {
        await c.beginTransaction()
        const values = [p.version, Number(p.due > 0), JSON.stringify(p), uid]
        if (p.version === 1)
          await c.execute(
            'INSERT INTO trainer_players (revision,playing,payload,trainer_uid) VALUES(?,?,?,?)',
            values,
          )
        else {
          const [r] = await c.execute(
            'UPDATE trainer_players SET revision=?,playing=?,payload=? WHERE trainer_uid=? AND revision=?',
            [...values, p.version - 1],
          )
          if (r.affectedRows !== 1) throw Error('Concurrent update')
        }
        if (score) {
          const { week, joined, name, province, hands, net, reached, consent } =
            score
          await c.execute(
            'INSERT INTO trainer_weekly (week_start,trainer_uid,visible,nickname,province,hands,net,reached,consent_at) VALUES (?,?,?,?,?,?,?,?,?) AS fresh ON DUPLICATE KEY UPDATE visible=fresh.visible,nickname=fresh.nickname,province=fresh.province,hands=fresh.hands,net=fresh.net,reached=fresh.reached,consent_at=fresh.consent_at',
            [
              week,
              uid,
              Number(joined),
              name,
              province,
              hands,
              net,
              reached,
              consent,
            ],
          )
        }
        if (settlement) {
          const { session: s, room } = p
          await c.execute(
            'INSERT INTO trainer_results (trainer_uid,hand_id,room_code,tier,rank_week,net,settled_at) VALUES (?,?,?,?,?,?,?)',
            [
              uid,
              s.id,
              room,
              s.settings.level,
              s.settings.ranked ? p.week : null,
              settlement.net,
              s.endedAt,
            ],
          )
        }
        await c.commit()
      } catch (e) {
        await c.rollback()
        throw e
      } finally {
        c.release()
      }
    },
  }
}
