import { randomBytes, randomInt } from "node:crypto";
import {
  BRAWL_CARDS,
  BRAWL_CARD_MAP,
  BRAWL_DRAFT_MS,
  SQUID_LOSS_THRESHOLD,
} from "./cards.mjs";

const SUIT_LABEL = { S: "♠黑桃", H: "♥红桃", D: "♦方块", C: "♣梅花" };
const RED_SUITS = new Set(["H", "D"]);

const must = (ok, code) => {
  if (!ok) throw new Error(code);
};

function pushEvent(room, kind, text, now) {
  const b = room.brawl;
  if (!b) return;
  b.events ??= [];
  b.events.push({ id: randomBytes(6).toString("hex"), kind, text, at: now });
  if (b.events.length > 6) b.events.splice(0, b.events.length - 6);
}

function drawFourOffers() {
  const pool = [...BRAWL_CARDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 4).map((c) => c.id);
}

/** 初始化独立大乱斗状态（经典房间完全无此字段） */
export function initBrawl(room) {
  room.gameMode = "brawl";
  room.brawl = {
    nextDraftAt: 1,
    draftRound: 0,
    draft: null,
    cards: {},
    streaks: {},
    bombs: {},
    pendingPenalties: {},
    handState: null,
    events: [],
  };
}

/** 每过 5–10 局随机触发一次 4 选 1 选卡；新卡出现时旧卡直接作废 */
export function maybeStartBrawlDraft(s, room, seats, now) {
  if (room.gameMode !== "brawl" || !room.brawl) return false;
  const b = room.brawl;
  if (b.draft) return true;
  const upcomingHand = room.number + 1;
  if (upcomingHand < (b.nextDraftAt ?? 1)) return false;

  // 新一波卡出现，所有旧卡无论是否用完直接作废
  b.cards = {};
  b.draftRound = (b.draftRound ?? 0) + 1;
  const offers = {};
  const picks = {};
  for (const m of seats) {
    const four = drawFourOffers();
    offers[m.id] = four;
    if (s.users[m.id]?.bot) {
      picks[m.id] = four[randomInt(four.length)];
    }
  }
  b.draft = {
    round: b.draftRound,
    until: now + BRAWL_DRAFT_MS,
    offers,
    picks,
  };
  pushEvent(room, "draft", `⚡ 第 ${b.draftRound} 波海克斯技能卡降临！4 选 1（限 2–3 局有效）`, now);

  // 如果全桌都是机器人或已全部选完，立即结算选卡
  if (Object.keys(offers).every((uid) => picks[uid])) {
    finalizeBrawlDraft(s, room, now);
    return false;
  }
  return true;
}

export function finalizeBrawlDraft(s, room, now, displayName) {
  const b = room.brawl;
  if (!b?.draft) return false;
  const { offers, picks } = b.draft;
  for (const [uid, list] of Object.entries(offers)) {
    const chosenId = picks[uid] && list.includes(picks[uid]) ? picks[uid] : list[0];
    const def = BRAWL_CARD_MAP[chosenId];
    if (!def) continue;
    b.cards[uid] = {
      id: def.id,
      remainingHands: def.durationHands,
      remainingUses: def.maxUses,
    };
  }
  b.draft = null;
  // 下一波随机 5–10 局后触发
  const interval = 5 + randomInt(6);
  b.nextDraftAt = room.number + 1 + interval;
  const names = Object.entries(b.cards)
    .slice(0, 3)
    .map(([uid, c]) => `${displayName ? displayName(s.users[uid]) : "玩家"}【${BRAWL_CARD_MAP[c.id]?.name}】`)
    .join(" · ");
  if (names) pushEvent(room, "draft_done", `海克斯选卡完成：${names}`, now);
  return true;
}

export function pickBrawlDraft(s, room, uid, cardId, now, displayName) {
  must(room.gameMode === "brawl" && room.brawl?.draft, "STATE");
  const draft = room.brawl.draft;
  const offered = draft.offers[uid];
  must(Array.isArray(offered) && offered.includes(cardId), "INPUT");
  draft.picks[uid] = cardId;
  if (Object.keys(draft.offers).every((id) => draft.picks[id])) {
    finalizeBrawlDraft(s, room, now, displayName);
  }
  room.version++;
}

export function tickBrawl(s, room, now, displayName) {
  if (room.gameMode !== "brawl" || !room.brawl?.draft) return false;
  if (now >= room.brawl.draft.until) {
    finalizeBrawlDraft(s, room, now, displayName);
    room.version++;
    return true;
  }
  return false;
}

