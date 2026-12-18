import { adviceDecision } from "../src/poker/adviceDecision.ts";
import { normalizeAdviceStyle } from "../src/poker/adviceStyle.ts";

// Amounts are street totals, never additional chips. Cap raises at the largest
// opposing stack that can match them; unmatched excess would only be refunded.
export function adviceCandidates(spot,value) {
  const {legal,seats,hero}=spot, own=seats[hero];
  const base=legal.call===0 ? ["X"] : ["F","C"];
  if (!legal.canRaise) return base;
  const matching=Math.max(...seats.filter((s,i)=>i!==hero && !s.folded).map(s=>s.round+s.stack));
  const cap=Math.min(legal.max,matching);
  if (cap<legal.min) {
    return legal.max<=matching && adviceDecision("R"+legal.max,legal) ? [...base,"R"+legal.max] : base;
  }
  const target=own.round+legal.call;
  const potAfterCall=spot.pot+legal.call;
  const unopened=spot.street==="preflop" && Math.max(...seats.map(s=>s.round))<=spot.blinds[1];
  const limpers=unopened ? spot.actions.filter(([seat,street,kind])=>seat!==hero && street==="preflop" && kind==="call").length : 0;
  let amounts;
  if (spot.street==="preflop") {
    if (unopened) amounts=[2.5,3,4].map(n=>(n+limpers)*spot.blinds[1]);
    else {
      const raises=spot.actions.filter(([,street,kind])=>street==="preflop" && kind==="raise");
      const raiser=raises.at(-1)?.[0] ?? seats.findIndex((s,i)=>i!==hero && s.round===target);
      const order=seat=>(seat-(spot.dealer ?? 0)-1+seats.length)%seats.length;
      const inPosition=order(hero)>order(raiser);
      const callers=seats.filter((s,i)=>i!==hero && i!==raiser && !s.folded && s.round===target).length;
      const multipliers=raises.length>=2 ? (inPosition ? [2,2.2,2.5] : [2.2,2.5,2.8]) : (inPosition ? [2.7,3,3.5] : [3.5,4,4.5]);
      const floors=raises.length>=2 ? [0,0,0] : inPosition ? [7,8,9] : [9,10,12];
      amounts=multipliers.map((m,i)=>Math.max(target*m,spot.blinds[1]*floors[i])+callers*target);
    }
    // The user's size setting controls ordinary preflop raises; the model still
    // chooses whether to raise. Do not leak hand strength by changing open size.
    if (value) amounts=[amounts[normalizeAdviceStyle(value).sizing]];
  } else amounts=[1/3,1/2,3/4,1].map(ratio=>target+potAfterCall*ratio);
  const targets=amounts.map(n=>Math.min(cap,Math.max(legal.min,Math.round(n/5)*5)));
  // Offer an effective all-in only when stacks are shallow relative to the pot.
  if (cap-target<=potAfterCall*1.5) targets.push(cap);
  return [...base,...[...new Set(targets)].sort((a,b)=>a-b).map(n=>"R"+n).filter(code=>adviceDecision(code,legal))];
}

export const adviceReasons = {
  value:"偏向价值下注，争取较弱的牌跟注",
  pressure:"结合位置与公开行动，尝试向对手施压",
  draw:"有听牌机会，尝试半诈唬进攻",
  control:"控制底池，保留后续选择",
  price:"结合跟注成本，继续观察后续牌面",
  caution:"当前风险偏高，保留筹码",
};

function hasDraw(spot) {
  if (spot.board.length<3 || spot.board.length>=5) return false;
  const cards=[...spot.board,...spot.hole];
  const flush=spot.hole.some(h=>cards.filter(c=>c.suit===h.suit).length===4);
  const ranks=new Set(cards.map(c=>c.rank));
  if (ranks.has(14)) ranks.add(1);
  const straight=Array.from({length:10},(_,i)=>i+1).some(start=>{
    const run=Array.from({length:5},(_,i)=>start+i);
    return run.filter(r=>ranks.has(r)).length===4 && spot.hole.some(h=>
      (run.includes(h.rank) || (h.rank===14 && run.includes(1))) && !spot.board.some(c=>c.rank===h.rank));
  });
  return flush || straight;
}

// A transparent heuristic fallback, not a solved strategy or a change to equity.
export function localAdvice(spot,equityPct,value,candidates=adviceCandidates(spot,value)) {
  const style=normalizeAdviceStyle(value), opponents=spot.seats.filter((s,i)=>i!==spot.hero && !s.folded).length;
  const raises=candidates.filter(c=>c.startsWith("R"));
  const valueThreshold=([78,64,56])[style.aggression]+Math.max(0,opponents-1)*3;
  const draw=hasDraw(spot);
  const semiBluff=style.bluff>0 && style.aggression>0 && opponents<=2 && draw &&
    equityPct>=([100,43,33])[style.bluff] && spot.legal.call<=spot.pot*.4;
  if (raises.length && (equityPct>=valueThreshold || semiBluff)) {
    const index=Math.round((raises.length-1)*style.sizing/2);
    return {code:raises[index],reason:semiBluff && equityPct<valueThreshold ? "draw" : "value"};
  }
  if (!spot.legal.call) return {code:"X",reason:"control"};
  const margin=([10,5,1])[style.looseness];
  return equityPct>=spot.potOddsPct+margin ? {code:"C",reason:"price"} : {code:"F",reason:"caution"};
}
