import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { playerStyle, styleQuery, advisorSnapshot, createAdvisor, formatAdvice } from "../server/advisor.mjs";
import { startHand, shuffledDeck, act } from "../src/poker/table.ts";
import { adviceCandidates, localAdvice } from "../server/advisor-policy.mjs";
import { adviceDecision } from "../src/poker/adviceDecision.ts";
import { presetStyle, adviceStyleLabel, validAdviceStyle } from "../src/poker/adviceStyle.ts";

test("style counts the last 200 completed hands, spanning pages, without reading private cards",async()=>{
  const db=new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE ops_player_events(seq INTEGER PRIMARY KEY,player_id TEXT,category TEXT,at_ms INTEGER,details TEXT)");
    const insert=db.prepare("INSERT INTO ops_player_events(player_id,category,at_ms,details) VALUES ('p','hand',?,?)");
    for(let hand=1;hand<=205;hand++) {
      for(const kind of ["holeCards",hand<=4 ? "raise" : hand===5 ? "call" : "check"])
        insert.run(hand,JSON.stringify({room:"table",hand,kind,street:"preflop",sealedCards:"private"}));
    }
    const style=await playerStyle((uid,cursor)=>{
      const {sql,params}=styleQuery(uid,cursor);
      const rows=db.prepare(sql).all(...params);
      assert(!JSON.stringify(rows).includes("private"));
      return rows;
    },"p","table/205");
    assert.deepEqual(style,{hands:200,vpipPct:1,pfrPct:0,raisePct:0,foldPct:0});
  } finally { db.close(); }
});

test("prompt uses actor's visible position and caches analysis ahead of a separately triggered model call",async()=>{
  const ids=["private-id-a","private-id-b"];
  const hand=startHand(ids.map(name=>({name,stack:500})),0,shuffledDeck());
  const room={id:"private-room",hand,order:ids,actions:[],number:1,status:"playing",members:ids.map(id=>({id}))};
  const context=advisorSnapshot(room,{id:ids[hand.actor],balance:10000});
  let reads=0,requests=0;
  const advisor=createAdvisor(async()=>{reads++;return [];},"test",async(_url,options)=>{
    requests++;
    assert(!options.body.includes("private-"));
    const spot=JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.deepEqual(spot.hole,hand.seats[hand.actor].hole);
    assert(spot.seats.every(s=>!Object.hasOwn(s,"hole")));
    assert(!Object.hasOwn(spot,"deck"));
    assert.equal(spot.profiles.length,2);
    assert(spot.equityPct>=0 && spot.equityPct<=100);
    return Response.json({choices:[{message:{content:JSON.stringify({a:requests===1 ? "R100000" : "C"})}}]});
  });
  await advisor.prepare(context);
  assert.equal(reads,2); assert.equal(requests,0);
  const answer=await advisor.suggest(context,Date.now()+4000);
  assert.deepEqual(answer,{advice:"跟注 10",adviceCode:"C",source:"deepseek",missingOpponentStyle:true,adviceReason:"控制底池，保留后续选择",adviceStyleLabel:"均衡"});
  assert.equal(reads,2); assert.equal(requests,2);
  assert.deepEqual(await advisor.suggest(context,Date.now()+4000),answer);
  assert.equal(requests,2);
  const fallback=await advisor.suggest({...context,turn:context.turn+1},Date.now()-1);
  assert.equal(fallback.source,"local"); assert.equal(requests,2);
});

function sizingSpot(pot=300) {
  return {hero:0,seats:[{round:0,total:0,stack:2000},{round:0,total:0,stack:2000}],
    street:"flop",blinds:[10,20],pot,potOddsPct:0,actions:[],
    board:[{rank:2,suit:"H"},{rank:7,suit:"D"},{rank:9,suit:"S"}],
    hole:[{rank:14,suit:"C"},{rank:14,suit:"D"}],legal:{call:0,min:20,max:2000,canRaise:true}};
}