/** 每手发牌后：应用鱿鱼连败 5 局惩罚被动 & 引爆炸弹惩罚 */
export function onBrawlHandStart(s, room, now, displayName) {
  if (room.gameMode !== "brawl" || !room.brawl) return;
  const b = room.brawl;
  b.handState = {
    openHoles: {},
    silenced: {},
    privatePeeks: {},
    suitPeeks: {},
    usedThisHand: {},
    penalties: {},
  };

  for (const uid of room.order) {
    const streak = b.streaks?.[uid] ?? 0;
    const pending = b.pendingPenalties?.[uid];
    if (pending) {
      delete b.pendingPenalties[uid];
      b.handState.penalties[uid] = pending;
      b.handState.openHoles[uid] = [0];
      pushEvent(
        room,
        "squid",
        `💥 炸弹惩罚生效！${displayName(s.users[uid])} 本局强制明牌 1 张且行动时间减半！`,
        now,
      );
      continue;
    }
    if (streak >= SQUID_LOSS_THRESHOLD) {
      const kind = streak % 2 === 1 ? "open_card" : "fast_clock";
      b.handState.penalties[uid] = kind;
      if (kind === "open_card") {
        b.handState.openHoles[uid] = [0];
        pushEvent(
          room,
          "squid",
          `☠ 鱿鱼惩罚！${displayName(s.users[uid])} 已连续 ${streak} 局未胜，本局强制亮出 1 张底牌！`,
          now,
        );
      } else {
        pushEvent(
          room,
          "squid",
          `☠ 鱿鱼惩罚！${displayName(s.users[uid])} 已连续 ${streak} 局未胜，本局行动时间减半！`,
          now,
        );
      }
    }
  }
}

/** 主动发动海克斯技能卡 / 鱿鱼惩罚卡 */
export function castBrawlSkill(s, room, uid, args, now, displayName) {
  must(room.gameMode === "brawl" && room.brawl, "STATE");
  must(["playing", "closing"].includes(room.status) && room.hand && room.hand.street !== "done", "STATE");
  const b = room.brawl;
  const card = b.cards?.[uid];
  must(card && card.remainingHands > 0 && card.remainingUses > 0, "STATE");
  const def = BRAWL_CARD_MAP[card.id];
  must(def && def.kind === "active", "STATE");

  const hs = (b.handState ??= {
    openHoles: {},
    silenced: {},
    privatePeeks: {},
    suitPeeks: {},
    usedThisHand: {},
    penalties: {},
  });
  must(!hs.usedThisHand[uid], "LIMIT");

  const mySeatIdx = room.order.indexOf(uid);
  must(mySeatIdx >= 0 && !room.hand.seats[mySeatIdx]?.folded, "STATE");
  must(def.streets.includes(room.hand.street), "STATE");

  const casterName = displayName(s.users[uid]);
  let targetUid = null;
  let targetSeatIdx = -1;
  if (def.needsTarget) {
    targetUid = typeof args.to === "string" ? args.to : null;
    targetSeatIdx = targetUid ? room.order.indexOf(targetUid) : -1;
    must(
      targetUid &&
        targetUid !== uid &&
        targetSeatIdx >= 0 &&
        !room.hand.seats[targetSeatIdx]?.folded,
      "RECIPIENT",
    );
  }
  const targetName = targetUid ? displayName(s.users[targetUid]) : "";

  switch (def.id) {
    case "mulligan": {
      must(room.hand.deck.length > 0, "STATE");
      const slot = args.index === 1 ? 1 : 0;
      const seat = room.hand.seats[mySeatIdx];
      const oldCard = seat.hole[slot];
      const replacement = room.hand.deck.pop();
      // 将旧牌放回牌堆随机位置，保持 52 张牌完整唯一
      const insertAt = randomInt(room.hand.deck.length + 1);
      room.hand.deck.splice(insertAt, 0, oldCard);
      seat.hole[slot] = replacement;
      pushEvent(room, "skill", `⚡ ${casterName} 发动【起手重铸】，重抽了 1 张底牌！`, now);
      break;
    }
    case "suit_peek": {
      const card0 = room.hand.seats[targetSeatIdx].hole[0];
      (hs.suitPeeks[uid] ??= {})[targetUid] = card0.suit;
      pushEvent(room, "skill", `👁️ ${casterName} 对 ${targetName} 发动了【花色透视】！`, now);
      break;
    }
    case "silence": {
      hs.silenced[targetUid] = room.hand.street;
      pushEvent(room, "skill", `🔇 ${casterName} 发动【沉默领域】，${targetName} 本街禁止加注！`, now);
      break;
    }
    case "river_rewind": {
      must(room.hand.board.length === 5 && room.hand.deck.length > 0, "STATE");
      const oldRiver = room.hand.board[4];
      const newRiver = room.hand.deck.pop();
      const insertAt = randomInt(room.hand.deck.length + 1);
      room.hand.deck.splice(insertAt, 0, oldRiver);
      room.hand.board[4] = newRiver;
      pushEvent(room, "skill", `⏳ ${casterName} 发动【河牌时光机】，全桌重发了第 5 张河牌！`, now);
      break;
    }
    case "open_storm": {
      for (const [i, seat] of room.hand.seats.entries()) {
        if (!seat.folded) {
          hs.openHoles[room.order[i]] = [0];
        }
      }
      pushEvent(room, "skill", `🌪️ ${casterName} 发动【全桌明牌风暴】，全员翻开第 1 张底牌！`, now);
      break;
    }
    case "time_bomb": {
      b.bombs ??= {};
      b.bombs[targetUid] = { countdown: 3, from: uid };
      pushEvent(room, "squid", `💣 ${casterName} 将【定时炸弹】绑在了 ${targetName} 身上（3 局内不赢就爆炸）！`, now);
      break;
    }
    case "glass_bridge": {
      const guess = args.choice;
      must(guess === "red" || guess === "black", "INPUT");
      const targetCard = room.hand.seats[targetSeatIdx].hole[0];
      const isRed = RED_SUITS.has(targetCard.suit);
      const hit = (guess === "red" && isRed) || (guess === "black" && !isRed);
      if (hit) {
        (hs.privatePeeks[uid] ??= {})[targetUid] = [0];
        pushEvent(
          room,
          "squid",
          `💎 ${casterName} 踏过【玻璃桥】押中${guess === "red" ? "红牌" : "黑牌"}，透视了 ${targetName} 的 1 张底牌！`,
          now,
        );
      } else {
        hs.openHoles[uid] = [0];
        pushEvent(
          room,
          "squid",
          `💥 ${casterName} 在【玻璃桥】踩碎玻璃！被迫向全桌公开 1 张底牌！`,
          now,
        );
      }
      break;
    }
    default:
      must(false, "UNKNOWN");
  }

  hs.usedThisHand[uid] = def.id;
  card.remainingUses -= 1;
  if (card.remainingUses <= 0) {
    delete b.cards[uid];
  }
  room.version++;
}

