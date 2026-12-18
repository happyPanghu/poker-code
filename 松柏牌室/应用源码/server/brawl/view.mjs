import { BRAWL_CARD_MAP, SQUID_LOSS_THRESHOLD } from "./cards.mjs";
import { suitPeekLabel } from "./engine.mjs";

/** 检查大乱斗玩家在结算期是否享有「顺手牵羊」免费看全桌手牌/公牌 */
export function hasBrawlFreeReview(room, uid) {
  return Boolean(
    room.gameMode === "brawl" &&
      room.hand?.street === "done" &&
      room.brawl?.handState?.freeReviewers?.includes(uid),
  );
}

/** 沉默领域：本街禁止被沉默玩家加注 */
export function applyBrawlLegal(room, uid, legal) {
  if (!legal || room.gameMode !== "brawl" || !room.brawl?.handState || !room.hand) return legal;
  if (room.brawl.handState.silenced?.[uid] === room.hand.street) {
    return { ...legal, canRaise: false };
  }
  return legal;
}

/** 鱿鱼极速惩罚 / 炸弹惩罚：本手该玩家行动时间减半 */
export function brawlTurnSeconds(room, uid) {
  if (room.gameMode !== "brawl" || !room.brawl?.handState) return room.seconds;
  const penalty = room.brawl.handState.penalties?.[uid];
  if (penalty === "fast_clock" || penalty === "bomb_boom") {
    return Math.max(6, Math.floor(room.seconds / 2));
  }
  return room.seconds;
}

/** 返回对 viewer 额外可见的对手底牌（来自全桌明牌风暴 / 鱿鱼明牌惩罚 / 玻璃桥押中） */
export function brawlVisibleHole(room, viewerUid, seatUid, hole) {
  if (room.gameMode !== "brawl" || !room.brawl?.handState || !hole?.length) return [];
  const hs = room.brawl.handState;
  const indices = new Set([
    ...(hs.openHoles?.[seatUid] ?? []),
    ...(hs.privatePeeks?.[viewerUid]?.[seatUid] ?? []),
  ]);
  if (!indices.size) return [];
  return hole.filter((_, j) => indices.has(j));
}

/** 按玩家视角裁剪大乱斗前端展示数据（透视信息严格仅发给本人） */
export function brawlView(s, room, uid) {
  if (room.gameMode !== "brawl" || !room.brawl) return undefined;
  const b = room.brawl;
  const hs = b.handState;
  const myCardRaw = b.cards?.[uid];
  const myCardDef = myCardRaw ? BRAWL_CARD_MAP[myCardRaw.id] : null;
  const live = ["playing", "closing"].includes(room.status) && room.hand && room.hand.street !== "done";
  const myIdx = live ? room.order.indexOf(uid) : -1;
  const myActiveInHand = myIdx >= 0 && !room.hand.seats[myIdx]?.folded;
  const usedThisHand = Boolean(hs?.usedThisHand?.[uid]);
  const canCast = Boolean(
    myCardRaw &&
      myCardDef &&
      myCardDef.kind === "active" &&
      myActiveInHand &&
      !usedThisHand &&
      myCardRaw.remainingHands > 0 &&
      myCardRaw.remainingUses > 0 &&
      myCardDef.streets.includes(room.hand.street),
  );

  const seats = {};
  for (const m of room.members) {
    const raw = b.cards?.[m.id];
    const def = raw ? BRAWL_CARD_MAP[raw.id] : null;
    seats[m.id] = {
      card:
        raw && def
          ? {
              id: def.id,
              name: def.name,
              short: def.short,
              tier: def.tier,
              category: def.category,
              kind: def.kind,
              remainingHands: raw.remainingHands,
              remainingUses: raw.remainingUses,
            }
          : null,
      lossStreak: b.streaks?.[m.id] ?? 0,
      squidThreshold: SQUID_LOSS_THRESHOLD,
      penalty: live ? hs?.penalties?.[m.id] ?? null : null,
      bombCountdown: b.bombs?.[m.id]?.countdown ?? null,
      silenced: Boolean(live && hs?.silenced?.[m.id] === room.hand.street),
    };
  }

  const draft = b.draft
    ? {
        round: b.draft.round,
        until: b.draft.until,
        offers: (b.draft.offers[uid] ?? []).map((id) => BRAWL_CARD_MAP[id]).filter(Boolean),
        picked: b.draft.picks[uid] ?? null,
        total: Object.keys(b.draft.offers).length,
        pickedCount: Object.keys(b.draft.picks).length,
      }
    : null;

  const mySuitPeeks = {};
  if (live && hs?.suitPeeks?.[uid]) {
    for (const [targetId, suit] of Object.entries(hs.suitPeeks[uid])) {
      mySuitPeeks[targetId] = suitPeekLabel(suit);
    }
  }

  return {
    nextDraftIn: Math.max(0, (b.nextDraftAt ?? 1) - (room.number + 1)),
    draft,
    myCard:
      myCardRaw && myCardDef
        ? {
            ...myCardDef,
            remainingHands: myCardRaw.remainingHands,
            remainingUses: myCardRaw.remainingUses,
            usedThisHand,
            canCast,
          }
        : null,
    seats,
    suitPeeks: mySuitPeeks,
    events: (b.events ?? []).slice(-4),
  };
}
