import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { blank, execute, tick, aiBotTurns, applyAiBotAction } from "../server/game.mjs";
import { roomDeck, tableStartingScore, startingHandScore } from "../server/deal-policy.mjs";
import { presetStyle } from "../src/poker/adviceStyle.ts";

function fixture() {
  let state=blank(),now=Date.now();
  function player(name) {
    const {token,me}=execute(state,{op:"register",args:{name,password:"RoomOptions901"}},now);
    const call=(op,args={},id=randomUUID())=>{
      const next=structuredClone(state);
      const result=execute(next,{op,args,id,token},now,{aiAvailable:true});
      state=next;return result;
    };
    call("activate");
    return {call,id:me.id};
  }
  return {player,state:()=>state,now:()=>now,clock(ms){now+=ms;tick(state,now);}};
}
const seed = initial => {
  let value=initial;
  return n=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return Math.floor(value/4294967296*n);};
};

test("favored deck changes all-seat distribution by strength while keeping 52 unique cards and symmetric scoring",()=>{
  const averages=[],rates=[];
  for(const strength of ["standard","light","medium","strong"]) {
    const random=seed(73),sums=[0,0,0,0];let quality=0;
    for(let i=0;i<3000;i++) {
      const deck=roomDeck(4,strength === "standard" ? "standard" : "favored",strength,random);
      assert.equal(new Set(deck.map(c=>c.rank+c.suit)).size,52);
      for(let j=0;j<4;j++) {
        const score=startingHandScore(deck[51-j],deck[47-j]);
        sums[j]+=score;
        if(score>.65) quality++;
      }
      // Permuting whole two-card seats changes no selection weight.
      if(i===0) {
        const swapped=[...deck];
        [swapped[51],swapped[49]]=[swapped[49],swapped[51]];
        [swapped[47],swapped[45]]=[swapped[45],swapped[47]];
        assert(Math.abs(tableStartingScore(deck,4)-tableStartingScore(swapped,4))<1e-12);
      }
    }
    const seats=sums.map(n=>n/3000);
    assert(Math.max(...seats)-Math.min(...seats)<.025);
    averages.push(seats.reduce((a,b)=>a+b)/4);
    rates.push(quality/12000);
  }
  for(let i=1;i<4;i++) {assert(averages[i]>averages[i-1]+.008);assert(rates[i]>rates[i-1]+.008);}
  assert.deepEqual(roomDeck(5,"favored","strong",seed(7)),roomDeck(5,"standard","medium",seed(7)));
  assert.deepEqual(roomDeck(9,"favored","strong",seed(8)),roomDeck(9,"standard","medium",seed(8)));
});

test("favored deck suppresses trash and lifts playable waist without inflating AA/KK across 2-4 seats",()=>{
  for(const count of [2,4]) {
    const random=seed(109+count);
    let total=0,aa=0,kk=0,trashStd=0,trashMed=0;
    const recent=[];
    for(let i=0;i<3000;i++) {
      const std=roomDeck(count,"standard","medium",random);
      const rm=recent.reduce((a,b)=>a+b,0);
      const fav=roomDeck(count,"favored","medium",random,{recentMonsters:rm});
      let mThis=0;
      for(let s=0;s<count;s++) {
        const sa=std[51-s],sb=std[51-count-s];
        const shi=Math.max(sa.rank,sb.rank),slo=Math.min(sa.rank,sb.rank);
        if(sa.suit!==sb.suit && shi-slo>=4 && shi<=11 && slo<=6) trashStd++;

        const a=fav[51-s],b=fav[51-count-s];
        const hi=Math.max(a.rank,b.rank),lo=Math.min(a.rank,b.rank);
        total++;
        if(hi===14 && lo===14) {aa++;mThis++;}
        if(hi===13 && lo===13) {kk++;mThis++;}
        if(a.suit!==b.suit && hi-lo>=4 && hi<=11 && lo<=6) trashMed++;
      }
      recent.push(mThis);
      if(recent.length>5) recent.shift();
    }
    assert(aa/total < 0.009, `AA rate too high for ${count}-max: ${aa/total}`);
    assert(kk/total < 0.009, `KK rate too high for ${count}-max: ${kk/total}`);
    assert(trashMed < trashStd * 0.6, `expected trash cut on ${count}-max: ${trashMed} vs ${trashStd}`);
  }
});

test("create charges 70 once, both flags survive toggles, malformed or underfunded create is atomic",()=>{
  const f=fixture(),a=f.player("Fees owner");
  a.call("refillBeans",{amount:70});
  const args={bots:2,watch:true,botMode:"ai",dealMode:"favored",dealStrength:"strong"};
  const r=a.call("create",args,"one-create").me.room;
  assert.equal(a.call("sync").me.beans,0);
  assert.equal(r.aiBotsPaid,true);assert.equal(r.dealPaid,true);
  assert.equal(a.call("create",args,"one-create").me.beans,0);
  a.call("roomOptions",{room:r.id,botMode:"program",dealMode:"standard"});
  const again=a.call("roomOptions",{room:r.id,botMode:"ai",dealMode:"favored"}).me;
  assert.equal(again.beans,0);assert.equal(again.room.dealMode,"favored");
  const g=fixture(),b=g.player("No funds");
  b.call("refillBeans",{amount:69});
  let before=structuredClone(g.state());
  assert.throws(()=>b.call("create",args),/BEANS/);assert.deepEqual(g.state(),before);
  b.call("refillBeans",{amount:1});before=structuredClone(g.state());
  assert.throws(()=>b.call("create",{...args,dealStrength:"invalid"}),/INPUT/);assert.deepEqual(g.state(),before);
});

