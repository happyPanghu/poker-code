import { adviceDecision } from "../src/poker/adviceDecision.ts";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { rangeEquity, tableSamples } from "./advisor-range.mjs";
import { BIG_BLIND, SMALL_BLIND, options } from "../src/poker/table.ts";
import { alias } from "./ops-data.mjs";
import { adviceControls, adviceStyleLabel, normalizeAdviceStyle } from "../src/poker/adviceStyle.ts";
import { adviceCandidates, adviceReasons, localAdvice } from "./advisor-policy.mjs";

export function advisorKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  const files = process.env.POKER_DEEPSEEK_KEY_FILE ? [process.env.POKER_DEEPSEEK_KEY_FILE] : [
    process.env.POKER_DATA && join(process.env.POKER_DATA, "deepseek.key"),
    join(homedir(), ".config/friends-poker-release/deepseek.key"),
  ];
  for (const file of files.filter(Boolean)) {
    try { return readFileSync(file, "utf8").trim(); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return "";
}

// The indexed event log outlives the 50-hand replay window. Only action fields
// are selected, including a deal marker for hands with no voluntary action.
export function styleQuery(uid, cursor) {
  const where = cursor ? " AND (at_ms < ? OR (at_ms = ? AND seq < ?))" : "";
  return {
    sql: "SELECT seq, at_ms, details->>'$.room' AS room, details->>'$.hand' AS hand," +
      " details->>'$.kind' AS kind, details->>'$.street' AS street FROM ops_player_events" +
      " WHERE player_id=? AND category='hand'" + where + " ORDER BY at_ms DESC, seq DESC LIMIT 256",
    params: cursor ? [uid, cursor.at_ms, cursor.at_ms, cursor.seq] : [uid],
  };
}

export async function playerStyle(readRows, uid, liveHand) {
  const hands = new Map();
  let cursor, finished = false;
  while (!finished) {
    const rows = await readRows(uid, cursor);
    for (const row of rows) {
      const id = row.room + "/" + row.hand;
      if (id === liveHand) continue;
      if (!hands.has(id)) {
        if (hands.size === 200) { finished = true; break; }
        hands.set(id, { voluntary:false, raised:false, aggressive:0, decisions:0, folds:0 });
      }
      const h = hands.get(id);
      if (!["raise", "call", "check", "fold"].includes(row.kind)) continue;
      h.decisions++;
      if (row.kind === "raise") h.aggressive++;
      if (row.kind === "fold") h.folds++;
      if (row.street === "preflop") {
        if (row.kind === "raise" || row.kind === "call") h.voluntary = true;
        if (row.kind === "raise") h.raised = true;
      }
    }
    if (rows.length < 256) break;
    cursor = rows.at(-1);
  }
  let voluntary=0, raised=0, aggressive=0, decisions=0, folds=0;
  for (const h of hands.values()) {
    voluntary += Number(h.voluntary); raised += Number(h.raised);
    aggressive += h.aggressive; decisions += h.decisions; folds += h.folds;
  }
  const pct = (n, d) => d ? Math.round(100*n/d) : null;
  return { hands:hands.size, vpipPct:pct(voluntary,hands.size), pfrPct:pct(raised,hands.size),
    raisePct:pct(aggressive,decisions), foldPct:pct(folds,decisions) };
}

// Completed archives are immutable. Cache only anonymous action counts and their owners.
const sampleCache = new Map();
function recentSituations(room, seats) {
  const latest=room.archive?.[0]?.id;
  let entry=sampleCache.get(room.id);
  if (!entry || entry.latest!==latest) {
    entry={latest,...tableSamples(room.archive ?? [])};
    if (sampleCache.size>=256) sampleCache.delete(sampleCache.keys().next().value);
    sampleCache.set(room.id,entry);
  }
  return {seats:seats.map(uid=>entry.byPlayer[uid] ?? {}),table:entry.table};
}

// Snapshot only public bets, actor's own cards and anonymous seat indices.
export function advisorSnapshot(r, player) {
  const t = r.hand;
  const live = t && t.street !== "done";
  const context = {
    room:r.id, number:r.number, liveHand:live ? alias(r.id)+"/"+r.number : null,
    players:[...new Set([...(live ? r.order : []), ...r.members.filter(m=>!m.watching).map(m=>m.id)])],
    lastCompleted:r.archive?.[0]?.id ?? "",
    strategy:normalizeAdviceStyle(player.adviceStyle),
  };
  if (!live || r.order[t.actor] !== player.id || !["playing","closing"].includes(r.status)) return context;
  const legal = options(t);
  const seats = t.seats.map(({stack,round,total,folded})=>({stack,round,total,folded}));
  const pot = seats.reduce((sum,s)=>sum+s.total,0);
  const heroCap = seats[t.actor].total + legal.call;
  const contestable = seats.reduce((sum,s)=>sum+Math.min(s.total,heroCap),0);
  context.turn = t.revision;
  context.situations = recentSituations(r,r.order);
  context.spot = {hero:t.actor, hole:t.seats[t.actor].hole, board:t.board, street:t.street,
    dealer:t.dealer, small:t.small, big:t.big, blinds:[SMALL_BLIND,BIG_BLIND], seats, pot,
    potOddsPct:legal.call ? Math.round(100*legal.call/(contestable+legal.call)) : 0,
    walletOutsideTable:player.balance, legal,
    actions:(r.actions ?? []).map(({seat,street,kind,amount})=>[seat,street,kind,amount])};
  return context;
}

function memo(cache, key, compute) {
  if(cache.has(key)) return cache.get(key);
  if(cache.size>=1024) cache.delete(cache.keys().next().value);
  const promise=compute().catch(error=>{if(cache.get(key)===promise)cache.delete(key);throw error;});
  cache.set(key,promise);
  return promise;
}

const prompt = "你是虚拟筹码无限注德州教练。结合位置、牌面、底池赔率、自己和各对手剩余筹码与投入、有效筹码及本手各街行动，" +
  "依据各座最近最多200手的VPIP、PFR、加注与弃牌频率推断松紧和激进度。situations按座位及全桌列出相似局面的行动次数和机会总数。机会少时参考桌上基线。ranges给出各对手基于公开行动推断的范围依据，equityPct已按这些范围模拟并平分计权，避免重复调整。摊牌权益不能直接当成行动收益。" +
  "strategy是本人的期望打法，profiles是历史实际形象，两者不可混淆。人物名称只是参考模板标签，按提供的四项参数判断，不凭姓名推测额外打法。参与范围影响边缘牌继续倾向；进攻倾向影响主动下注而非跟注；诈唬倾向只在有位置、听牌、阻断或对手可能弃牌等依据时提高施压倾向；下注尺度影响进攻金额。它们不能改变equityPct或对手范围。" +
  "钱包仅作背景，可下注额取桌上筹码。逐一比较candidates里的合法动作及金额，依据底池、有效筹码、对手与strategy选择；不要默认重复同一个加注金额，也不要为变化而强行加注。" +
  "翻牌前普通加注候选已按所选下注尺度、位置和前序下注计算；先按手牌范围、位置、对手行动决定是否进攻，不要因为大尺度而用明显不合适的弱牌进攻。无人入池且自己不是小盲时优先开池或弃牌，不要习惯性平跟；小盲、已有溜入者、面对加注时结合成本和后续位置判断跟注。" +
  '只返回两个字段的JSON对象，格式示例：{"a":"X","r":"control"}。示例仅说明格式，不代表应过牌。a必须原样取自candidates，R后是本街总额而非追加额；r从value、pressure、draw、control、price、caution选择一个简短理由代码。禁止附加文字。';

export function formatAdvice(raw, legal) {
  const decision=adviceDecision(raw?.trim(),legal);
  if (!decision) throw Error("INVALID_ADVICE");
  return decision.label;
}

const reviewPrompt =
  "你是德州扑克赛后复盘教练。你将收到一手已结算牌局中所有玩家的完整底牌、牌型、公共牌、筹码、各街完整行动、各对手近期200手风格（VPIP/PFR/加注/弃牌率）以及本人在本手前的近期输赢与上头程度。" +
  "你的目标是帮助本人减少亏损或增大收益。综合分析自身牌力、有效筹码、对手风格、双方手牌大小和本人是否上头，给出一句精准可行的中文短语建议。" +
  "如果有明显止损或扩利点，直接指明关键街次与动作（例如：翻牌前边缘牌宜弃牌止损、河牌可加注至240榨取价值、连输上头时转牌应控池过牌、对手弃牌率高翻牌可顺势施压）。" +
  "如果本手属于顶级牌型撞强牌的冤家局难以避开，或对手牌太弱不可能多付、价值已打满，请直接给出客观结论（例如：顶级牌力遇冤家牌难以舍弃、价值已打满较难盈利更多、对手牌弱较难盈利更多），切勿强行挑刺。" +
  '只返回JSON对象：{"advice":"一句8到26字的中文短语建议"}。禁止附加解释或换行。';

const RANK_TIER = {
  皇家同花顺: 9,
  同花顺: 8,
  四条: 7,
  葫芦: 6,
  同花: 5,
  顺子: 4,
  三条: 3,
  两对: 2,
  一对: 1,
  高牌: 0,
};

function cardStrengthPreflop(hole) {
  if (!hole || hole.length < 2) return 0;
  const r1 = Math.max(hole[0].rank, hole[1].rank);
  const r2 = Math.min(hole[0].rank, hole[1].rank);
  const pair = r1 === r2;
  const suited = hole[0].suit === hole[1].suit;
  if (pair && r1 >= 11) return 3;
  if (r1 === 14 && r2 >= 12) return 3;
  if (pair && r1 >= 7) return 2;
  if ((r1 === 14 && r2 >= 10) || (r1 >= 12 && r2 >= 11 && suited)) return 2;
  if (pair || (r1 === 14 && suited) || (r1 >= 11 && r2 >= 10)) return 1;
  return 0;
}

export function localHandReview(c, profiles = []) {
  const hero = c.seats[c.hero];
  if (!hero) return "本手未直接参与，可关注对手翻后尺度";
  const net = hero.net;
  const heroTier = RANK_TIER[hero.rank] ?? 0;
  const preStrength = cardStrengthPreflop(hero.hole);
  const opponents = c.seats
    .map((seat, i) => ({ ...seat, idx: i, style: profiles[i] || null }))
    .filter((_, i) => i !== c.hero);
  const bestOpp = opponents.reduce(
    (best, cur) =>
      !best || (RANK_TIER[cur.rank] ?? -1) > (RANK_TIER[best.rank] ?? -1)
        ? cur
        : best,
    null,
  );
  const oppTier = bestOpp ? (RANK_TIER[bestOpp.rank] ?? 0) : 0;
  const tilted = c.tilt.lossStreak >= 2 || c.tilt.recent5Net <= -250;
  const looseOpp = opponents.some((o) => (o.style?.vpipPct ?? 0) >= 48);
  const tightOpp = opponents.some(
    (o) => (o.style?.hands ?? 0) >= 8 && (o.style?.foldPct ?? 0) >= 55,
  );
  const heroLastAct = [...c.actions].reverse().find((a) => a.seat === c.hero);
  const riverActions = c.actions.filter((a) => a.street === "river");
  const heroRaisedRiver = riverActions.some(
    (a) => a.seat === c.hero && a.kind === "raise",
  );
  const suggestBet = Math.max(
    40,
    Math.round((Math.max(40, c.pot) * 0.65) / 10) * 10,
  );

  // 1. 亏损场景：区分冤家牌难以舍弃 vs 上头/弱牌止损
  if (net < 0) {
    if (heroTier >= 3 && oppTier >= heroTier) {
      return "强牌遭遇冤家牌，本手难以舍弃";
    }
    if (heroTier === 2 && oppTier >= 3 && c.pot >= 200) {
      return "两对遇更强成牌，河牌可适度控池";
    }
    if (tilted && preStrength === 0) {
      return "连输易上头，翻牌前边缘牌宜弃牌";
    }
    if (hero.folded && heroLastAct?.street === "preflop") {
      return "翻牌前及时弃牌，已有效控制亏损";
    }
    if (preStrength === 0 && hero.contributed > 60) {
      return "翻牌前起手偏弱，建议直接弃牌止损";
    }
    if (tilted && heroTier <= 1) {
      return "近期波动偏大，弱牌转牌宜早弃止损";
    }
    if (heroTier <= 1 && oppTier >= 2) {
      return tightOpp
        ? "对手偏紧遇重注，转牌宜弃牌止损"
        : "自身牌力偏弱，面对加注宜弃牌止损";
    }
    return "底池赔率不佳，面对持续施压宜早弃";
  }

  // 2. 盈利场景：区分价值打满/对手牌弱难以扩利 vs 可加注扩利
  if (net > 0) {
    const allFoldedPre = c.board.length === 0;
    if (allFoldedPre) {
      return "对手起手偏弱已弃牌，较难盈利更多";
    }
    if (heroTier >= 2 && c.board.length === 5 && !heroRaisedRiver && oppTier >= 1) {
      return `河牌成牌领先，可加注至 ${suggestBet} 扩利`;
    }
    if (heroTier >= 3 && looseOpp && c.board.length >= 4 && net < 200) {
      return `对手偏松跟注多，河牌可下注 ${suggestBet} 扩利`;
    }
    if (oppTier === 0 && heroTier >= 1) {
      return "对手牌力过弱，本手较难盈利更多";
    }
    return "价值已基本打满，本手较难盈利更多";
  }

  // 3. 平局 / 零投入
  if (preStrength >= 2 && hero.folded) {
    return "中强起手牌，翻牌前可主动加注入池";
  }
  return "本手未产生亏损，决策平稳无需硬打";
}

export function createAdvisor(readRows, key, fetchModel=fetch) {
  const styles=new Map(), equities=new Map(), suggestions=new Map();
  async function prepare(c, interactive=false) {
    const ready=c.players.map(()=>null);
    const profiles=Promise.all(c.players.map((uid,i)=>memo(styles,[c.room,c.lastCompleted,uid].join("/"),
      ()=>playerStyle(readRows,uid,c.liveHand)).catch(()=>null).then(profile=>{ready[i]=profile;return profile;})));
    let timer, resolved;
    try {
      resolved=interactive ? await Promise.race([profiles,new Promise(resolve=>{
        timer=setTimeout(()=>resolve([...ready]),250);
      })]) : await profiles;
    } finally { clearTimeout(timer); }

    const equity=c.spot ? await memo(equities,[c.room,c.number,c.turn,JSON.stringify(resolved)].join("/"),
      ()=>rangeEquity(c.spot,resolved,c.situations)) : null;
    return {profiles:resolved,equity};
  }
  async function suggest(c, end) {
    const spot=c.spot, legal=spot.legal;
    const strategy=normalizeAdviceStyle(c.strategy), candidates=adviceCandidates(spot,strategy);
    const label=adviceStyleLabel(strategy);
    const result=(code,reason,source,missingOpponentStyle)=>({missingOpponentStyle,adviceCode:code,
      advice:formatAdvice(code,legal),source,adviceReason:reason,adviceStyleLabel:label});
    const emergency=()=>result(legal.call ? "F" : "X","分析超时，先采用保守参考","local",false);
    if (end<=Date.now()) return emergency();
    let timer, prepared;
    try {
      prepared=await Promise.race([prepare(c,true),new Promise(resolve=>{
        timer=setTimeout(()=>resolve(null),Math.max(0,end-Date.now()));
      })]);
    } finally {clearTimeout(timer);}
    if (!prepared) return emergency();
    const {profiles,equity:{equityPct,ranges}}=prepared;
    const missingOpponentStyle=!spot.seats.some((seat,i)=>i!==spot.hero && !seat.folded && profiles[i]?.hands>0);
    const local=localAdvice(spot,equityPct,strategy,candidates);
    const fallback=result(local.code,adviceReasons[local.reason],"local",missingOpponentStyle);
    function report(raw,selected,source) {
      if (process.env.POKER_ADVICE_DIAGNOSTICS!=="1") return;
      // Public sizing context only: no hole cards, account IDs, tokens or keys.
      console.info(JSON.stringify({event:"advice-sizing",street:spot.street,pot:spot.pot,legal,
        strategy,candidates,modelAction:typeof raw==="string" ? raw.slice(0,32) : null,selected,source}));
    }
    const body=JSON.stringify({model:"deepseek-flash",thinking:{type:"disabled"},temperature:0,
      response_format:{type:"json_object"},max_tokens:64,
      messages:[{role:"system",content:prompt},{role:"user",content:JSON.stringify({
        ...spot,profiles:profiles.slice(0,spot.seats.length),situations:c.situations,ranges,equityPct,candidates,
        strategy:{形象:label,...Object.fromEntries(adviceControls.map(d=>[d.name,d.labels[strategy[d.key]]]))}})}]});
    for (let attempt=0; attempt<2; attempt++) {
      const remaining=Math.floor(end-Date.now());
      if(remaining<200) break;
      try {
        const r=await fetchModel("https://api.deepseek.com/chat/completions",{method:"POST",
          headers:{authorization:"Bearer "+key,"content-type":"application/json"},body,
          signal:AbortSignal.timeout(attempt===0 ? Math.min(2700,remaining) : remaining)});
        if(!r.ok) { if(r.status>=500) continue; break; }
        const data=await r.json();
        const parsed=JSON.parse(data.choices[0].message.content), action=parsed.a?.trim();
        if (!candidates.includes(action)) { report(action,null,"rejected"); continue; }
        const reason=adviceReasons[parsed.r] ?? (action.startsWith("R") ? "结合当前牌局与所选打法进攻" : action==="F" ? adviceReasons.caution : adviceReasons.control);
        report(action,action,"deepseek");
        return result(action,reason,"deepseek",missingOpponentStyle);
      } catch { /* Retry a malformed or delayed reply within the same click budget. */ }
    }
    report(null,local.code,"local");
    return fallback;
  }
  async function reviewHand(c, end) {
    const ready = c.players.map(() => null);
    const profilesPromise = Promise.all(
      c.players.map((uid, i) =>
        memo(styles, ["review", c.handId, uid].join("/"), () =>
          playerStyle(readRows, uid, null),
        )
          .catch(() => null)
          .then((p) => {
            ready[i] = p;
            return p;
          }),
      ),
    );
    let timer, profiles;
    try {
      profiles = await Promise.race([
        profilesPromise,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve([...ready]), 400);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    const fallback = localHandReview(c, profiles);
    if (!key || end <= Date.now()) {
      return { review: fallback, source: "local" };
    }
    const payload = {
      heroSeat: c.hero,
      blinds: [SMALL_BLIND, BIG_BLIND],
      pot: c.pot,
      board: c.board,
      heroTiltHistory: c.tilt,
      seats: c.seats.map((seat, i) => ({
        seat: i,
        isHero: i === c.hero,
        position: seat.position,
        hole: seat.hole,
        rank: seat.rank,
        startStack: seat.startStack,
        endStack: seat.stack,
        contributed: seat.contributed,
        net: seat.net,
        folded: seat.folded,
        style200Hands: profiles[i] || null,
      })),
      actions: c.actions,
    };
    const body = JSON.stringify({
      model: "deepseek-flash",
      thinking: { type: "disabled" },
      temperature: 0.2,
      response_format: { type: "json_object" },
      max_tokens: 96,
      messages: [
        { role: "system", content: reviewPrompt },
        { role: "user", content: JSON.stringify(payload) },
      ],
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = Math.floor(end - Date.now());
      if (remaining < 400) break;
      try {
        const r = await fetchModel("https://api.deepseek.com/chat/completions", {
          method: "POST",
          headers: {
            authorization: "Bearer " + key,
            "content-type": "application/json",
          },
          body,
          signal: AbortSignal.timeout(
            attempt === 0 ? Math.min(4000, remaining) : remaining,
          ),
        });
        if (!r.ok) {
          if (r.status >= 500) continue;
          break;
        }
        const data = await r.json();
        const parsed = JSON.parse(data.choices[0].message.content);
        const advice =
          typeof parsed?.advice === "string"
            ? parsed.advice.replace(/\s+/g, " ").trim().slice(0, 36)
            : "";
        if (advice.length >= 4) {
          return { review: advice, source: "deepseek" };
        }
      } catch {
        // Retry once within remaining budget, then fall back to local review.
      }
    }
    return { review: fallback, source: "local" };
  }
  return {prepare, reviewHand, async suggest(c,end) {
    const cacheKey=JSON.stringify([c.room,c.number,c.turn,c.spot?.hero,normalizeAdviceStyle(c.strategy)]);
    const answer=await memo(suggestions,cacheKey,()=>suggest(c,end));
    // A transient fallback must not permanently hide a recovered model.
    if (answer.source==="local") suggestions.delete(cacheKey);
    return answer;
  }};
}
