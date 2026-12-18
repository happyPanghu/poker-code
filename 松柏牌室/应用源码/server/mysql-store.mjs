import {compactHand,readHand} from './room-report.mjs';
import { styleQuery } from "./advisor.mjs";
import {paidReviewEvents,restorePaidViews} from "./restore-reviews.mjs";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { Immer, enablePatches } from "immer";
import { blank } from "./game.mjs";
import { seal, unseal } from "./secure-record.mjs";

import {outcomes} from "./ops-data.mjs";
import {collectHistory, historyInsert, historyPage, historyQuery, retainedHistory, retainedHoleCards} from "./player-history.mjs";

enablePatches();
const drafts = new Immer({ autoFreeze: false });

export async function openMysql(configFile, key) {
  const config = JSON.parse(readFileSync(configFile, "utf8"));
  const db = await mysql.createConnection({ ...config, charset: "utf8mb4" });
  // Each instance owns one in-memory game engine. Losing its writer lock requires a reload.
  db.on("error", (error) => {
    if (error.fatal) {
      console.error("MySQL connection lost; restart the room service to recover committed state.");
      process.exit(1);
    }
  });
  try {
    const [[lock]] = await db.query("SELECT GET_LOCK(SHA2(CONCAT('poker:',DATABASE()),256),0) AS acquired");
    if (lock.acquired !== 1) throw Error("This MySQL database already has a room service.");
    const ddl = readFileSync(new URL("./mysql-schema.sql", import.meta.url), "utf8");
    for (const sql of ddl.split(";").map(x => x.trim()).filter(Boolean)) await db.query(sql);
    const initial = await loadState(db,key);
    for (const [name, read] of [["player-history",retainedHistory],["hole-cards",retainedHoleCards]]) {
      const [migrated] = await db.execute("SELECT 1 FROM ops_migrations WHERE name=?",[name]);
      if (migrated.length) continue;
      await db.beginTransaction();
      try {
        await saveEvents(db, read(initial,key));
        await db.execute("INSERT INTO ops_migrations VALUES (?)",[name]);
        await db.commit();
      } catch (error) { await db.rollback(); throw error; }
    }
    const [restored] = await db.query("SELECT 1 FROM ops_migrations WHERE name='paid-hand-views'");
    if (!restored.length) {
      await db.beginTransaction();
      try {
        const [events] = await db.query(paidReviewEvents);
        for (const user of restorePaidViews(initial,events)) await savePlayer(db,key,user,user);
        await db.query("INSERT INTO ops_migrations VALUES ('paid-hand-views')");
        await db.commit();
      } catch (error) { await db.rollback(); throw error; }
    }
    const archived = new Map();
    for (const u of Object.values(initial.users)) for (const h of u.history) archived.set(h.id,h);
    for (const r of Object.values(initial.rooms)) for (const h of r.archive??[]) archived.set(h.id,h);
    const candidates=[...archived.keys()];
    for(let i=0;i<candidates.length;i+=250){
      const ids=candidates.slice(i,i+250);
      const [rows]=await db.query("SELECT DISTINCT hand_id FROM ops_hand_scores WHERE hand_id IN (?)",[ids]);
      const known=new Set(rows.map(r=>r.hand_id));
      for(const id of ids) if(!known.has(id)) await saveScore(db,archived.get(id),initial.users);
    }
    return {
      initial,
      async styleRows(uid,cursor) {
        const {sql,params}=styleQuery(uid,cursor);
        return (await db.execute(sql,params))[0];
      },
      async history(uid, category, cursor) {
        const {sql, params} = historyQuery(uid, category, cursor);
        return historyPage((await db.execute(sql, params))[0], key, uid);
      },
      async change(state, apply) {
        let answer;
        const events = [];
        const [next, patches] = drafts.produceWithPatches(state, draft => {
          // A reply includes references into the draft. Materialize it before the draft expires.
          answer = JSON.parse(JSON.stringify(collectHistory(events, key, () => apply(draft))));
        });
        if (patches.length || events.length) await persist(db,key,state,next,patches,events);
        return { state:next, answer };
      },
    };
  } catch (error) {
    await db.end();
    throw error;
  }
}

async function loadState(db,key) {
  const state = blank();
  const rows = async sql => (await db.query(sql))[0];
  for (const r of await rows("SELECT * FROM players ORDER BY created_seq")) {
    state.users[r.player_id] = { ...unseal(key,r.private_data,"player:"+r.player_id),
      id:r.player_id, name:r.nickname, balance:r.wallet_balance, member:!!r.is_member, ledger:[],history:[] };
  }
  for (const r of await rows("SELECT * FROM rooms ORDER BY created_seq")) {
    state.rooms[r.room_id] = { ...unseal(key,r.private_data,"room:"+r.room_id),
      id:r.room_id,code:r.invite_code,title:r.title,status:r.status,number:r.hand_no,version:r.version };
  }
  for (const r of await rows("SELECT * FROM wallet_entries ORDER BY player_id,entry_no")) {
    state.users[r.player_id].ledger.push({kind:r.kind,ref:r.ref_id,amount:r.amount,balance:r.balance_after,at:r.at_ms});
  }
  let cursor=Number.MAX_SAFE_INTEGER;
  for(;;){
    const [page]=await db.execute("SELECT * FROM hand_records WHERE seq<? ORDER BY seq DESC LIMIT 256",[cursor]);
    if(!page.length)break;
    for(const r of page){
      const room=r.audience==="room"?state.rooms[r.owner_id]:null;
      const list=room?(room.archive??=[]):state.users[r.owner_id].history;
      const hand=unseal(key,r.private_data,[r.audience,r.owner_id,r.hand_id].join(":"));
      list.push(room?.testBatch ? compactHand(hand) : hand);
    }
    cursor=page.at(-1).seq;
  }
  for (const r of await rows("SELECT * FROM login_sessions"))
    state.sessions[r.token_hash] = {uid:r.player_id,until:r.expires_ms};
  for (const r of await rows("SELECT * FROM command_receipts"))
    state.receipts[r.receipt_id] = r.at_ms;
  for (const r of await rows("SELECT * FROM player_reports ORDER BY seq_no"))
    state.reports.push({ ...unseal(key,r.private_data,"report:"+r.report_id),id:r.report_id,uid:r.player_id,at:r.at_ms });
  return state;
}