test("AI raise totals scale with pots, previous contributions, limpers and effective stacks",()=>{
  const spot=sizingSpot();
  assert.deepEqual(adviceCandidates(spot),["X","R100","R150","R225","R300"]);
  assert.deepEqual(adviceCandidates(sizingSpot(600)),["X","R200","R300","R450","R600"]);
  const facing={...spot,pot:300,legal:{...spot.legal,call:80,min:180},
    seats:[{round:20,total:100,stack:2000},{round:100,total:200,stack:2000}]};
  assert.deepEqual(adviceCandidates(facing),["F","C","R225","R290","R385","R480"]);
  const open={...spot,street:"preflop",pot:30,legal:{...spot.legal,call:10,min:40},seats:[{round:10,stack:1990},{round:20,stack:1980}]};
  assert.deepEqual(adviceCandidates(open),["F","C","R50","R60","R80"]);
  assert.deepEqual(adviceCandidates({...open,actions:[[1,"preflop","call",20]]}),["F","C","R70","R80","R100"]);
  const short={...spot,legal:{call:10,min:100,max:75,canRaise:true}};
  assert.deepEqual(adviceCandidates(short),["F","C","R75"]);
  assert.deepEqual(adviceCandidates({...spot,legal:{...spot.legal,canRaise:false}}),["X"]);
  const capped={...spot,seats:[spot.seats[0],{round:0,total:0,stack:130}]};
  assert.deepEqual(adviceCandidates(capped),["X","R100","R130"]);
  for(const input of [spot,facing,open,short,capped]) {
    const candidates=adviceCandidates(input);
    assert.equal(new Set(candidates).size,candidates.length);
    assert(candidates.every(c=>adviceDecision(c,input.legal)));
  }
});

test("style changes fallback aggression and sizing without changing measured equity",()=>{
  const spot=sizingSpot(), aggressive=presetStyle("looseAggressive"), passive=presetStyle("tightPassive");
  assert.equal(localAdvice(spot,70,passive).code,"X");
  assert.equal(localAdvice(spot,70,{...aggressive,sizing:0}).code,"R100");
  assert.equal(localAdvice(spot,70,{...aggressive,sizing:2}).code,"R300");
  assert.equal(localAdvice(sizingSpot(600),70,{...aggressive,sizing:2}).code,"R600");
  const draw={...spot,board:[{rank:2,suit:"H"},{rank:7,suit:"H"},{rank:9,suit:"S"}],hole:[{rank:14,suit:"H"},{rank:12,suit:"H"}]};
  assert(localAdvice(draw,40,aggressive).code.startsWith("R"));
  assert.equal(localAdvice(draw,40,{...aggressive,bluff:0}).code,"X");
  assert.equal(localAdvice(spot,20,aggressive).code,"X");
});

test("preflop sizing obeys the chosen tier and adapts to position, callers and reraises",()=>{
  const ids=Array.from({length:6},(_,i)=>"size-seat-"+i);
  function fixture(steps) {
    let hand=startHand(ids.map(name=>({name,stack:2000})),3), actions=[];
    for(const action of steps) {
      hand=act(hand,hand.actor,action);
      actions.push({...hand.last,street:"preflop"});
    }
    return advisorSnapshot({id:"sizing",number:1,hand,actions,order:ids,status:"playing",members:ids.map(id=>({id}))},{id:ids[hand.actor],balance:0}).spot;
  }
  const fold={kind:"fold"}, open={kind:"raise",to:60}, call={kind:"call"};
  const unopened=fixture([fold,fold,fold]), raised=fixture([open,fold,fold]);
  const blind=fixture([fold,fold,fold,open]), squeezed=fixture([open,call,fold]);
  const reraised=fixture([open,{kind:"raise",to:180},fold]);
  for(const [sizing,amount] of [[0,50],[1,60],[2,80]]) {
    const style={...presetStyle("balanced"),sizing};
    assert.deepEqual(adviceCandidates(unopened,style),["F","C","R"+amount]);
  }
  assert.deepEqual(adviceCandidates(raised,presetStyle("balanced")),["F","C","R180"]);
  assert.deepEqual(adviceCandidates(raised,presetStyle("eltonTsang")),["F","C","R210"]);
  assert.deepEqual(adviceCandidates(blind,presetStyle("balanced")),["F","C","R240"]);
  assert.deepEqual(adviceCandidates(squeezed,presetStyle("balanced")),["F","C","R240"]);
  assert.deepEqual(adviceCandidates(reraised,presetStyle("balanced")),["F","C","R395"]);
  for(const spot of [unopened,raised,blind,squeezed,reraised]) {
    for(const sizing of [0,1,2]) {
      const codes=adviceCandidates(spot,{...presetStyle("balanced"),sizing});
      assert(codes.every(code=>adviceDecision(code,spot.legal)));
      assert.equal(codes.length,new Set(codes).size);
    }
  }
});

