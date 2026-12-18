import { setImmediate as yieldTurn } from "node:timers/promises";
import { evaluateHand, compareHands } from "../src/poker/hand.ts";
import { readHand } from "./room-report.mjs";

const streets = ["preflop","flop","turn","river"];
const boardSize = {preflop:0,flop:3,turn:4,river:5};

// A raise amount is the street total. A call amount is the additional payment.
function decisions(actions, bigSeat) {
  const result = [];
  let previousStreet, raises=0;
  const paid = new Map();
  let target=0;
  for (const [seat,street,kind,amount] of actions) {
    if (!streets.includes(street) || !["call","fold","raise","check"].includes(kind)) continue;
    if (street !== previousStreet) {
      paid.clear(); target=0; raises=0; previousStreet=street;
    }
    const facing=target>(paid.get(seat) ?? 0);
    const situation = street==="preflop"
      ? raises===0 ? (seat===bigSeat ? "bbOption" : "unraised") : raises===1 ? "facingOpen" : "facingReraise"
      : street+"_"+(facing ? "facingBet" : "unopened");
    result.push({seat,street,kind,situation});
    if (kind==="raise") { raises++; target=amount; paid.set(seat,amount); }
    if (kind==="call") paid.set(seat,(paid.get(seat) ?? 0)+amount);
  }
  return result;
}

function increment(stats, situation, kind) {
  const sample=stats[situation] ??= {opportunities:0,fold:0,call:0,check:0,raise:0};
  sample.opportunities++;
  sample[kind]++;
}

export function tableSamples(archive) {
  const byPlayer={}, table={};
  for (const entry of archive) {
    const hand=readHand(entry);
    const actions=(hand.actions ?? []).map(a=>[a.seat,a.street,a.kind,a.amount]);
    for (const {seat,kind,situation} of decisions(actions,hand.big)) {
      const uid=hand.seats[seat]?.uid;
      if (!uid) continue;
      increment(byPlayer[uid] ??= {},situation,kind);
      increment(table,situation,kind);
    }
  }
  return {byPlayer,table};
}

// Neutral priors and shrinkage are heuristics. Retain both numerator and
// opportunity count in the model input so a small sample is recognizable.
function actionRate(self, table, kind, prior) {
  const others=(table?.opportunities ?? 0)-(self?.opportunities ?? 0);
  const otherActions=(table?.[kind] ?? 0)-(self?.[kind] ?? 0);
  const group=(Math.max(0,otherActions)+12*prior)/(Math.max(0,others)+12);
  return ((self?.[kind] ?? 0)+12*group)/((self?.opportunities ?? 0)+12);
}

function decisionsBySeat(spot, profiles, situations) {
  const history=decisions(spot.actions,spot.big);
  return spot.seats.map((seat,i)=>{
    if (i===spot.hero || seat.folded) return null;
    const observations=[];
    for (const d of history.filter(d=>d.seat===i && (d.kind==="call" || d.kind==="raise"))) {
      const profile=profiles[i], isRaise=d.kind==="raise";
      const stat=isRaise ? profile?.pfrPct : profile?.vpipPct;
      const distance=(spot.dealer-i+spot.seats.length)%spot.seats.length;
      const late=i===spot.dealer || (distance===1 && i!==spot.big && i!==spot.small);
      let prior=isRaise ? (late ? .27 : .17) : .33;
      if (d.street==="preflop" && stat!=null) {
        const n=profile.hands;
        prior=(prior*24+n*stat/100)/(24+n);
      }
      if (d.street==="preflop" && d.situation==="facingOpen") prior*=isRaise ? .35 : .62;
      if (d.situation==="facingReraise") prior*=isRaise ? .18 : .40;
      if (d.street!=="preflop") prior=isRaise ? (d.situation.endsWith("facingBet") ? .14 : .45) : .48;
      const self=situations.seats[i]?.[d.situation], table=situations.table[d.situation];
      const rate=actionRate(self,table,d.kind,prior);
      const width=Math.min(.97,Math.max(.025,rate+(isRaise ? 0 : actionRate(self,table,"raise",.12))));
      const last=observations.at(-1);
      // Repeated calls in a street are related observations; use the strongest constraint once.
      if (last?.street===d.street && last.width<=width) continue;
      if (last?.street===d.street) observations.pop();
      observations.push({street:d.street,situation:d.situation,kind:d.kind,width});
    }
    return observations;
  });
}

