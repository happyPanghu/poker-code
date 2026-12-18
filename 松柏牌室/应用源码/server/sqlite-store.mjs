import { DatabaseSync } from "node:sqlite";
import { styleQuery } from "./advisor.mjs";
import { join } from "node:path";
import { blank } from "./game.mjs";
import {paidReviewEvents,restorePaidViews} from "./restore-reviews.mjs";
import { seal, unseal } from "./secure-record.mjs";
import { collectHistory, historyInsert, historyPage, historyQuery, retainedHistory, retainedHoleCards } from "./player-history.mjs";

export function openSqlite(dir,key) {
  const db = new DatabaseSync(join(dir,"state.sqlite"));
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS game (id INTEGER PRIMARY KEY, body BLOB NOT NULL)");
  const put = db.prepare("INSERT OR REPLACE INTO game VALUES(1,?)");
  const row = db.prepare("SELECT body FROM game WHERE id=1").get();
  const initial = row ? unseal(key,row.body) : blank();
  db.exec(`CREATE TABLE IF NOT EXISTS ops_player_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, category TEXT NOT NULL,
    at_ms INTEGER NOT NULL, details TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_player_time ON ops_player_events(player_id,at_ms,seq);
    CREATE INDEX IF NOT EXISTS events_player_category ON ops_player_events(player_id,category,at_ms,seq);
    CREATE TABLE IF NOT EXISTS ops_migrations (name TEXT PRIMARY KEY)`);
  const append = db.prepare(historyInsert + "(?,?,?,?)");
  const erase = db.prepare("DELETE FROM ops_player_events WHERE player_id=?");
  function commit(write) {
    db.exec("BEGIN");
    try { write(); db.exec("COMMIT"); }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  for (const [name, read] of [["player-history",retainedHistory],["hole-cards",retainedHoleCards]]) {
    if (!db.prepare("SELECT 1 FROM ops_migrations WHERE name=?").get(name)) commit(() => {
      for (const event of read(initial,key)) append.run(...event);
      db.prepare("INSERT INTO ops_migrations VALUES (?)").run(name);
    });
  }
  if (!db.prepare("SELECT 1 FROM ops_migrations WHERE name='paid-hand-views'").get()) commit(() => {
    if (restorePaidViews(initial,db.prepare(paidReviewEvents).all()).size) put.run(seal(key,initial));
    db.prepare("INSERT INTO ops_migrations VALUES ('paid-hand-views')").run();
  });
  return {
    initial,
    styleRows(uid,cursor) {
      const {sql,params}=styleQuery(uid,cursor);
      return db.prepare(sql).all(...params);
    },
    history(uid, category, cursor) {
      const {sql, params} = historyQuery(uid, category, cursor);
      return historyPage(db.prepare(sql).all(...params), key, uid);
    },
    change(state,apply,timer=false) {
      // Retain the low-cost no-op clock checks of the SQLite practice service.
      const next = timer ? state : structuredClone(state);
      const events = [];
      try {
        const answer = collectHistory(events, key, () => apply(next));
        if (!timer || answer || events.length) commit(() => {
          put.run(seal(key,next));
          for (const event of events) (event.length === 1 ? erase : append).run(...event);
        });
        return {state:next,answer};
      } catch (error) {
        if (timer) {
          const saved = db.prepare("SELECT body FROM game WHERE id=1").get();
          for (const k of Object.keys(state)) delete state[k];
          Object.assign(state, saved ? unseal(key,saved.body) : blank());
        }
        throw error;
      }
    },
  };
}