test("preset labels, custom values and input validation share one definition",()=>{
  assert.equal(adviceStyleLabel(undefined),"均衡");
  assert.equal(adviceStyleLabel(presetStyle("looseAggressive")),"松凶");
  assert.equal(adviceStyleLabel({...presetStyle("looseAggressive"),sizing:2}),"松凶·自定义");
  for(const bad of [null,{},[],{...presetStyle("balanced"),bluff:3},{...presetStyle("balanced"),sizing:"1"}]) assert(!validAdviceStyle(bad));
});

test("Chinese player templates reach the model as explicit parameters and isolate cached advice",async()=>{
  const spot=sizingSpot(), c={room:"player-template",number:1,turn:1,players:["a","b"],lastCompleted:"",spot,situations:{seats:[{},{}],table:{}}};
  const seen=[];
  const advisor=createAdvisor(async()=>[],"test",async(_url,options)=>{
    const payload=JSON.parse(options.body), data=JSON.parse(payload.messages[1].content);
    assert(payload.messages[0].content.includes("人物名称只是参考模板标签"));
    seen.push(data.strategy);
    return Response.json({choices:[{message:{content:JSON.stringify({a:data.strategy.下注尺度==="大" ? "R300" : "R150",r:"value"})}}]});
  });
  for(const [id,name,sizing,bluff] of [["tanXuan","谭轩","大","高"],["wangYe","王烨","标准","中"],["eltonTsang","Elton","大","中"]]) {
    const strategy=presetStyle(id);
    assert(validAdviceStyle(strategy));
    assert.equal(adviceStyleLabel(strategy),name);
    const answer=await advisor.suggest({...c,strategy},Date.now()+4000);
    assert.equal(answer.adviceStyleLabel,name);
    assert.equal(answer.adviceCode,sizing==="大" ? "R300" : "R150");
    assert.equal(seen.at(-1).形象,name);
    assert.equal(seen.at(-1).下注尺度,sizing);
    assert.equal(seen.at(-1).诈唬倾向,bluff);
  }
  assert.equal(seen.length,3);
  const custom={...presetStyle("eltonTsang"),sizing:0};
  assert.equal(adviceStyleLabel(custom),"Elton·自定义");
  await advisor.suggest({...c,strategy:custom},Date.now()+4000);
  assert.equal(seen.length,4);
  assert.equal(seen.at(-1).下注尺度,"小");
  await advisor.suggest({...c,strategy:custom},Date.now()+4000);
  assert.equal(seen.length,4);
});

test("a slow player preserves ready profiles and requests respect the remaining budget",async()=>{
  const spot=sizingSpot(), c={room:"slow-test",number:1,turn:1,players:["ready","slow"],lastCompleted:"",spot,situations:{seats:[{},{}],table:{}}};
  let observed, calls=0;
  const advisor=createAdvisor(uid=>uid==="slow" ? new Promise(()=>{}) : Promise.resolve([{room:"past",hand:1,kind:"raise",street:"preflop"}]),"test",async(_url,options)=>{
    calls++; observed=JSON.parse(JSON.parse(options.body).messages[1].content);
    return Response.json({choices:[{message:{content:'{"a":"R150","r":"value"}'}}]});
  });
  await advisor.suggest(c,Date.now()+4000);
  assert.equal(observed.profiles[0].hands,1); assert.equal(observed.profiles[1],null);
  assert.equal(observed.strategy.形象,"均衡");
  const start=performance.now();
  const answer=await advisor.suggest({...c,turn:2},Date.now()+20);
  assert.equal(answer.source,"local"); assert(performance.now()-start<150); assert.equal(calls,1);
});