async function upsert(db, table, fields, values) {
  // Table/column names come only from the fixed schema calls below.
  const update = fields.slice(1).map(name => name + "=incoming." + name).join(",");
  await db.execute("INSERT INTO " + table + "(" + fields.join(",") + ") VALUES (" +
    fields.map(()=>"?").join(",") + ") AS incoming ON DUPLICATE KEY UPDATE " + update,values);
}

async function saveHands(db,key,audience,owner,before=[],after=[]) {
  if (before === after) return;
  const keep = new Set(after.map(h => h.id));
  const existing = new Set(before.map(h => h.id));
  for (const hand of before) if (!keep.has(hand.id))
    await db.execute("DELETE FROM hand_records WHERE audience=? AND owner_id=? AND hand_id=?",[audience,owner,hand.id]);
  // Completed records are immutable. Insert oldest first for a stable newest-first replay.
  for (const hand of [...after].reverse()) if (!existing.has(hand.id))
    await db.execute("INSERT INTO hand_records (audience,owner_id,hand_id,private_data) VALUES (?,?,?,?)",
      [audience,owner,hand.id,seal(key,readHand(hand),[audience,owner,hand.id].join(":"))]);
}

async function savePlayer(db,key,old,user) {
  const {id,name,balance,member,history,ledger,...privateFields} = user;
  await upsert(db,"players",["player_id","nickname","wallet_balance","is_member","private_data"],
    [id,name,balance,!!member,seal(key,privateFields,"player:"+id)]);
  const count = old?.ledger.length ?? 0;
  // The engine appends ledger entries; account deletion clears them.
  if (ledger.length < count)
    await db.execute("DELETE FROM wallet_entries WHERE player_id=? AND entry_no>=?",[id,ledger.length]);
  for (let i=count;i<ledger.length;i++) {
    const entry=ledger[i];
    await db.execute("INSERT INTO wallet_entries (player_id,entry_no,kind,ref_id,amount,balance_after,at_ms) VALUES (?,?,?,?,?,?,?)",
      [id,i,entry.kind,entry.ref,entry.amount,entry.balance,entry.at]);
  }
  await saveHands(db,key,"player",id,old?.history,history);
}

async function saveScore(db,hand,users) {
  hand=readHand(hand);
  if (!hand.endedAt || !hand.seats.every(s=>s.uid && Number.isFinite(s.contributed))) return;
  await db.query("INSERT IGNORE INTO ops_hand_scores (hand_id,day_key,player_key,bot,net,won) VALUES ?",[outcomes(hand,users)]);
}
async function saveRoom(db,key,old,room,users) {
  const {id,code,title,status,number,version,archive,...privateFields}=room;
  await upsert(db,"rooms",["room_id","invite_code","title","status","hand_no","version","private_data"],
    [id,code,title,status,number,version,seal(key,privateFields,"room:"+id)]);
  if (archive?.[0] && archive[0].id !== old?.archive?.[0]?.id) await saveScore(db,archive[0],users);
  await saveHands(db,key,"room",id,old?.archive,archive);
}

async function saveEvents(db, events) {
  let batch = [];
  for (const event of events) {
    if (event.length === 1) {
      if (batch.length) await db.query(historyInsert + "?", [batch]);
      batch = [];
      await db.execute("DELETE FROM ops_player_events WHERE player_id=?", event);
    } else {
      batch.push(event);
      if (batch.length === 500) { await db.query(historyInsert + "?", [batch]); batch = []; }
    }
  }
  if (batch.length) await db.query(historyInsert + "?", [batch]);
}

async function persist(db,key,before,after,patches,events) {
  const changed = new Map();
  for (const {path:[group,id]} of patches) {
    if (!changed.has(group)) changed.set(group,new Set());
    changed.get(group).add(id);
  }
  await db.beginTransaction();
  try {
    await saveEvents(db, events);
    for (const id of changed.get("users") ?? []) await savePlayer(db,key,before.users[id],after.users[id]);
    for (const id of changed.get("rooms") ?? []) await saveRoom(db,key,before.rooms[id],after.rooms[id],after.users);
    for (const id of changed.get("sessions") ?? []) {
      const session=after.sessions[id];
      if (session) await upsert(db,"login_sessions",["token_hash","player_id","expires_ms"],[id,session.uid,session.until]);
      else await db.execute("DELETE FROM login_sessions WHERE token_hash=?",[id]);
    }
    for (const id of changed.get("receipts") ?? [])
      await upsert(db,"command_receipts",["receipt_id","at_ms"],[id,after.receipts[id]]);
    for (const index of changed.get("reports") ?? []) {
      const {id,uid,at,...details} = after.reports[index];
      await upsert(db,"player_reports",["report_id","seq_no","player_id","at_ms","private_data"],
        [id,index,uid,at,seal(key,details,"report:"+id)]);
    }
    await db.commit();
  } catch(error) {
    await db.rollback();
    throw error;
  }
}
