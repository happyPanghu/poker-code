import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { connect } from "./wire.mjs";

const configFile=process.env.POKER_TEST_MYSQL_CONFIG;

async function start(dir) {
  const child=spawn(process.execPath,["server/index.mjs"],{env:{
    ...process.env,POKER_MYSQL_CONFIG:configFile,POKER_DATA:dir,POKER_NO_ENV:"1",POKER_HOST:"127.0.0.1",POKER_PORT:"0",
    POKER_TLS_CERT:"",POKER_TLS_KEY:"",
  },stdio:["ignore","pipe","pipe"]});
  let diagnostic="";
  child.stderr.on("data",chunk=>{diagnostic+=chunk;});
  const config=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>child.kill(),20000);
    child.once("exit",()=>{clearTimeout(timer);reject(Error(diagnostic||"service exited"));});
    child.stdout.on("data",chunk=>{
      const match=String(chunk).match(/127\.0\.0\.1:(\d+) \| public key (\S+)/);
      if(match){clearTimeout(timer);resolve({url:"ws://127.0.0.1:"+match[1]+"/table",key:match[2]});}
    });
  });
  return {...config,async stop(){const exit=once(child,"exit");child.kill();await exit;}};
}

test("MySQL commits chips and hands atomically and restores a live room after restart",{skip:!configFile},async()=>{
  const mysql=createRequire(new URL("../server/package.json",import.meta.url))("mysql2/promise");
  const config=JSON.parse(await readFile(configFile,"utf8"));
  assert.match(config.database,/^poker_test_/);
  const db=await mysql.createConnection(config);
  const dir=resolve(configFile + ".keys");
  await mkdir(dir,{recursive:true,mode:0o700});
  const names=["Alpha","Beta"].map(n=>n+randomBytes(4).toString("hex"));
  const password=randomBytes(12).toString("hex");
  let server, clients=[];
  try {
    server=await start(dir);
    for(const name of names){
      const wire=await connect(server.url,server.key);
      clients.push(wire);
      await wire.call("register",{name,password});await wire.call("activate");
      await wire.call("refillBeans",{amount:7});
    }
    const [a,b]=clients;
    const room=(await a.call("create",{title:"MySQL 验收",capacity:2,seconds:30,hours:1,buy:500})).me.room;
    const ref={room:room.id};
    await b.call("join",{code:room.code,buy:500});
    let first;
    for (let attempt = 0; attempt < 30; attempt++) {
      first = (await a.call("sync")).me.room;
      if (first.status === "playing") break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(first.status, "playing");
    const uids = await Promise.all(clients.map(async (c) => (await c.call("sync")).me.id));
    const actor = uids.indexOf(first.hand.seats[first.hand.actor].id);
    const own=(await clients[actor].call("sync")).me.room;
    const id=randomBytes(12).toString("hex");
    const args={...ref,version:own.version,action:{kind:"raise",to:own.hand.legal.max}};
    await clients[actor].call("act",args,id);
    assert.equal((await clients[actor].call("act",args,id)).repeated,true);
    for(const wire of clients) wire.close();
    clients=[];await server.stop();server=null;
    server=await start(dir);
    for(const name of names){
      const wire=await connect(server.url,server.key);clients.push(wire);
      const me=(await wire.call("login",{name,password})).me;
      assert.equal(me.room.id,room.id);assert.equal(me.balance,9500);assert.equal(me.beans,7);
      assert.equal(me.room.hand.seats[me.room.hand.pos].hole.length,2);
      assert.equal(me.room.hand.seats[1-me.room.hand.pos].hole.length,0);
    }
    const other=clients[1-actor];
    const live=(await other.call("sync")).me.room;
    assert.equal(live.hand.actor,live.hand.pos);
    await other.call("act",{...ref,version:live.version,action:{kind:"call"}});
    const report=(await clients[0].call("roomReport",ref)).report;
    assert.equal(report.hands.length,1);assert.equal(report.hands[0].board.length,5);
    await clients[0].call("close",ref);
    const scores=(await clients[1].call("finalScores",ref)).scores;
    assert.equal(scores.reduce((sum,row)=>sum+row.net,0),0);
    const [rows]=await db.execute("SELECT COUNT(*) AS n, SUM(wallet_balance) AS total FROM players WHERE nickname IN (?,?)",names);
    assert.equal(rows[0].n,2);assert.equal(Number(rows[0].total),20000);
    const [hands]=await db.execute("SELECT COUNT(*) AS n FROM hand_records WHERE hand_id=?",[room.id+"-1"]);
    assert.equal(hands[0].n,3);
    const [ledger]=await db.execute("SELECT SUM(amount) AS net FROM wallet_entries WHERE ref_id=?",[room.id]);
    assert.equal(Number(ledger[0].net),0);
  }finally{
    for(const wire of clients)wire.close();
    if(server)await server.stop();
    await db.end();
  }
});
