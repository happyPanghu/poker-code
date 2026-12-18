import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blank, execute, tick, aiBotTurns, applyAiBotAction } from "../server/game.mjs";
import { nextRoomTitle } from "../server/room-names.mjs";
import { openSqlite } from "../server/sqlite-store.mjs";
import { createAiBotScheduler } from "../server/ai-bots.mjs";
import { createAdvisor } from "../server/advisor.mjs";
import { presetStyle } from "../src/poker/adviceStyle.ts";

function fixture(aiAvailable=true) {
  let state=blank(), now=Date.now();
  const registration=execute(state,{op:"register",args:{name:"Room owner",password:"RoomFixture901"}},now);
  const token=registration.token, uid=registration.me.id;
  function call(op,args={},id=randomUUID()) {
    const draft=structuredClone(state);
    const result=execute(draft,{op,args,id,token},now,{aiAvailable});
    state=draft;
    return result;
  }
  call("activate");
  return {call,uid,token,state:()=>state,now:()=>now,clock(ms){now+=ms;tick(state,now);}};
}

test("default room amounts and memorable four-digit names survive renaming and snapshots",()=>{
  const f=fixture();
  assert.equal(f.call("sync").me.nextRoomTitle,"0001");
  const room=f.call("create",{autoTitle:true,title:"outdated preview"}).me.room;
  assert.equal(room.title,"0001");
  assert.equal(room.members[0].stack,10000);
  assert.equal(room.capacity,9);
  assert.equal(room.seconds,15);
  assert.equal(room.expires-f.now(),7200000);
  assert.equal(room.searchable,true);
  assert.equal(room.listed,true);
  assert.equal(room.botMode,"program");
  assert.equal(nextRoomTitle(f.state()),"0002");
  f.state().rooms[room.id].title="用户改名";
  assert.equal(nextRoomTitle(structuredClone(f.state())),"0002");
  const s=blank();
  for(let i=1;i<=9;i++) s.rooms[i]={title:String(i).padStart(4,"0")};
  assert.equal(nextRoomTitle(s),"0010");
  s.rooms.x={title:"0010"};
  assert.equal(nextRoomTitle(s),"0020");
  // Separate clients with the same preview are assigned at commit time.
  const b=execute(f.state(),{op:"register",args:{name:"Second owner",password:"RoomFixture902"}},f.now());
  execute(f.state(),{op:"activate",token:b.token,id:"activate"},f.now());
  const next=execute(f.state(),{op:"create",token:b.token,id:"create",args:{autoTitle:true,title:"0001"}},f.now());
  assert.equal(next.me.room.title,"0002");
});

test("AI costs twenty beans once per room, preserves preset, and free robots cost nothing",()=>{
  const f=fixture();
  f.call("refillBeans",{amount:40});
  const args={botMode:"ai",bots:2,watch:true,botStyle:presetStyle("tanXuan")};
  const result=f.call("create",args,"create-one");
  const r=result.me.room;
  assert.equal(result.me.beans,20);
  assert.equal(r.aiBotsPaid,true);
  assert.deepEqual(r.botStyle,presetStyle("tanXuan"));
  assert(r.members.filter(m=>m.bot).every(m=>m.stack===10000 && m.botMode==="ai"));
  assert.equal(f.call("create",args,"create-one").me.beans,20);
  // Creating a second room is now allowed (multi-room) and charges 20 beans again.
  const second=f.call("create",args,"create-two");
  assert.equal(second.me.beans,0);
  assert.equal(second.me.myRooms.length,2);
  f.call("addBot",{room:r.id,expectedCount:2});
  assert.equal(f.call("sync",{room:r.id}).me.beans,0);
  assert.equal(f.call("sync",{room:r.id}).me.room.members.filter(m=>m.bot).length,3);
  const g=fixture();
  const free=g.call("create",{bots:2,watch:true}).me;
  assert.equal(free.beans,0);
  assert.equal(free.room.aiBotsPaid,false);
  const empty=fixture(false);
  const emptyRoom=empty.call("create",{botMode:"ai",bots:0,watch:true}).me.room;
  assert.equal(emptyRoom.botMode,"program");
  assert.equal(emptyRoom.aiBotsPaid,false);
  empty.call("addBot",{room:emptyRoom.id,expectedCount:0});
  assert.equal(empty.call("sync").me.room.members.find(m=>m.bot).botMode,"program");
  empty.state().rooms[emptyRoom.id].botMode="ai";
  assert.throws(()=>empty.call("addBot",{room:emptyRoom.id,expectedCount:1}),/BEANS/);
});

