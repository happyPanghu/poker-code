import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { connect } from "../tests/wire.mjs";
import { presetStyle, adviceStyleLabel } from "../src/poker/adviceStyle.ts";
import { adviceDecision } from "../src/poker/adviceDecision.ts";

const origin="https://47.102.46.194";
const manifest=JSON.parse(await readFile(new URL("../.local/ai-style-release/manifest.json",import.meta.url),"utf8"));
const entries=Object.entries(manifest).filter(([name])=>name.startsWith("web/") && name!=="web/metadata.json");
for(let start=0;start<entries.length;start+=6) {
  const checked=await Promise.allSettled(entries.slice(start,start+6).map(async([name,hash])=>{
    const response=await fetch(origin+(name==="web/index.html" ? "/play" : "/"+name.slice(4)),{signal:AbortSignal.timeout(15000)});
    assert.equal(response.status,200,name);
    assert.equal(createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex"),hash,name);
  }));
  for(const result of checked) if(result.status==="rejected") throw result.reason;
}
console.log("Public web files verified:",entries.length);
const clients=[], profiles=[], checks=[];
let room;
try {
  for(let i=0;i<2;i++) {
    const client=await connect("wss://47.102.46.194/table","KK40oLESPptZyC/go97WkjtvOrWngnWk88uyEnR0w1U=");
    clients.push(client);
    await client.call("register",{name:"AI验收"+randomBytes(4).toString("hex"),password:randomBytes(12).toString("hex")});
    await client.call("activate");await client.call("refillBeans",{amount:5});
  }
  room=(await clients[0].call("create",{title:"AI设置发布验收",capacity:2,seconds:30,hours:1,buy:2000,searchable:false,listed:false})).me.room;
  await clients[1].call("join",{code:room.code,buy:2000});
  for(let i=0;i<20;i++) {
    profiles[0]=(await clients[0].call("sync")).me;
    profiles[1]=(await clients[1].call("sync")).me;
    if(profiles[0].room?.hand?.legal || profiles[1].room?.hand?.legal) break;
    await new Promise(r=>setTimeout(r,150));
  }
  const index=profiles.findIndex(p=>p.room?.hand?.legal);
  assert(index>=0,"Hand must start");
  const actor=clients[index], other=clients[1-index];
  await actor.call("warmAdvice",{room:room.id});
  for(const preset of ["tanXuan","wangYe","eltonTsang"]) {
    const before=(await actor.call("sync")).me, style=presetStyle(preset);
    const saved=(await actor.call("adviceStyle",{style})).me;
    assert.deepEqual(saved.adviceStyle,style);
    assert.equal(saved.beans,before.beans);
    assert.equal(saved.room.version,before.room.version);
    assert(!JSON.stringify((await other.call("sync")).me.room).includes("adviceStyle"));
    const start=performance.now();
    const answer=await actor.call("tableAdvice",{room:room.id,number:saved.room.number,revision:saved.room.hand.revision,expires:Date.now()+4700});
    assert.equal(answer.adviceStyleLabel,adviceStyleLabel(style));
    assert(adviceDecision(answer.adviceCode,saved.room.hand.legal));
    const after=(await actor.call("sync")).me;
    assert.equal(after.beans,before.beans-1);
    checks.push({preset,advice:answer.advice,source:answer.source,ms:Math.round(performance.now()-start),styleSaved:true,settingsFree:true,chargedBeans:1});
  }
  console.log(JSON.stringify({checks}));
} finally {
  if(room) {
    for(const client of clients) {
      try {
        const own=(await client.call("sync")).me.room;
        if(own?.hand?.legal) await client.call("act",{room:room.id,version:own.version,action:{kind:"fold"}});
      } catch { /* Closing the isolated room below is the cleanup fallback. */ }
    }
    await clients[0].call("close",{room:room.id});
    for(const client of clients) {
      const remaining=(await client.call("sync")).me.room;
      if(remaining) await client.call("leave",{room:room.id});
    }
  }
  for(const client of clients) {try {await client.call("delete");} finally {client.close();}}
}
await writeFile(new URL("../verification/ai-style-production.json",import.meta.url),JSON.stringify({at:new Date().toISOString(),origin,verifiedFiles:entries.length,htmlSha256:manifest["web/index.html"],checks,cleanedUp:true},null,2)+"\n");
