// Live model comparison on synthetic hands; does not change accounts or live tables.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { advisorKey, advisorSnapshot, createAdvisor } from "../server/advisor.mjs";
import { adviceCandidates } from "../server/advisor-policy.mjs";
import { presetStyle } from "../src/poker/adviceStyle.ts";
import { startHand, shuffledDeck, act } from "../src/poker/table.ts";

const key=advisorKey();
if(!key) throw Error("Model key unavailable");
const hands=[
  ["AA",[{rank:14,suit:"S"},{rank:14,suit:"H"}]],
  ["AKs",[{rank:14,suit:"S"},{rank:13,suit:"S"}]],
  ["AQo",[{rank:14,suit:"S"},{rank:12,suit:"H"}]],
  ["99",[{rank:9,suit:"S"},{rank:9,suit:"H"}]],
  ["87s",[{rank:8,suit:"S"},{rank:7,suit:"S"}]],
  ["72o",[{rank:7,suit:"S"},{rank:2,suit:"H"}]],
];
const presets=(process.env.CHECK_PRESET ? process.env.CHECK_PRESET.split(",") : ["balanced","tanXuan","wangYe","eltonTsang"]);
const results=[];
for(const scenario of ["unopened","facingRaise"]) {
  if(process.env.CHECK_SCENARIO && scenario!==process.env.CHECK_SCENARIO) continue;
  for(const [handName,hole] of hands) {
    if(process.env.CHECK_HAND && handName!==process.env.CHECK_HAND) continue;
    let seed=101;
    const deck=shuffledDeck(n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*n);});
    hole.forEach((card,i)=>{
      const at=deck.findIndex(c=>c.rank===card.rank && c.suit===card.suit), target=deck.length-6*(i+1);
      [deck[at],deck[target]]=[deck[target],deck[at]];
    });
    const ids=Array.from({length:6},(_,i)=>"fixture-seat-"+i);
    let table=startHand(ids.map(name=>({name,stack:2000})),3,deck);
    const actions=[];
    for(let i=0;i<3;i++) {
      assert.equal(table.actor,i);
      table=act(table,i,scenario==="facingRaise" && i===0 ? {kind:"raise",to:60} : {kind:"fold"});
      actions.push({...table.last,street:"preflop"});
    }
    assert.equal(table.actor,3);
    assert.deepEqual(table.seats[3].hole,hole);
    const room={id:"synthetic-preflop-"+scenario+"-"+handName,number:1,hand:table,order:ids,status:"playing",actions,members:ids.map(id=>({id})),archive:[]};
    const requests=[];
    const advisor=createAdvisor(async()=>[],key,async(url,options)=>{
      const sent=JSON.parse(options.body), data=JSON.parse(sent.messages[1].content);
      const response=await fetch(url,options);
      const returned=await response.clone().json();
      requests.push({model:sent.model,hand:handName,strategy:data.strategy,equityPct:data.equityPct,candidates:data.candidates,http:response.status,raw:returned.choices?.[0]?.message?.content ?? null});
      return response;
    });
    const base=advisorSnapshot(room,{id:ids[3],balance:0});
    await advisor.prepare(base);
    const batch=[];
    for(const preset of presets) {
      const result=await Promise.allSettled([(async()=>{
      const context={...base,strategy:presetStyle(preset)}, start=performance.now();
      const answer=await advisor.suggest(context,Date.now()+4000);
      const row={scenario,hand:handName,hole,preset,position:"BTN",players:6,blinds:[10,20],startingStack:2000,pot:context.spot.pot,legal:context.spot.legal,candidates:adviceCandidates(context.spot,context.strategy),...answer,ms:Math.round(performance.now()-start)};
      console.log(JSON.stringify(row));
      return row;
      })()]);
      batch.push(result[0]);
    }
    for(const result of batch) {
      if(result.status!=="fulfilled") throw result.reason;
      results.push({...result.value,requests:requests.filter(r=>r.strategy.形象===result.value.adviceStyleLabel)});
    }
  }
}
const artifact={at:new Date().toISOString(),description:"Synthetic 6-max, BTN, 100 BB, unknown opponents; actual current model requests. Each case shares the same equity calculation across four presets. R is street total.",results};
const filtered=process.env.CHECK_PRESET || process.env.CHECK_SCENARIO || process.env.CHECK_HAND;
await writeFile(new URL(filtered ? "../verification/preflop-persona-recheck.json" : "../verification/preflop-persona-results.json",import.meta.url),JSON.stringify(artifact,null,2)+"\n");
console.log(JSON.stringify({total:results.length,model:results.filter(r=>r.source==="deepseek").length,fallback:results.filter(r=>r.source==="local").length}));
