import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openSqlite } from "../server/sqlite-store.mjs";
import { seal } from "../server/secure-record.mjs";
import { compactHand } from "../server/room-report.mjs";
import { blank, credit } from "../server/game.mjs";
import { alias } from "../server/ops-data.mjs";

test("legacy hand copies import once, same-time pagination is stable and failed mutations leave no history", () => {
  const dir = mkdtempSync(join(tmpdir(),"poker-history-")), key = Buffer.alloc(32,9);
  try {
    const state = blank();
    const hand = {id:"room-1",endedAt:900,small:0,big:1,seats:[
      {uid:"a",contributed:15},{uid:"b",contributed:20}],
      holes:["SECRET"],actions:[{kind:"call",seat:0,street:"preflop",amount:5,allIn:true},
        {kind:"check",seat:1,at:898,street:"flop",amount:0}]};
    const privateCards = [{rank:13,suit:"D"},{rank:2,suit:"H"}];
    state.users.a = {id:"a",pw:"HASH",balance:50,history:[{...hand,holes:[privateCards,[]]}],ledger:Array.from({length:54},(_,i)=>
      ({kind:"welcome",at:100,amount:i,balance:i,ref:"private-reference"}))};
    state.users.b = {id:"b",bot:true,history:[],ledger:[]};
    state.rooms.room = {id:"room",archive:[compactHand(hand)]};
    const old = new DatabaseSync(join(dir,"state.sqlite"));
    old.exec("CREATE TABLE game (id INTEGER PRIMARY KEY, body BLOB NOT NULL)");
    old.prepare("INSERT INTO game VALUES(1,?)").run(seal(key,state)); old.close();
    const store = openSqlite(dir,key);
    const history = () => store.history("a","hand",null);
    assert.deepEqual(history().events.map(e=>[e.kind,e.at,e.settlementTime,e.room]),
      [["holeCards",900,true,alias("room")],["call",900,true,alias("room")],["small",900,true,alias("room")]]);
    assert.deepEqual(history().events[0].cards, privateCards);
    const saved = new DatabaseSync(join(dir,"state.sqlite"));
    const raw = saved.prepare("SELECT details FROM ops_player_events WHERE details LIKE '%sealedCards%'").all();
    assert.equal(raw.length,1);
    assert.doesNotMatch(raw[0].details,/rank|suit/);
    saved.close();
    assert.equal(store.history("b","hand",null).events.length,2);
    assert.doesNotMatch(JSON.stringify(history()),/SECRET|HASH|private-reference/);
    const first = store.history("a","wallet",null);
    assert.equal(first.events.length,50);
    assert.throws(() => store.change(store.initial,s => { credit(s.users.a,3,"practice-credit","x"); throw Error(); }));
    store.change(store.initial,s => { credit(s.users.a,8,"practice-credit","x"); return true; });
    const rest = store.history("a","wallet",first.next.split(".").map(Number));
    assert.deepEqual([...first.events,...rest.events].map(e=>e.amount), Array.from({length:54},(_,i)=>53-i));
    assert.equal(rest.next,null);
    const reopened = openSqlite(dir,key);
    assert.deepEqual(reopened.history("a","hand",null),history());
    const wallet = reopened.history("a","wallet",null);
    assert.equal(wallet.events[0].amount,8);
    assert.ok(!wallet.events.some(e => e.kind === "practice-credit" && e.amount === 3));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