/** 本手结算：更新连败 5 局被动、定时炸弹传花/引爆、扣减技能剩余局数并清理过期卡 */
export function onBrawlHandFinish(s, room, now, displayName) {
  if (room.gameMode !== "brawl" || !room.brawl || !room.hand) return;
  const b = room.brawl;
  const winners = new Set();
  for (const award of room.hand.awards ?? []) {
    if (award.kind === "refund") continue;
    for (const share of award.shares) {
      if (share.amount > 0 && room.order[share.seat]) {
        winners.add(room.order[share.seat]);
      }
    }
  }

  // 1. 鱿鱼连败 5 局被动计数
  b.streaks ??= {};
  for (const uid of room.order) {
    const prev = b.streaks[uid] ?? 0;
    if (winners.has(uid)) {
      b.streaks[uid] = 0;
      if (prev >= SQUID_LOSS_THRESHOLD) {
        pushEvent(room, "recover", `🔥 ${displayName(s.users[uid])} 绝地求生！打破 ${prev} 连败解除鱿鱼惩罚！`, now);
      }
    } else {
      b.streaks[uid] = prev + 1;
    }
  }

  // 2. 定时炸弹传花 / 引爆
  b.bombs ??= {};
  b.pendingPenalties ??= {};
  for (const [holder, bomb] of Object.entries({ ...b.bombs })) {
    const idx = room.order.indexOf(holder);
    if (idx < 0) continue;
    if (winners.has(holder) && room.order.length > 1) {
      const nextUid = room.order[(idx + 1) % room.order.length];
      delete b.bombs[holder];
      b.bombs[nextUid] = { countdown: 3, from: holder };
      pushEvent(
        room,
        "squid",
        `💣 ${displayName(s.users[holder])} 赢牌甩锅！定时炸弹传给了 ${displayName(s.users[nextUid])}！`,
        now,
      );
    } else {
      bomb.countdown -= 1;
      if (bomb.countdown <= 0) {
        delete b.bombs[holder];
        b.pendingPenalties[holder] = "bomb_boom";
        pushEvent(
          room,
          "squid",
          `💥 定时炸弹在 ${displayName(s.users[holder])} 身上引爆！下局触发明牌 + 极速惩罚！`,
          now,
        );
      }
    }
  }

  // 3. 记录本手拥有「顺手牵羊」被动的玩家（结算期免费看全桌手牌+公牌）
  const freeReviewers = [];
  for (const uid of room.order) {
    const c = b.cards?.[uid];
    if (c?.id === "free_review" && c.remainingHands > 0 && c.remainingUses > 0) {
      freeReviewers.push(uid);
      c.remainingUses -= 1;
    }
  }
  if (b.handState) b.handState.freeReviewers = freeReviewers;

  // 4. 所有参与本手的持卡玩家扣减 1 局有效期；到期或次数归零直接作废
  for (const uid of room.order) {
    const c = b.cards?.[uid];
    if (!c) continue;
    c.remainingHands -= 1;
    if (c.remainingHands <= 0 || c.remainingUses <= 0) {
      delete b.cards[uid];
    }
  }
}

export function onBrawlMemberRemoved(room, uid) {
  if (room.gameMode !== "brawl" || !room.brawl) return;
  delete room.brawl.cards?.[uid];
  delete room.brawl.streaks?.[uid];
  delete room.brawl.bombs?.[uid];
  delete room.brawl.pendingPenalties?.[uid];
}

export function suitPeekLabel(suit) {
  return SUIT_LABEL[suit] || suit;
}