test("unavailable AI and insufficient beans or chips cannot create a room or charge",()=>{
  for(const [aiAvailable,beans,buy,error] of [[false,40,400,/AI_CONFIG/],[true,19,400,/BEANS/],[true,40,10001,/BUYIN/]]) {
    const f=fixture(aiAvailable);
    f.call("refillBeans",{amount:beans});
    const before=structuredClone(f.state());
    assert.throws(()=>f.call("create",{botMode:"ai",buy,bots:1}),error);
    assert.deepEqual(f.state(),before);
  }
});

test("paid-room receipt, beans and automatic name are saved in one SQLite transaction",()=>{
  const dir=mkdtempSync(join(tmpdir(),"ai-room-")),key=randomBytes(32);
  try {
    const store=openSqlite(dir,key),f=fixture();
    f.call("refillBeans",{amount:20});
    let state=f.state();
    const cmd={op:"create",id:"paid-create",token:f.token,args:{botMode:"ai",bots:2,watch:true}};
    const created=store.change(state,s=>execute(s,cmd,f.now(),{aiAvailable:true}));
    state=created.state;
    assert.equal(state.users[f.uid].beans,0);
    assert.equal(Object.values(state.rooms)[0].autoTitle,"0001");
    const restored=openSqlite(dir,key).initial;
    assert.equal(execute(restored,cmd,f.now(),{aiAvailable:true}).repeated,true);
    assert.equal(restored.users[f.uid].beans,0);
    assert.equal(nextRoomTitle(restored),"0002");
    assert.throws(()=>store.change(state,s=>{execute(s,{...cmd,id:"another"},f.now(),{aiAvailable:true});}),/BEANS/);
    assert.equal(openSqlite(dir,key).initial.users[f.uid].beans,0);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test("AI scheduler uses actual advisor path, passes style, deduplicates and applies model action",async()=>{
  const f=fixture();
  f.call("refillBeans",{amount:20});
  f.call("create",{botMode:"ai",bots:2,watch:true,botStyle:presetStyle("tanXuan")});
  f.clock(10000); f.clock(800);
  let requests=0;
  const advisor=createAdvisor(async()=>[],"fake-key",async(url,options)=>{
    requests++;
    const input=JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.equal(input.strategy["形象"],"谭轩");
    assert(input.seats.every(s=>!Object.hasOwn(s,"hole")));
    return Response.json({choices:[{message:{content:JSON.stringify({a:input.candidates.find(c=>c==="C" || c==="X"),r:"control"})}}]});
  });
  const room=Object.values(f.state().rooms)[0], revision=room.hand.revision;
  const scheduler=createAiBotScheduler({getState:f.state,now:f.now,suggest:advisor.suggest,
    commit:apply=>apply(f.state())});
  scheduler.pump(); scheduler.pump();
  await scheduler.settled();
  assert.equal(requests,1);
  assert.equal(room.lastBotSource,"deepseek");
  assert.equal(room.hand.revision,revision+1);
});

test("program bots never request AI, old rooms still act, and late/paused/duplicate AI replies are ignored",async()=>{
  const free=fixture();
  free.call("create",{bots:2,watch:true}); free.clock(10000);
  const legacy=Object.values(free.state().rooms)[0];
  delete legacy.botMode; delete legacy.aiBotsPaid;
  const before=legacy.hand.revision;
  free.clock(1500);
  assert(legacy.hand.revision>before);
  const scheduler=createAiBotScheduler({getState:free.state,now:free.now,
    suggest:()=>assert.fail("free bot called model"),commit:()=>assert.fail("free bot committed AI")});
  scheduler.pump(); await scheduler.settled();
  const f=fixture(); f.call("refillBeans",{amount:20});
  f.call("create",{botMode:"ai",bots:2,watch:true}); f.clock(10000); f.clock(800);
  const context=aiBotTurns(f.state(),f.now())[0], room=f.state().rooms[context.room];
  const result={adviceCode:context.spot.legal.call ? "C" : "X",source:"deepseek"};
  room.status="paused";
  assert.equal(applyAiBotAction(f.state(),context,result,f.now()),false);
  room.status="playing";
  assert.equal(applyAiBotAction(f.state(),context,result,context.deadline),false);
  assert.equal(applyAiBotAction(f.state(),context,result,f.now()),true);
  assert.equal(applyAiBotAction(f.state(),context,result,f.now()),false);
});

test("model failure makes a legal conservative fallback without stalling the room",async()=>{
  const f=fixture(); f.call("refillBeans",{amount:20});
  f.call("create",{botMode:"ai",bots:2,watch:true}); f.clock(10000); f.clock(800);
  const room=Object.values(f.state().rooms)[0], before=room.hand.revision;
  const scheduler=createAiBotScheduler({getState:f.state,now:f.now,
    suggest:async()=>{throw Error("timeout");},commit:apply=>apply(f.state())});
  scheduler.pump(); await scheduler.settled();
  assert.equal(room.lastBotSource,"local");
  assert(room.hand.revision>before);
});