test("model actions outside generated sizes are retried; cached answers are isolated by strategy",async()=>{
  const spot=sizingSpot(), c={room:"candidate-test",number:1,turn:1,players:["a","b"],lastCompleted:"",spot,situations:{seats:[{},{}],table:{}}};
  let calls=0;
  const advisor=createAdvisor(async()=>[],"test",async(_url,options)=>{
    const data=JSON.parse(JSON.parse(options.body).messages[1].content);
    calls++;
    const a=calls===1 ? "R60" : data.strategy.下注尺度==="大" ? "R300" : "R150";
    return Response.json({choices:[{message:{content:JSON.stringify({a,r:"value"})}}]});
  });
  assert.equal((await advisor.suggest(c,Date.now()+4000)).adviceCode,"R150"); assert.equal(calls,2);
  assert.equal((await advisor.suggest(c,Date.now()+4000)).adviceCode,"R150"); assert.equal(calls,2);
  const custom={...c,strategy:{...presetStyle("looseAggressive"),sizing:2}};
  assert.equal((await advisor.suggest(custom,Date.now()+4000)).adviceCode,"R300"); assert.equal(calls,3);
});

test("actions respect check, call, reopened betting and short all-in limits",()=>{
  const odds={min:100,max:75,canRaise:true,call:20};
  assert.equal(formatAdvice("R75",odds),"加注至 75");
  assert.equal(formatAdvice("X",{...odds,call:0}),"过牌");
  assert.equal(formatAdvice("F",odds),"弃牌");
  for(const raw of ["R74","R100","X","R75.5","other"])
    assert.throws(()=>formatAdvice(raw,odds));
  assert.throws(()=>formatAdvice("C",{...odds,call:0}));
  assert.throws(()=>formatAdvice("R75",{...odds,canRaise:false}));
});

test("a free check never produces an AI fold",()=>{
  assert.throws(()=>formatAdvice("F",{min:20,max:400,canRaise:true,call:0}),/INVALID_ADVICE/);
});

test("completed public actions are counted by street and price faced, with their denominators",async()=>{
  const {tableSamples}=await import("../server/advisor-range.mjs");
  const entry={seats:[{uid:"a"},{uid:"b"}],big:1,actions:[
    [0,"preflop","raise",50],[1,"preflop","raise",120],[0,"preflop","call",70],
    [1,"flop","check",0],[0,"flop","raise",100],[1,"flop","fold",0],
  ].map(([seat,street,kind,amount])=>({seat,street,kind,amount}))};
  const stats=tableSamples([entry,entry]);
  assert.deepEqual(stats.byPlayer.b.flop_facingBet,{opportunities:2,fold:2,call:0,check:0,raise:0});
  assert.equal(stats.byPlayer.a.facingReraise.call,2);
  assert.equal(stats.table.flop_unopened.opportunities,4);
});

test("range-weighted equity separates tight reraises from loose opens and accounts for ties in multiway pots",async()=>{
  const {rangeEquity}=await import("../server/advisor-range.mjs");
  const spot={hero:0,small:1,big:0,dealer:1,seats:[{},{}],street:"preflop",
    actions:[],hole:[{rank:14,suit:"S"},{rank:12,suit:"D"}],board:[]};
  const profile={hands:150,vpipPct:42,pfrPct:32}, situations={seats:[{},{}],table:{}};
  async function sample(spot,profile){
    let seed=901;
    return rangeEquity(spot,[null,profile],situations,1500,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));
  }
  const uniform=await sample(spot,profile);
  const opened=await sample({...spot,actions:[[1,"preflop","raise",60]]},profile);
  const reraised=await sample({...spot,actions:[[0,"preflop","raise",60],[1,"preflop","raise",180]]},{...profile,pfrPct:4});
  assert.ok(opened.equityPct<uniform.equityPct && reraised.equityPct+5<opened.equityPct,JSON.stringify([uniform,opened,reraised]));
  const tie=await sample({...spot,seats:[{},{},{}],board:[10,11,12,13,14].map(rank=>({rank,suit:"H"}))},profile);
  assert.equal(tie.equityPct,33);
});