test("roomOptions checks owner, funds, capacity and all fields before charging; enabling twice costs once",()=>{
  const f=fixture(),a=f.player("Config owner"),b=f.player("Config guest");
  const r=a.call("create",{watch:true,bots:2}).me.room;
  assert.throws(()=>b.call("join",{code:r.code,buy:400}),/BUYIN/);
  b.call("join",{code:r.code,buy:10000});
  assert.throws(()=>b.call("roomOptions",{room:r.id,dealMode:"favored"}),/ROLE/);
  a.call("refillBeans",{amount:70});
  const before=structuredClone(f.state());
  assert.throws(()=>a.call("roomOptions",{room:r.id,dealMode:"favored",botMode:"ai",capacity:2,bots:2}),/FULL/);
  assert.deepEqual(f.state(),before);
  assert.throws(()=>a.call("roomOptions",{room:r.id,dealMode:"favored",seconds:0}),/INPUT/);
  assert.deepEqual(f.state(),before);
  const args={room:r.id,dealMode:"favored",botMode:"ai",botStyle:presetStyle("wangYe")};
  const enabled=a.call("roomOptions",args,"enable").me;
  assert.equal(enabled.beans,0);
  assert.equal(enabled.room.options.bots,2);
  assert.equal(enabled.room.options.botStyle.preset,"wangYe");
  assert.equal(a.call("roomOptions",args,"enable").me.beans,0);
});

test("live options leave current cards and clock unchanged, publish pending rule, apply after settlement",()=>{
  const f=fixture(),a=f.player("Live owner"),b=f.player("Looking guest");
  a.call("refillBeans",{amount:70});
  const created=a.call("create",{watch:true,bots:3,botMode:"ai",capacity:4}).me.room;
  f.clock(10000);f.clock(800);
  let room=f.state().rooms[created.id];
  const hand=structuredClone(room.hand),deadline=room.deadline;
  const ids=room.members.filter(m=>f.state().users[m.id].bot).map(m=>m.id);
  const updated=a.call("roomOptions",{room:room.id,capacity:2,bots:2,seconds:30,hours:4,dealMode:"favored",dealStrength:"strong",botStyle:presetStyle("tanXuan")}).me.room;
  assert.deepEqual(f.state().rooms[room.id].hand,hand);
  assert.equal(updated.deadline,deadline);
  assert.equal(updated.seconds,15);assert.equal(updated.dealMode,"standard");
  assert.equal(updated.pendingRoomOptions.dealMode,"favored");
  assert.equal(updated.expires,f.now()+4*3600000);
  assert.equal(b.call("preview",{code:created.code}).preview.pendingDealMode,"favored");
  assert.equal(b.call("search",{query:created.title}).matches[0].pendingDealMode,"favored");
  assert.equal(b.call("sync").me.publicTables[0].pendingDealMode,"favored");
  // End the current hand with valid bot folds. Pending style cannot leak into this hand.
  while((room=f.state().rooms[created.id]).hand.street!=="done") {
    f.clock(800);
    const context=aiBotTurns(f.state(),f.now())[0];
    assert(context); assert.equal(context.strategy.preset,"balanced");
    applyAiBotAction(f.state(),context,{adviceCode:context.spot.legal.call ? "F" : "X",source:"deepseek"},f.now());
  }
  const removedStack=room.members.find(m=>m.id===ids[2]).stack;
  const settledHand=structuredClone(room.hand);
  const retainedStacks=ids.slice(0,2).map(uid=>room.members.find(m=>m.id===uid).stack);
  f.clock(1);
  room=f.state().rooms[created.id];
  assert.equal(room.capacity,2);assert.equal(room.seconds,30);
  assert.equal(room.pendingRoomOptions,undefined);assert.equal(room.dealMode,"favored");
  assert.equal(room.members.filter(m=>f.state().users[m.id].bot).length,2);
  assert.deepEqual(room.hand,settledHand);
  assert.deepEqual(ids.slice(0,2).map(uid=>room.members.find(m=>m.id===uid).stack),retainedStacks);
  assert.equal(f.state().users[ids[2]].balance,removedStack);
  assert.equal(f.state().users[ids[0]].adviceStyle.preset,"tanXuan");
  f.clock(4000);
  assert.equal(room.handDealMode,"favored");
});

test("changing robot buy-in preserves existing stacks, pending seats are reserved, legacy defaults are readable",()=>{
  const f=fixture(),a=f.player("Stacks owner"),b=f.player("Stacks guest");
  const r=a.call("create",{bots:2,watch:true,botBuyIn:800}).me.room;
  const robotIds=r.members.filter(m=>m.bot).map(m=>m.id);
  const updated=a.call("roomOptions",{room:r.id,botBuyIn:10000,bots:3}).me.room;
  assert.equal(b.call("preview",{code:r.code}).preview.defaultBuyIn,10000);
  for(const uid of robotIds) assert.equal(updated.members.find(m=>m.id===uid).stack,800);
  assert.equal(updated.members.filter(m=>m.bot && !robotIds.includes(m.id))[0].stack,10000);
  f.clock(1);
  a.call("roomOptions",{room:r.id,capacity:3,bots:3});
  assert.throws(()=>b.call("join",{code:r.code,buy:400}),/FULL/);
  const room=f.state().rooms[r.id];
  delete room.pendingRoomOptions;delete room.dealMode;delete room.dealStrength;delete room.dealPaid;
  const legacy=a.call("sync").me.room;
  assert.equal(legacy.options.dealMode,"standard");assert.equal(legacy.dealPaid,false);
});