const deck=["S","H","D","C"].flatMap(suit=>Array.from({length:13},(_,i)=>({suit,rank:i+2})));
const cardIndex=c=>(["S","H","D","C"].indexOf(c.suit)*13+c.rank-2);
function startingStrength(a,b) {
  const high=Math.max(a.rank,b.rank), low=Math.min(a.rank,b.rank);
  const points=([,,1,1.5,2,2.5,3,3.5,4,4.5,5,6,7,8,10])[high];
  if (high===low) return Math.max(5,2*points);
  const gap=high-low-1;
  return points+(a.suit===b.suit ? 2 : 0)-[0,1,2,4,5][Math.min(gap,4)]+(high<12 && gap<=1 ? 1 : 0);
}
function boardStrength(a,b,board) {
  const cards=[a,b,...board], rank=evaluateHand(cards);
  let value=rank.category;
  for(let j=0;j<5;j++) value=value*15+(rank.tiebreak[j] ?? 0);
  // On incomplete boards allow strong draws to continue alongside made hands.
  if(board.length<5) {
    const suits=new Map();
    const ranks=new Set(cards.map(c=>c.rank));
    if(ranks.has(14)) ranks.add(1);
    for(const c of cards) suits.set(c.suit,(suits.get(c.suit) ?? 0)+1);
    const flushDraw=[a.suit,b.suit].some(suit=>suits.get(suit)===4);
    let straightDraw=false;
    for(let start=1;start<=10;start++){
      const run=[start,start+1,start+2,start+3,start+4];
      if(run.filter(x=>ranks.has(x)).length===4 && run.some(x=>[a,b].some(c=>(c.rank===x || (x===1 && c.rank===14)) && !board.some(p=>p.rank===c.rank)))) straightDraw=true;
    }
    value+=(Number(flushDraw)*.85+Number(straightDraw)*.40)*15**5;
  }
  return value;
}

async function percentiles(pairs, board) {
  const scored=[];
  for(let i=0;i<pairs.length;i++){
    if(i%96===0) await yieldTurn();
    const [a,b]=pairs[i].map(k=>deck[k]);
    scored.push({i,score:board.length ? boardStrength(a,b,board) : startingStrength(a,b)});
  }
  scored.sort((a,b)=>b.score-a.score);
  const out=new Float64Array(pairs.length);
  for(let start=0;start<scored.length;){
    let end=start+1;
    while(end<scored.length && scored[end].score===scored[start].score) end++;
    for(let j=start;j<end;j++) out[scored[j].i]=(start+end)/(2*scored.length);
    start=end;
  }
  return out;
}

export async function rangeEquity(spot,profiles,situations,samples=320,random=Math.random) {
  const known=new Set([...spot.hole,...spot.board].map(cardIndex));
  const unseen=deck.map((_,i)=>i).filter(i=>!known.has(i));
  const pairs=unseen.flatMap((a,i)=>unseen.slice(i+1).map(b=>[a,b]));
  const lines=decisionsBySeat(spot,profiles,situations);
  const strength={};
  for(const street of new Set(lines.flatMap(line=>(line ?? []).map(d=>d.street)))) {
    strength[street]=await percentiles(pairs,spot.board.slice(0,boardSize[street]));
  }
  const ranges=lines.flatMap((line,seat)=>{
    if(!line) return [];
    const weights=pairs.map((_,i)=>line.reduce((w,d)=>{
      const percentile=strength[d.street][i];
      // Keep a small bluff tail proportional to range width, including for very tight reraises.
      const transition=Math.min(.065,d.width*.25);
      return w*(.04*d.width+.96/(1+Math.exp((percentile-d.width)/transition)));
    },1));
    return [{seat,line,weights,mass:weights.reduce((a,b)=>a+b,0)}];
  });
  let wins=0,total=0;
  for(let n=0;n<samples;n++){
    if(n%8===0) await yieldTurn();
    const used=new Uint8Array(52), opponents=[];
    let sampleWeight=1;
    for(const range of ranges){
      const free=([a,b])=>!used[a] && !used[b];
      let mass=range.mass;
      if(opponents.length) {
        mass=0;
        for(let i=0;i<pairs.length;i++) if(free(pairs[i])) mass+=range.weights[i];
      }
      // Correct the sequential proposal for cards removed by earlier opponents.
      sampleWeight*=mass/range.mass;
      let pick=random()*mass;
      for(let i=0;i<pairs.length;i++) if(free(pairs[i]) && (pick-=range.weights[i])<=0){
        const [a,b]=pairs[i]; used[a]=used[b]=1; opponents.push([deck[a],deck[b]]); break;
      }
    }
    const board=[...spot.board], remaining=unseen.filter(i=>!used[i]);
    while(board.length<5){
      const index=Math.floor(random()*remaining.length);
      board.push(deck[remaining[index]]);
      remaining[index]=remaining[remaining.length-1];
      remaining.pop();
    }
    const hero=evaluateHand([...spot.hole,...board]);
    let tied=1;
    for(const hole of opponents){
      const cmp=compareHands(hero,evaluateHand([...hole,...board]));
      if(cmp<0){tied=0;break;}
      if(cmp===0)tied++;
    }
    if(tied) wins+=sampleWeight/tied;
    total+=sampleWeight;
  }
  return {equityPct:Math.round(100*wins/total),ranges:ranges.map(r=>({seat:r.seat,
    evidence:r.line.map(d=>({street:d.street,situation:d.situation,action:d.kind,estimatedRangePct:Math.round(100*d.width)}))}))};
}
