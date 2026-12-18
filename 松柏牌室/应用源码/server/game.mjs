import { playerCard, interact } from "./player-card.mjs";
import { BRAWL_ROOM_COST } from "./brawl/cards.mjs";
import {
  castBrawlSkill,
  initBrawl,
  maybeStartBrawlDraft,
  onBrawlHandFinish,
  onBrawlHandStart,
  onBrawlMemberRemoved,
  pickBrawlDraft,
  tickBrawl,
} from "./brawl/engine.mjs";
import {
  applyBrawlLegal,
  brawlTurnSeconds,
  brawlView,
  brawlVisibleHole,
  hasBrawlFreeReview,
} from "./brawl/view.mjs";
import { advisorSnapshot } from "./advisor.mjs";
import { nextRoomTitle } from "./room-names.mjs";
import { roomDeck, countMonsterPairs } from "./deal-policy.mjs";
import { adviceDecision } from "../src/poker/adviceDecision.ts";
import { normalizeAdviceStyle, validAdviceStyle } from "../src/poker/adviceStyle.ts";
import { alias } from "./ops-data.mjs";
import { actionDetails, blinds, eraseHistory, recordDeal, recordEvent, walletDetails } from "./player-history.mjs";
import { seatNumbers, assignSeats } from "./table-seats.mjs";
import { archiveHand, recordChips, roomReport, completedHand, settledCards, rememberHandView, visibleHistory } from "./room-report.mjs";
import { currentHandLabel } from "../src/poker/hand.ts";
import { settlementDelayMs } from "../src/poker/runoutTiming.ts";
import {
  randomInt,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { startHand, options, act, undealtBoard, SMALL_BLIND, BIG_BLIND } from "../src/poker/table.ts";

const id = () => randomBytes(9).toString("hex");
const hash = (x) => createHash("sha256").update(x).digest("hex");
const fail = (code) => {
  throw new Error(code);
};
const must = (ok, code) => {
  if (!ok) fail(code);
};
const integer = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const text = (x, min, max) =>
  typeof x === "string" && x.trim().length >= min && x.trim().length <= max;
const support = (p) =>
  (process.env.POKER_SUPPORT_IDS || "").split(",").includes(p.id);
const passwordMatches = (p, value) =>
  p?.pw &&
  text(value, 8, 80) &&
  timingSafeEqual(scryptSync(value, p.salt, 32), Buffer.from(p.pw, "hex"));
export const blank = () => ({
  users: {},
  sessions: {},
  rooms: {},
  receipts: {},
  reports: [],
});
const REBUY_GRACE_MS = 60000;
export function displayName(user) {
  if (!user) return "—";
  if (user.bot) return user.name;
  if (typeof user.nickname === "string" && user.nickname.trim()) return user.nickname.trim();
  return "牌友" + String(user.id || "").slice(-4);
}
function availableBeans(s, player) {
  let reserved = 0;
  for (const room of roomsFor(s, player.id)) {
    if (room.peekRequests?.some((q) => q.from === player.id && q.status === "pending")) {
      reserved += 1;
    }
  }
  return Math.max(0, (player.beans ?? 0) - reserved);
}
function changeBeans(s, player, amount, kind, now) {
  const balance = (player.beans ?? 0) + amount;
  must(Number.isSafeInteger(balance), "AMOUNT");
  if (amount < 0) must(availableBeans(s, player) >= -amount, "BEANS");
  player.beans = balance;
  recordEvent(player.id, "wallet", now, {kind, amount, balance, currency:"beans"});
}
export function credit(p, amount, kind, ref) {
  must(
    Number.isSafeInteger(p.balance + amount) && p.balance + amount >= 0,
    "BALANCE",
  );
  p.balance += amount;
  const row = { amount, kind, ref, at: Date.now(), balance: p.balance };
  p.ledger.push(row);
  recordEvent(p.id, "wallet", row.at, walletDetails(row));
}
const dayMs = 86400000;
function dueForRenewal(session, now) {
  return session && session.until > now && session.until - now <= dayMs;
}
export function needsSessionWrite(state, token, now) {
  return dueForRenewal(state.sessions[hash(String(token))], now);
}
function signIn(s, p, now) {
  const token = randomBytes(32).toString("hex");
  for (const [k, v] of Object.entries(s.sessions))
    if (v.uid === p.id || v.until <= now) delete s.sessions[k];
  s.sessions[hash(token)] = { uid: p.id, until: now + 7 * dayMs };
  return { token };
}
function roomsFor(s, uid) {
  return Object.values(s.rooms).filter(
    (r) => r.status !== "closed" && r.members.some((m) => m.id === uid),
  );
}
function roomFor(s, uid, preferredId) {
  const all = roomsFor(s, uid);
  if (!all.length) return undefined;
  if (preferredId) {
    const hit = all.find((r) => r.id === preferredId);
    if (hit) return hit;
  }
  return all.at(-1);
}
function refundChips(s, r, uid, amount) {
  if (!amount) return;
  recordChips(s, r, uid, 0, amount);
  credit(s.users[uid], amount, "leave", r.id);
}
function releaseStack(s, r, m, keep) {
  const chips = m.stack + (r.heldStacks?.[m.id] ?? 0);
  if (keep && chips) (r.heldStacks ??= {})[m.id] = chips;
  else {
    delete r.heldStacks?.[m.id];
    refundChips(s, r, m.id, chips);
  }
  m.stack = 0;
}
function closeBalances(s, r) {
  for (const [uid, amount] of Object.entries(r.heldStacks ?? {})) refundChips(s, r, uid, amount);
  delete r.heldStacks;
  r.status = "closed";
}
function remove(s, r, m, keep = false) {
  if (!r.members.includes(m)) return;
  onBrawlMemberRemoved(r, m.id);
  releaseStack(s, r, m, keep);
  r.members = r.members.filter((p) => p !== m);
  if (!r.members.length) {
    if (!Object.keys(r.heldStacks ?? {}).length) r.status = "closed";
  } else if (r.owner === m.id) {
    const humans = r.members.filter((x) => !s.users[x.id].bot);
    const successor = humans.find((x) => x.admin) || humans[0];
    if (successor) r.owner = successor.id;
    else if (!keep) {
      if (r.hand && r.hand.street !== "done") r.status = "closing";
      else for (const bot of [...r.members]) remove(s, r, bot);
    }
  }
}
const occupied = (r) => r.members.filter((m) => !m.watching).length;
const canPlay = (m) => !m.watching && !m.leaving && !m.offlineUntil && m.stack > 0;
const optionKeys = ["title","capacity","startCount","seconds","hours","listed","searchable","approval","peek","botMode","botStyle","bots","botBuyIn","dealMode","dealStrength","autoRevealHoles","autoRevealBoard"];
function roomOptions(s,r) {
  return {title:r.title,capacity:r.capacity,startCount:r.startCount ?? 2,seconds:r.seconds,hours:r.hours ?? 2,
    listed:!!r.listed,searchable:!!r.searchable,approval:!!r.approval,peek:!!r.peek,
    botMode:r.botMode ?? "program",botStyle:normalizeAdviceStyle(r.botStyle),
    bots:r.members.filter(m=>s.users[m.id].bot).length,botBuyIn:r.botBuyIn ?? 800,
    dealMode:r.dealMode ?? "standard",dealStrength:r.dealStrength ?? "medium",
    autoRevealHoles:!!r.autoRevealHoles,autoRevealBoard:!!r.autoRevealBoard};
}
function pendingOptions(r) {
  if(!r.pendingRoomOptions) return null;
  return Object.fromEntries(optionKeys.map(key=>[key,r.pendingRoomOptions[key]]));
}
function dealRule(r) {
  return {dealMode:r.dealMode ?? "standard",dealStrength:r.dealStrength ?? "medium",
    dealPaid:!!r.dealPaid,dealRuleLabel:r.dealMode === "favored" ? "优质起手牌 · 仅2–4人局生效 · 全桌同规则" : "标准随机",
    pendingDealMode:r.pendingRoomOptions?.dealMode,pendingDealStrength:r.pendingRoomOptions?.dealStrength};
}
function applyRoomOptions(s,r,settings,now) {
  const bots=r.members.filter(m=>s.users[m.id].bot);
  for(const bot of bots.slice(settings.bots)) remove(s,r,bot);
  for(const key of optionKeys) if(!["bots","hours"].includes(key)) r[key]=settings[key];
  r.hours=settings.hours;
  if(settings.expiresAt != null) r.expires=settings.expiresAt;
  assignSeats(r);
  const retained=r.members.filter(m=>s.users[m.id].bot);
  for(const member of retained) {
    s.users[member.id].botMode=settings.botMode;
    s.users[member.id].adviceStyle=normalizeAdviceStyle(settings.botStyle);
  }
  for(let i=retained.length;i<settings.bots;i++) addBot(s,r,i,now);
  delete r.pendingRoomOptions;
  r.version++;
}
function applyPendingOptions(s,r,now) {
  if(r.pendingRoomOptions && (!r.hand || r.hand.street === "done")) applyRoomOptions(s,r,r.pendingRoomOptions,now);
}
function canTakePendingSeat(s,r) {
  const pending=r.pendingRoomOptions;
  return !pending || r.members.filter(m=>!m.watching && !s.users[m.id].bot).length < pending.capacity-pending.bots;
}
export const FIRST_HAND_COUNTDOWN_MS = 10000;

function syncStartCountdown(r, now) {
  if (!r || r.testBatch || r.firstCountdownDone) return false;
  if (r.number > 0 || r.status !== "waiting" || r.brawl?.draft) {
    if (r.startCountdownUntil != null) {
      delete r.startCountdownUntil;
      return true;
    }
    return false;
  }
  const ready = r.members.filter(canPlay).length >= (r.startCount ?? 2);
  if (ready) {
    if (r.startCountdownUntil == null) {
      r.startCountdownUntil = now + FIRST_HAND_COUNTDOWN_MS;
      r.nextDeal = Math.max(r.nextDeal ?? 0, r.startCountdownUntil);
      return true;
    }
    return false;
  }
  if (r.startCountdownUntil != null) {
    delete r.startCountdownUntil;
    r.nextDeal = 0;
    return true;
  }
  return false;
}

function deal(s, r, now) {
  applyPendingOptions(s,r,now);
  r.firstCountdownDone = true;
  delete r.startCountdownUntil;
  const slots = seatNumbers(r);
  const seats = r.members.filter(canPlay).sort((a, b) => slots.get(a.id) - slots.get(b.id));
  must(seats.length >= (r.startCount ?? 2), "NEED_TWO");
  if (maybeStartBrawlDraft(s, r, seats, now)) return;
  const prev = r.hand;
  const oldOrder = r.order;
  const ids = seats.map((x) => x.id);
  let dealer = randomInt(seats.length);
  if (prev) {
    const pivot = ids.length === 2 ? prev.big : prev.dealer;
    const lastSeat = r.handSeatNos?.[pivot] ?? slots.get(oldOrder[pivot]);
    let first;
    if (lastSeat != null) {
      first = seats.findIndex(m => slots.get(m.id) > lastSeat);
      if (first < 0) first = 0;
    } else {
      // Legacy hands did not save the physical position of a player who left.
      const survivors = [...oldOrder.slice(pivot + 1), ...oldOrder.slice(0, pivot + 1), ...ids];
      first = ids.indexOf(survivors.find(uid => ids.includes(uid)));
    }
    dealer = ids.length === 2 ? 1 - first : first;
  }
  r.order = ids;
  r.handSeatNos = seats.map(m => slots.get(m.id));
  r.showMasks = {};
  r.reviewBuyers = [];
  delete r.reviewExtended;
  delete r.preselected;
  r.acted = {};
  r.timedOut = {};
  r.peekRequests = [];
  r.extended = [];
  r.actions = [];
  delete r.runoutReveal;
  r.number++;
  const recentMonsters = (r.recentMonsterHands ?? []).reduce((sum, n) => sum + n, 0);
  const deck = roomDeck(seats.length, r.dealMode, r.dealStrength, randomInt, { recentMonsters });
  r.hand = startHand(
    seats.map((x) => ({ name: displayName(s.users[x.id]), stack: x.stack })),
    dealer,
    deck,
  );
  r.handStart = now;
  r.handDealMode = r.dealMode === "favored" && seats.length <= 4 ? "favored" : "standard";
  if (r.handDealMode === "favored") {
    r.recentMonsterHands = [...(r.recentMonsterHands ?? []), countMonsterPairs(deck, seats.length)].slice(-5);
  }
  recordDeal(r, now);
  for (const blind of blinds(r.hand))
    recordEvent(r.order[blind.seat], "hand", now, actionDetails(r.id, r.number, blind, "system"));
  onBrawlHandStart(s, r, now, displayName);
  r.status = "playing";
  r.deadline = now + brawlTurnSeconds(r, r.order[r.hand.actor]) * 1000;
  if (r.hand.street === "done") {
    finish(s, r, now, 0);
  }
}
function stand(s, r, m, keep = false) {
  releaseStack(s, r, m, keep);
  Object.assign(m, {
    watching: true,
    stack: 0,
    ready: false,
    standAfter: false,
  });
  delete m.seatNo;
  delete m.rebuyUntil;
  delete m.offlineUntil;
  delete m.idleHands;
}
function finish(s, r, now, prevBoardCount = r.hand?.board.length ?? 0) {
  const t = r.hand;
  for (const [i, seat] of t.seats.entries()) {
    const m = r.members.find((m) => m.id === r.order[i]);
    if (!m) continue;
    m.stack = seat.stack;
    if (m.pendingTopup) {
      m.stack += m.pendingTopup;
      delete m.pendingTopup;
    }
    if (!s.users[m.id].bot && !m.leaving && !m.standAfter) {
      if (r.acted?.[m.id]) m.idleHands = 0;
      else if (m.stack > 0 && r.timedOut?.[m.id]) {
        m.idleHands = (m.idleHands ?? 0) + 1;
        if (m.idleHands >= 3) m.offlineUntil = now + 120000;
      }
    }
    if (m.stack === 0) {
      m.ready = false;
      m.rebuyUntil = now + REBUY_GRACE_MS;
    }
  }
  const runout = undealtBoard(t);
  const history = {
    id: r.id + "-" + r.number,
    endedAt: now, dealer: t.dealer, small: t.small, big: t.big,
    room: r.title,
    board: t.board,
    runout,
    ...(r.autoRevealHoles && { autoRevealHoles: true }),
    ...(r.autoRevealBoard && runout.length > 0 && { autoRunoutCards: runout }),
    dealtHoles: t.seats.map(seat=>seat.hole),
    awards: t.awards,
    seats: t.seats.map((p, i) => ({
      name: displayName(s.users[r.order[i]]),
      uid: r.order[i],
      contributed: p.total, avatar: s.users[r.order[i]].avatar,
      stack: p.stack,
      folded: p.folded,
    })),
    actions: r.actions,
  };
  const shown = t.seats.filter((p) => !p.folded).length > 1;
  const publicHoles = r.autoRevealHoles
    ? t.seats.map((seat) => seat.hole)
    : t.seats.map((seat, i) => shown && !seat.folded
      ? seat.hole : seat.hole.filter((_, j) => (r.showMasks?.[r.order[i]] ?? 0) & (1 << j)));
  archiveHand(s, r, {
    ...history,
    ranks: t.seats.map(seat => currentHandLabel(seat.hole, t.board)),
    holes: publicHoles,
  });
  for (const [i, uid] of r.order.entries()) {
    if (r.testBatch && s.users[uid].bot) continue; // Test bots have no personal account. The table retains the public hand.
    const record = {
      ...history,
      holes: t.seats.map((p, j) =>
        i === j ? p.hole : publicHoles[j],
      ),
    };
    const user = s.users[uid];
    user.history.unshift(record);
    user.history.length = Math.min(user.history.length, 50);
  }
  const nextDealDelay = settlementDelayMs({
    prevBoardCount,
    finalBoardCount: t.board.length,
    showdown: shown,
    autoReveal: r.autoRevealHoles || r.autoRevealBoard,
  });
  if (shown && t.board.length > prevBoardCount) {
    r.runoutReveal = { hand: r.number, from: prevBoardCount, startedAt: now };
  } else {
    delete r.runoutReveal;
  }
  r.nextDeal = now + nextDealDelay;
  onBrawlHandFinish(s, r, now, displayName);
  for (const m of r.members)
    if (m.standAfter && !m.leaving && r.status !== "closing") stand(s, r, m, true);
  const closing = r.status === "closing";
  if (closing) {
    for (const m of r.members) (r.viewers ??= {})[m.id] = true;
  }
  for (const m of [...r.members])
    if (m.leaving || closing) remove(s, r, m, false);
  if (closing) closeBalances(s, r);
  else if (r.status !== "closed") r.status = "waiting";
  r.deadline = null;
  r.remaining = null;
}
function extendReview(room, now) {
  if (room.reviewExtended || room.reviewBuyers?.length) return;
  room.reviewExtended = true;
  room.nextDeal = Math.max(room.nextDeal, now) + 3000;
}
// A player's previous action price stays fixed while the action passes between
// other seats. It changes when that player acts, even if a later raise reopens play.
function preselectSeat(r, member) {
  if (!member || member.watching || member.leaving || member.standAfter ||
      !["playing", "closing"].includes(r.status) || !r.hand || r.hand.street === "done") return null;
  const seat = r.hand.seats[r.order.indexOf(member.id)];
  return seat && !seat.folded && seat.stack > 0 ? seat : null;
}
function selectedChoice(r, uid) {
  const choice = r.preselected?.[uid];
  return choice === "fold-after-raise" ? "fold" : choice ?? null;
}

function move(s, r, action, now, source = "player") {
  while (true) {
    const t = r.hand;
    if (action.kind === "raise") {
      must(applyBrawlLegal(r, r.order[t.actor], options(t)).canRaise, "ACTION");
    }
    const prevBoard = t.board.length;
    const next = act(t, t.actor, action);
    r.actions.push({ ...next.last, street: t.street, at: now });
    recordEvent(r.order[t.actor], "hand", now, actionDetails(r.id, r.number, r.actions.at(-1), source));
    r.hand = next;
    r.version++;
    if (next.street !== t.street) delete r.preselected;
    else if (next.last.kind === "raise" && r.preselected) {
      for (const [uid, choice] of Object.entries(r.preselected)) {
        if (choice === "check") delete r.preselected[uid];
      }
    }
    if (next.street === "done") {
      finish(s, r, now, prevBoard);
      return;
    }
    r.deadline = now + brawlTurnSeconds(r, r.order[next.actor]) * 1000;
    const uid = r.order[next.actor];
    const choice = r.preselected?.[uid];
    if (!choice) return;
    delete r.preselected[uid];
    const kind = choice === "check" ? (options(next).call === 0 ? "call" : null)
      : "fold";
    if (!kind) return;
    (r.acted ??= {})[uid] = true;
    source = "preselect";
    action = { kind };
  }
}
function close(s, r, now) {
  if (r.hand && r.hand.street !== "done") {
    if (r.status === "paused") r.deadline = now + Math.max(1, r.remaining);
    r.remaining = null;
    r.status = "closing";
    return;
  }
  for (const m of r.members) (r.viewers ??= {})[m.id] = true;
  for (const m of [...r.members]) remove(s, r, m);
  closeBalances(s, r);
}
function dissolve(s, r) {
  if (r.hand && r.hand.street !== "done") {
    for (const [i, seat] of r.hand.seats.entries()) {
      const uid = r.order[i];
      const m = r.members.find((x) => x.id === uid);
      if (m) {
        m.stack = seat.stack + seat.total + (m.pendingTopup ?? 0);
        delete m.pendingTopup;
      } else if (s.users[uid] && seat.total > 0) {
        credit(s.users[uid], seat.total, "leave", r.id);
      }
    }
  }
  for (const m of r.members) {
    if (m.pendingTopup) {
      m.stack += m.pendingTopup;
      delete m.pendingTopup;
    }
  }
  for (const m of [...r.members]) {
    const chips = m.stack + (r.heldStacks?.[m.id] ?? 0);
    delete r.heldStacks?.[m.id];
    if (chips > 0 && s.users[m.id]) credit(s.users[m.id], chips, "leave", r.id);
    m.stack = 0;
  }
  for (const [uid, amount] of Object.entries(r.heldStacks ?? {})) {
    if (amount > 0 && s.users[uid]) credit(s.users[uid], amount, "leave", r.id);
  }
  for (const u of Object.values(s.users)) {
    if (u.invites?.length) u.invites = u.invites.filter((x) => x.room !== r.id);
    if (u.history?.length) u.history = u.history.filter((h) => !h.id.startsWith(r.id + "-"));
    if (u.handViews) {
      for (const key of Object.keys(u.handViews)) {
        if (key.startsWith(r.id + "-")) delete u.handViews[key];
      }
    }
  }
  r.members = [];
  r.pending = {};
  r.hand = null;
  r.order = [];
  r.actions = [];
  r.book = {};
  r.archive = [];
  r.viewers = {};
  delete r.heldStacks;
  r.dissolved = true;
  r.status = "closed";
  r.deadline = null;
  r.remaining = null;
  r.version++;
}
export function aiBotTurns(s, now = Date.now()) {
  return Object.values(s.rooms).flatMap(r => {
    if (r.botMode !== "ai" || !r.aiBotsPaid || !["playing","closing"].includes(r.status) ||
        !r.hand || r.hand.street === "done" || r.deadline <= now ||
        now < r.deadline - r.seconds * 1000 + 700) return [];
    const player = s.users[r.order[r.hand.actor]];
    if (!player?.bot) return [];
    return [{...advisorSnapshot(r,player), uid:player.id, deadline:r.deadline}];
  });
}
export function applyAiBotAction(s, context, result, now = Date.now()) {
  const r = s.rooms[context.room];
  if (!r || r.botMode !== "ai" || !r.aiBotsPaid || !["playing","closing"].includes(r.status) ||
      r.number !== context.number || r.hand?.revision !== context.turn ||
      r.order[r.hand.actor] !== context.uid || !s.users[context.uid]?.bot ||
      r.deadline !== context.deadline || r.deadline <= now) return false;
  const legal = options(r.hand);
  const decision = adviceDecision(result?.adviceCode,legal);
  const action = decision?.action ?? {kind:legal.call ? "fold" : "call"};
  r.lastBotSource = decision && result?.source === "deepseek" ? "deepseek" : "local";
  move(s,r,action,now,r.lastBotSource === "deepseek" ? "ai-bot" : "ai-bot-fallback");
  return true;
}
export function tick(s, now, transferAfter = 0, selected) {
  let changed = false;
  for (const r of selected ? selected.map(id=>s.rooms[id]) : Object.values(s.rooms)) {
    if (r.status === "closed") continue;
    if(r.status === "waiting" && r.pendingRoomOptions) {
      applyPendingOptions(s,r,now);
      changed=true;
    }
    // Legacy club tables settle through the same close path as expired rooms.
    if ((r.club || r.expires <= now) && r.status !== "closing") {
      close(s, r, now);
      r.version++;
      changed = true;
    }
    if (r.status === "closed") continue;
    if (r.status !== "closing") {
      for (const m of [...r.members]) {
        if (!m.watching && m.offlineUntil && now >= m.offlineUntil) {
          remove(s, r, m, false);
          r.version++;
          changed = true;
          continue;
        }
        if (m.watching || m.leaving || m.stack !== 0) continue;
        if (m.rebuyUntil == null) m.rebuyUntil = now + REBUY_GRACE_MS;
        else if (now >= m.rebuyUntil && !(r.testBatch && s.users[m.id].bot)) remove(s, r, m, false);
        else continue;
        r.version++;
        changed = true;
      }
    }
    const owner = s.users[r.owner];
    if (!r.testBatch && owner && now >= transferAfter && now - owner.seen >= 300000) {
      const online = r.members.filter(
        (m) =>
          !s.users[m.id].bot &&
          m.id !== r.owner &&
          now - s.users[m.id].seen < 30000,
      );
      if (online.length) {
        r.owner = (online.find((m) => m.admin) || online[0]).id;
        r.version++;
        changed = true;
      }
    }
    const hasAudience = !!r.testBatch || !r.members.some(m => s.users[m.id].bot) ||
      r.members.some(m => !s.users[m.id].bot && now - s.users[m.id].seen < 60000);
    if (r.status === "waiting" && tickBrawl(s, r, now, displayName)) {
      changed = true;
    }
    if (r.status === "waiting" && hasAudience && syncStartCountdown(r, now)) {
      r.version++;
      changed = true;
    }
    if (r.status === "waiting" && !r.brawl?.draft && hasAudience && now >= (r.nextDeal ?? 0)) {
      for (const m of r.members) {
        if (m.watching || !s.users[m.id].bot || m.stack !== 0) continue;
        const bot = s.users[m.id];
        const refill = r.botBuyIn ?? 800;
        credit(bot, refill, "practice-credit", r.id);
        recordChips(s, r, m.id, refill, 0);
        credit(bot, -refill, "buyin", r.id);
        m.stack = refill;
        delete m.rebuyUntil;
        m.ready = true;
        changed = true;
      }
      if (
        r.members.filter(canPlay).length >= (r.startCount ?? 2)
      ) {
        deal(s, r, now);
        r.version++;
        changed = true;
        continue;
      }
    }
    if (
      ["playing", "closing"].includes(r.status) &&
      s.users[r.order[r.hand.actor]]?.bot &&
      r.botMode !== "ai" &&
      now >= r.deadline - brawlTurnSeconds(r, r.order[r.hand.actor]) * 1000 + 1400
    ) {
      const legal = applyBrawlLegal(r, r.order[r.hand.actor], options(r.hand));
      const roll = randomInt(100);
      const action =
        legal.canRaise && legal.min <= legal.max && roll < 12
          ? { kind: "raise", to: legal.min }
          : { kind: legal.call > 20 && roll > 78 ? "fold" : "call" };
      move(s, r, action, now, "bot");
      changed = true;
      continue;
    }
    if (
      r.deadline != null &&
      r.deadline <= now &&
      ["playing", "closing"].includes(r.status)
    ) {
      (r.timedOut ??= {})[r.order[r.hand.actor]] = true;
      move(s, r, { kind: options(r.hand).call ? "fold" : "call" }, now, "timeout");
      changed = true;
    }
  }
  return changed;
}
function lastRefund(room, player) {
  if (player.bot || room.heldStacks?.[player.id]) return;
  const entry = player.ledger.findLast(row => row.ref === room.id && (row.kind === "buyin" || row.kind === "leave"));
  if (entry?.kind === "leave" && entry.amount > 0) return entry.amount;
}
function checkBuyIn(room, player, amount) {
  const refund = lastRefund(room, player);
  if (refund != null) must(amount === refund, "STALE");
  else if (player.bot) must(amount === (room.botBuyIn ?? 800), "BUYIN");
  else must(integer(amount, Math.max(400, room.botBuyIn ?? 400), 10000), "BUYIN");
  must(player.balance >= amount, "BALANCE");
}
function takeStack(s, r, p, buy) {
  const held = r.heldStacks?.[p.id];
  if (held) {
    delete r.heldStacks[p.id];
    return held;
  }
  checkBuyIn(r, p, buy);
  recordChips(s, r, p.id, buy, 0);
  credit(p, -buy, "buyin", r.id);
  return buy;
}
function join(s, p, r, buy, watching = false, newBot = false) {
  must(!r.club, "UNAVAILABLE");
  if (!newBot) must(!r.members.some((m) => m.id === p.id), "ALREADY_SEATED");
  must(
    !["closed", "closing"].includes(r.status) && !r.blocked.includes(p.id),
    "UNAVAILABLE",
  );
  if (watching) {
    must(r.members.length - occupied(r) < 30, "FULL");
    buy = 0;
  } else {
    must(occupied(r) < r.capacity, "FULL");
    if(!p.bot) must(canTakePendingSeat(s,r),"FULL");
    buy = takeStack(s, r, p, buy);
  }
  if (!p.bot && !r.members.some(m => m.id === r.owner)) r.owner = p.id;
  r.members.push({
    id: p.id,
    stack: buy,
    watching,
    ready: false,
    admin: false,
    leaving: false,
  });
  assignSeats(r);
  p.invites = p.invites.filter((x) => x.room !== r.id);
  if (watching) (r.viewers ??= {})[p.id] = true;
  delete r.pending[p.id];
  r.version++;
}
function makeRoom(s, a, owner, startCount, botBuyIn, now) {
  let code;
  do {
    code = randomBytes(4).toString("hex").toUpperCase();
  } while (Object.values(s.rooms).some((x) => x.code === code));
  const room = {
    id: id(),
    title: a.title.trim(),
    autoTitle: a.autoTitle ? a.title.trim() : undefined,
    botMode: a.botMode ?? "program",
    botStyle: normalizeAdviceStyle(a.botStyle),
    aiBotsPaid: a.botMode === "ai",
    dealMode: a.dealMode ?? "standard",
    dealStrength: a.dealStrength ?? "medium",
    dealPaid: a.dealMode === "favored",
    autoRevealHoles: !!a.autoRevealHoles,
    autoRevealHolesPaid: !!a.autoRevealHoles,
    autoRevealBoard: !!a.autoRevealBoard,
    autoRevealBoardPaid: !!a.autoRevealBoard,
    code,
    capacity: a.capacity,
    botBuyIn,
    seconds: a.seconds,
    hours: a.hours,
    createdAt: now,
    expires: now + a.hours * 3600000,
    owner,
    startCount,
    nextDeal: now,
    peek: !!a.peek,
    peekRequests: [],
    searchable: a.searchable === undefined || a.searchable === true,
    listed: a.listed === undefined || a.listed === true,
    approval: !!a.approval,
    blocked: [],
    members: [],
    pending: {},
    status: "waiting",
    hand: null,
    order: [],
    number: 0,
    version: 0,
    actions: [],
    book: {},
    archive: [],
  };
  s.rooms[room.id] = room;
  return room;
}
// Local operator fixture. Each table owns eight actual bot seats and zero synthetic spectators.
export function seedHundredPointRoom(s, batch, number, now) {
  const existing=Object.values(s.rooms).find(r=>r.testBatch===batch && r.testOrdinal===number);
  if(existing) return false;
  const title='百筹测试桌'+String(number).padStart(3,'0');
  const r=makeRoom(s,{title,capacity:8,seconds:20,hours:1},null,8,100,now);
  r.testBatch=batch;
  r.testOrdinal=number;
  for(let i=0;i<8;i++) addBot(s,r,i,now);
  r.owner=r.members[0].id;
  return true;
}
function addBot(s, room, i, now) {
  const buy = room.botBuyIn ?? 800;
  const uid = id();
  const bot = {
    id: uid,
    name: "陪练" + (i + 1) + "·" + uid.slice(-5),
    bot: true,
    botMode: room.botMode ?? "program",
    adviceStyle: normalizeAdviceStyle(room.botStyle),
    avatar: i,
    balance: buy,
    ledger: [],
    history: [],
    invites: [],
    seen: now,
  };
  s.users[uid] = bot;
  join(s, bot, room, buy, false, true);
  room.members.at(-1).ready = true;
}
function canReadFinal(room, p) {
  if (!room || room.status !== "closed" || room.club || room.dissolved) return false;
  return !!(room.viewers?.[p.id] || room.book?.[p.id] ||
    (!room.book && p.ledger.some(row => row.kind === "buyin" && row.ref === room.id)));
}
export function profile(s, p, focusRoomId) {
  const activeRooms = roomsFor(s, p.id);
  const room = roomFor(s, p.id, focusRoomId);
  return {
    id: p.id,
    nextRoomTitle: nextRoomTitle(s),
    name: p.name,
    nickname: p.nickname || "",
    displayName: displayName(p),
    avatar: p.avatar,
    adviceStyle: normalizeAdviceStyle(p.adviceStyle),
    member: !!p.member,
    myReports: s.reports
      .filter((x) => x.uid === p.id)
      .slice(-20)
      .reverse()
      .map((x) => ({
        id: x.id,
        reason: x.reason,
        reply: x.reply,
        at: x.at,
      })),
    support: support(p),
    closedTables: Object.values(s.rooms)
      .filter((room) => canReadFinal(room,p))
      .slice(-30)
      .reverse()
      .map((x) => ({ id: x.id, title: x.title, number: x.number })),
    retainedTables: Object.values(s.rooms).filter(r => r.heldStacks?.[p.id] && !activeRooms.some(a => a.id === r.id) && !["closed","closing"].includes(r.status))
      .map(r => ({id:r.id, title:r.title, chips:r.heldStacks[p.id]})),
    myRooms: activeRooms.map((x) => {
      const member = x.members.find((m) => m.id === p.id);
      const t = x.hand;
      const pos = member?.watching ? -1 : x.order.indexOf(p.id);
      const myTurn = !!t && t.street !== "done" && t.actor === pos && pos >= 0 && ["playing", "closing"].includes(x.status);
      return {
        id: x.id,
        title: x.title,
        code: x.code,
        gameMode: x.gameMode ?? "classic",
        status: x.status,
        count: occupied(x),
        capacity: x.capacity,
        number: x.number,
        watching: !!member?.watching,
        stack: member?.stack ?? 0,
        myTurn,
        ...dealRule(x),
        autoRevealHoles: !!x.autoRevealHoles,
        autoRevealBoard: !!x.autoRevealBoard,
      };
    }),
    publicTables: Object.values(s.rooms)
      .filter(
        (x) =>
          x.listed &&
          !x.club &&
          !["closed", "closing"].includes(x.status) &&
          !x.blocked.includes(p.id),
      )
      .slice(-30)
      .reverse()
      .map((x) => ({
        id: x.id,
        title: x.title,
        gameMode: x.gameMode ?? "classic",
        count: occupied(x),
        capacity: x.capacity,
        status: x.status,
        approval: x.approval,
        inRoom: x.members.some((m) => m.id === p.id),
        autoRevealHoles: !!x.autoRevealHoles,
        autoRevealBoard: !!x.autoRevealBoard,
        ...dealRule(x),
      })),
    balance: p.balance,
    beans: p.beans ?? 0,
    availableBeans: availableBeans(s, p),
    gifts: (p.gifts || []).map((g) => ({
      id: g.id,
      amount: g.amount,
      from: displayName(s.users[g.sender]),
    })),
    ledger: p.ledger.slice(-30).reverse(),
    history: p.history.map((h) => {
      const roomId = h.id.slice(0, h.id.lastIndexOf("-"));
      return visibleHistory(h, p, h, {
        fullHoles: true,
        state: s,
        room: s.rooms[roomId],
      });
    }),
    invites: p.invites.filter(
      (x) =>
        s.rooms[x.room] &&
        !s.rooms[x.room].club &&
        !["closing", "closed"].includes(s.rooms[x.room].status),
    ),
    room: room ? view(s, room, p.id) : null,
  };
}
// A raise records the street target, while a call records the additional chips paid.
function streetWagers(t, actions) {
  const wagers = [];
  if (!t || t.street === "done") return wagers;
  const totals = t.seats.map((p, i) => {
    if (t.street !== "preflop") return 0;
    const blind = i === t.small ? SMALL_BLIND : i === t.big ? BIG_BLIND : 0;
    return Math.min(blind, p.round);
  });
  for (const a of actions) {
    if (a.street !== t.street || (a.kind !== "raise" && a.kind !== "call")) continue;
    const paid = a.kind === "raise" ? a.amount - totals[a.seat] : a.amount;
    totals[a.seat] += paid;
    wagers[a.seat] = { kind: a.kind, paid, allIn: a.allIn };
  }
  return wagers;
}
function view(s, r, uid) {
  const positions = seatNumbers(r);
  const t = r.hand;
  const pos = r.members.find((m) => m.id === uid)?.watching
    ? -1
    : r.order.indexOf(uid);
  const wagers = streetWagers(t, r.actions ?? []);
  const publicShow =
    t?.street === "done" && t.seats.filter((x) => !x.folded).length > 1;
  const role = r.members.find((m) => m.id === uid);
  const pending = t && t.actor !== pos ? preselectSeat(r, role) : null;
  const brawlFree = hasBrawlFreeReview(r, uid);
  const reviewed = t?.street === "done" && (brawlFree || !!r.autoRevealHoles || !!r.reviewBuyers?.includes(uid) || !!s.users[uid]?.handViews?.[r.id+"-"+r.number]?.holes);
  const autoRunout = t?.street === "done" && (r.autoRevealBoard || brawlFree) ? undealtBoard(t) : [];
  const hand = t
    ? {
        street: t.street,
        actor: t.actor,
        revision: t.revision,
        turnSince: r.actions?.at(-1)?.at ?? r.handStart,
        board: t.board,
        awards: t.awards,
        last: t.last,
        dealer: t.dealer,
        small: t.small,
        big: t.big,
        seats: t.seats.map((x, i) => ({
          id: r.order[i],
          ...(reviewed && {reviewSeat:{id:r.order[i], avatar:s.users[r.order[i]]?.avatar,
            seatNo:r.handSeatNos?.[i] ?? positions.get(r.order[i])}}),
          name: displayName(s.users[r.order[i]]),
          stack: x.stack,
          round: x.round,
          wager: wagers[i],
          total: x.total,
          folded: x.folded,
          hole:
            i === pos ||
            reviewed ||
            (publicShow && !x.folded) ||
            (t.street === "done" &&
              (r.peekRequests || []).some(
                (q) =>
                  q.from === uid &&
                  q.to === r.order[i] &&
                  q.status === "granted",
              ))
              ? x.hole
              : t.street === "done"
                ? x.hole.filter((_, j) => (r.showMasks?.[r.order[i]] ?? 0) & (1 << j))
                : brawlVisibleHole(r, uid, r.order[i], x.hole),
        })),
        pos,
        preselect: pending ? {
          faced: pending.faced,
          canCheck: pending.round >= t.bet,
          selected: selectedChoice(r, uid),
        } : undefined,
        legal:
          t.actor === pos && pos >= 0 && t.street !== "done"
            ? applyBrawlLegal(r, uid, options(t))
            : null,
      }
    : null;
  return {
    id: r.id,
    title: r.title,
    code: r.code,
    gameMode: r.gameMode ?? "classic",
    ...(r.gameMode === "brawl" ? { brawl: brawlView(s, r, uid) } : {}),
    reviewAvailable: !!r.reviewBuyers && t?.street === "done" && r.status === "waiting",
    reviewed,
    reviewUntil: r.nextDeal,
    runoutReveal: r.runoutReveal?.hand === r.number ? r.runoutReveal : null,
    runoutCards: t?.street === "done"
      ? (s.users[uid]?.handViews?.[r.id + "-" + r.number]?.runoutCards ?? (autoRunout.length ? autoRunout : undefined))
      : undefined,
    autoRevealHoles: !!r.autoRevealHoles,
    autoRevealHolesPaid: !!r.autoRevealHolesPaid,
    autoRevealBoard: !!r.autoRevealBoard,
    autoRevealBoardPaid: !!r.autoRevealBoardPaid,
    showMask: r.showMasks?.[uid] ?? 0,
    autoDeal: true,
    startCount: r.startCount ?? 2,
    startCountdownUntil:
      r.number === 0 && r.status === "waiting" && !r.brawl?.draft
        ? (r.startCountdownUntil ?? null)
        : null,
    seated: occupied(r),
    owner: r.owner,
    status: r.status,
    version: r.version,
    deadline: r.deadline,
    remaining: r.remaining,
    peek: !!r.peek,
    requests: (r.peekRequests || []).filter(
      (q) => q.to === uid || q.from === uid,
    ),
    extended: (r.extended || []).includes(uid),
    extensionSeconds: r.seconds,
    heldStack: r.heldStacks?.[uid] ?? 0,
    refundedStack: role?.watching ? lastRefund(r, s.users[uid]) : undefined,
    allowPendingTopup: true,
    capacity: r.capacity,
    options:roomOptions(s,r),
    pendingRoomOptions:pendingOptions(r),
    ...dealRule(r),
    handDealMode:r.handDealMode ?? "standard",
    botMode: r.botMode ?? "program",
    botStyle: normalizeAdviceStyle(r.botStyle),
    aiBotsPaid: !!r.aiBotsPaid,
    lastBotSource: r.lastBotSource,
    seconds: r.seconds,
    expires: r.expires,
    searchable: r.searchable,
    listed: !!r.listed,
    approval: r.approval,
    number: r.number,
    hand,
    reaction: r.reaction && !s.users[uid]?.playerPrefs?.[r.reaction.from]?.muted ? r.reaction : undefined,
    recentActions: (r.actions || []).slice(-8).map((a, i, arr) => ({
      ...a,
      seq: r.actions.length - arr.length + i + 1,
    })),
    members: r.members.map((m) => {
      const entry = r.book?.[m.id];
      const net = entry
        ? entry.returned + (r.heldStacks?.[m.id] ?? 0) + m.stack + (m.pendingTopup ?? 0) - entry.brought
        : 0;
      return {
        ...m,
        net,
        seatNo: positions.get(m.id),
        bot: !!s.users[m.id].bot,
        botMode: s.users[m.id].bot ? r.botMode ?? "program" : undefined,
        avatar: s.users[m.id].avatar,
        name: displayName(s.users[m.id]),
      };
    }),
    pending:
      r.owner === uid || role?.admin
        ? Object.keys(r.pending).map((id) => ({ id, name: displayName(s.users[id]) }))
        : [],
  };
}
export function execute(s, cmd, now = Date.now(), capabilities = {}) {
  const { op, args: a = {}, token } = cmd;
  if (["register", "login", "recover"].includes(op)) {
    must(text(a.name, 2, 20) && text(a.password, 8, 80), "CREDENTIALS");
    const name = a.name.trim();
    let p = Object.values(s.users).find(
      (x) => x.name.toLowerCase() === name.toLowerCase(),
    );
    if (op === "register") {
      must(!p, "NAME_TAKEN");
      const salt = id(),
        uid = id();
      p = {
        id: uid,
        name,
        ...(a.nickname != null && text(a.nickname, 2, 12) ? { nickname: a.nickname.trim() } : {}),
        salt,
        pw: scryptSync(a.password, salt, 32).toString("hex"),
        balance: 0,
        ledger: [],
        history: [],
        invites: [],
        seen: now,
      };
      s.users[uid] = p;
      credit(p, 10000, "welcome", uid);
    } else if (op === "recover") {
      must(
        p?.pw &&
          p.recovery &&
          typeof a.code === "string" &&
          /^[a-f0-9]{32}$/i.test(a.code) &&
          timingSafeEqual(
            Buffer.from(p.recovery, "hex"),
            Buffer.from(hash(a.code.toLowerCase()), "hex"),
          ),
        "RECOVERY",
      );
      p.salt = id();
      p.pw = scryptSync(a.password, p.salt, 32).toString("hex");
      delete p.recovery;
    } else must(passwordMatches(p, a.password), "CREDENTIALS");
    p.seen = now;
    recordEvent(p.id, "account", now, {kind:op});
    return { ...signIn(s, p, now), me: profile(s, p) };
  }
  const session = s.sessions[hash(String(token))];
  must(session && session.until > now, "LOGIN");
  if (dueForRenewal(session, now)) session.until = now + 7 * dayMs;
  const p = s.users[session.uid];
  p.seen = now;
  const receipt = p.id + ":" + cmd.id;
  if (s.receipts[receipt]) return { me: profile(s, p), repeated: true };
  let focusRoomId = typeof a.room === "string" ? a.room : undefined;
  const r = roomFor(s, p.id, focusRoomId);
  const m = r?.members.find((x) => x.id === p.id);
  const host = r?.owner === p.id,
    manager = host || m?.admin;
  if (["create", "join", "deal", "ready", "act", "preselect"].includes(op))
    must(p.member, "MEMBERSHIP");
  let extra = {};
  let eventRoom = r?.id, eventKind = op;
  switch (op) {
    case "nickname": {
      must(text(a.nickname, 2, 12), "INPUT");
      p.nickname = a.nickname.trim();
      for (const room of roomsFor(s, p.id)) room.version++;
      break;
    }
    case "adviceStyle": {
      must(validAdviceStyle(a.style), "INPUT");
      p.adviceStyle=normalizeAdviceStyle(a.style);
      break;
    }
    case "claimStyleNotice": {
      must(r && r.id === a.room, "ROOM");
      const seen=r.styleNoticePlayers ??= {};
      if(seen[p.id]) return {showStyleNotice:false};
      seen[p.id]=true;
      return {showStyleNotice:true};
    }
    case "warmAdvice":
    case "tableAdvice": {
      must(r && r.id === a.room, "ROOM");
      if(op==="tableAdvice") {
        must(preselectSeat(r,m) && r.order[r.hand.actor]===p.id && r.number===a.number &&
          r.hand.revision===a.revision && r.deadline>now && (a.expires==null || a.expires>now), "STALE");
        must(availableBeans(s,p)>=1,"BEANS");
        changeBeans(s,p,-1,"bean-ai-advice",now);
        s.receipts[receipt]=now;
      }
      return {context:advisorSnapshot(r,p)};
    }
    case "avatar":
      must(integer(a.avatar, 0, 112), "INPUT");
      p.avatar = a.avatar;
      break;
    case "finalScores": {
      const table = s.rooms[a.room];
      must(canReadFinal(table,p), "ROOM");
      return { scores: roomReport(s, table, p).scores };
    }
    case "preselect": {
      must(r && r.id === a.room, "ROOM");
      const seat = preselectSeat(r, m);
      must(seat && a.number === r.number && a.street === r.hand.street &&
        a.faced === seat.faced && a.previous === selectedChoice(r, p.id), "STALE");
      must(a.choice === null || a.choice === "check" || a.choice === "fold", "ACTION");
      if (a.choice === "check") must(seat.round >= r.hand.bet, "STALE");
      if (a.choice === null) {
        delete r.preselected?.[p.id];
      } else if (r.order[r.hand.actor] === p.id) {
        // The turn may start while this request is in flight.
        const kind = a.choice === "check" ? "call" : "fold";
        must(kind, "STALE");
        (r.acted ??= {})[p.id] = true;
        move(s, r, { kind }, now, "preselect");
      } else {
        (r.preselected ??= {})[p.id] = a.choice;
      }
      break;
    }
    case "showCard": {
      must(r && r.id === a.room && r.number === a.number && r.order.includes(p.id) &&
        !m.watching && r.hand && r.hand.street !== "done", "STATE");
      must(integer(a.index, 0, 1) && typeof a.enabled === "boolean", "INPUT");
      const masks = r.showMasks ??= {};
      const bit = 1 << a.index;
      masks[p.id] = a.enabled ? (masks[p.id] ?? 0) | bit : (masks[p.id] ?? 0) & ~bit;
      (r.acted ??= {})[p.id] = true;
      break;
    }
    case "reviewTable": {
      must(r && r.id === a.room && r.number === a.number && r.status === "waiting" &&
        r.hand?.street === "done" && Array.isArray(r.reviewBuyers), "STATE");
      if (r.reviewBuyers.includes(p.id)) break;
      const handId = r.id + "-" + r.number;
      if (!p.handViews?.[handId]?.holes && !p.handViews?.[handId]?.ranks)
        changeBeans(s, p, -1, "bean-review", now);
      rememberHandView(s, p, r.id + "-" + r.number, {holes:r.hand.seats.map(seat => seat.hole)});
      extendReview(r, now);
      r.reviewBuyers.push(p.id);
      break;
    }
    case "backAtTable":
      must(r && r.id === a.room && m.offlineUntil > now && !m.watching, "STATE");
      delete m.offlineUntil;
      m.idleHands = 0;
      r.version++;
      break;
    case "playerCard":
    case "playerInteract": {
      must(r && r.id === a.room && r.members.some(m => m.id === a.to), "ROOM");
      const target = s.users[a.to];
      if (op === "playerCard") return {playerCard:playerCard(s,r,p,target,now)};
      interact(r,p,target,a,now);
      if (a.action === "prop") changeBeans(s,p,-1,"bean-prop",now);
      extra.playerCard = playerCard(s,r,p,target,now);
      break;
    }
    case "historyReview": {
      const hand = completedHand(s, r, p, a.room, a.hand);
      must(hand, "UNAVAILABLE");
      const saved = p.handViews?.[hand.id]?.aiReview;
      if (saved) {
        Object.assign(extra, { review: saved, source: "cached" });
        break;
      }
      must(availableBeans(s, p) >= 1, "BEANS");
      if (typeof a.commitReview === "string" && a.commitReview.trim()) {
        const textReview = a.commitReview.trim().slice(0, 40);
        changeBeans(s, p, -1, "bean-ai-review", now);
        rememberHandView(s, p, hand.id, { aiReview: textReview });
        Object.assign(extra, {
          review: textReview,
          source: a.reviewSource || "deepseek",
        });
        break;
      }
      const roomObj = s.rooms[a.room];
      const holes = settledCards(s, roomObj, hand);
      const seatWon = (idx) =>
        (hand.awards || []).reduce(
          (sum, aw) =>
            sum + (aw.shares.find((sh) => sh.seat === idx)?.amount || 0),
          0,
        );
      const seatNet = (h, uid) => {
        const idx = h.seats.findIndex((x) => x.uid === uid);
        if (idx < 0) return 0;
        const won = (h.awards || []).reduce(
          (sum, aw) =>
            sum + (aw.shares.find((sh) => sh.seat === idx)?.amount || 0),
          0,
        );
        return won - (h.seats[idx].contributed ?? 0);
      };
      const heroIdx = hand.seats.findIndex((x) => x.uid === p.id);
      const histPos = p.history.findIndex((h) => h.id === hand.id);
      const prior = (histPos >= 0 ? p.history.slice(histPos + 1) : p.history).slice(0, 10);
      const priorNets = prior.map((h) => seatNet(h, p.id));
      const recent5Net = priorNets.slice(0, 5).reduce((a1, b1) => a1 + b1, 0);
      const recent10Net = priorNets.reduce((a1, b1) => a1 + b1, 0);
      let lossStreak = 0;
      for (const n of priorNets) {
        if (n < 0) lossStreak++;
        else break;
      }
      const bigLosses = priorNets.filter((n) => n <= -200).length;
      const tiltLevel =
        lossStreak >= 3 || recent5Net <= -600
          ? "明显上头倾向"
          : lossStreak >= 2 || recent5Net <= -250
            ? "有上头波动"
            : recent5Net >= 400
              ? "连胜偏松倾向"
              : "状态平稳";
      const pot = (hand.awards || [])
        .filter((aw) => aw.kind !== "refund")
        .reduce((sum, aw) => sum + aw.amount, 0);
      const seats = hand.seats.map((seat, i) => {
        const won = seatWon(i);
        const contributed = seat.contributed ?? 0;
        const net = won - contributed;
        const cards = holes[i] ?? [];
        const posParts = [];
        if (i === hand.dealer) posParts.push("庄位");
        if (i === hand.small) posParts.push("小盲");
        if (i === hand.big) posParts.push("大盲");
        return {
          uid: seat.uid,
          name: seat.name,
          position: posParts.join("·") || "普通位",
          hole: cards,
          rank: cards.length === 2 ? currentHandLabel(cards, hand.board, "category") : "",
          stack: seat.stack,
          startStack: Math.max(0, seat.stack + contributed - won),
          contributed,
          won,
          net,
          folded: seat.folded,
        };
      });
      return {
        reviewContext: {
          handId: hand.id,
          room: a.room,
          hero: heroIdx,
          players: hand.seats.map((x) => x.uid),
          pot,
          board: hand.board,
          seats,
          actions: hand.actions,
          tilt: { recent5Net, recent10Net, lossStreak, bigLosses, tiltLevel },
        },
      };
    }
    case "historyRanks": {
      const hand = completedHand(s,r,p,a.room,a.hand);
      must(hand, "UNAVAILABLE");
      const saved = p.handViews?.[hand.id];
      const holes = settledCards(s,r,hand).map((cards,i) => cards.length === 2 ? cards : saved?.holes?.[i] ?? cards);
      const ranks = hand.ranks ?? holes.map(cards=>cards.length === 2 ? currentHandLabel(cards,hand.board) || null : null);
      if (!saved?.holes && !saved?.ranks) changeBeans(s,p,-1,"bean-review",now);
      rememberHandView(s, p, hand.id, {ranks,holes});
      if (r?.status === "waiting" && hand.id === r.id + "-" + r.number && !saved?.holes && !saved?.ranks) extendReview(r,now);
      Object.assign(extra,{ranks,holes});
      break;
    }
    case "historyRunout": {
      const hand = completedHand(s,r,p,a.room,a.hand);
      must(hand, "UNAVAILABLE");
      const cards = p.handViews?.[a.hand]?.runoutCards ?? hand.runout ?? (r?.id === a.room && a.hand === r.id + "-" + r.number && r.hand
        ? undealtBoard(r.hand) : []);
      must(cards.length > 0 && cards.length + hand.board.length === 5, "UNAVAILABLE");
      if (r?.status === "waiting" && r.hand?.street === "done" && a.hand === r.id + "-" + r.number)
        extendReview(r, now);
      if (!p.handViews?.[a.hand]?.runoutCards) {
        changeBeans(s,p,-1,"bean-runout",now);
        rememberHandView(s, p, a.hand, {runoutCards:cards});
      }
      extra.runoutCards = cards;
      break;
    }
    case "roomReport":
      must(r && r.id === a.room, "ROOM");
      return { report: roomReport(s, r, p) };
    case "sync":
      break;
    case "activate":
      p.member = true;
      break;
    case "logout":
      recordEvent(p.id, "account", now, {kind:op});
      delete s.sessions[hash(token)];
      return { ok: true };
    case "delete":
      must(roomsFor(s, p.id).length === 0, "LEAVE_FIRST");
      for (const table of Object.values(s.rooms)) {
        if (!table.heldStacks?.[p.id]) continue;
        refundChips(s, table, p.id, table.heldStacks[p.id]);
        delete table.heldStacks[p.id];
        delete table.pending[p.id];
        if (!table.members.length && !Object.keys(table.heldStacks).length) table.status = "closed";
      }
      for (const club of Object.values(s.clubs || {})) {
        for (const field of ["members", "admins", "removed"])
          if (Array.isArray(club[field]))
            club[field] = club[field].filter((uid) => uid !== p.id);
        if (club.owner === p.id) club.owner = null;
      }
      for (const g of p.gifts || [])
        credit(s.users[g.sender], g.amount, "gift-return", g.id);
      for (const user of Object.values(s.users))
        user.gifts = (user.gifts || []).filter((g) => g.sender !== p.id);
      p.gifts = [];
      p.member = false;
      p.name = "deleted-" + p.id;
      p.pw = "";
      delete p.recovery;
      p.salt = "";
      p.balance = 0;
      p.beans = 0;
      p.history = [];
      delete p.handViews;
      eraseHistory(p.id);
      p.ledger = [];
      p.invites = [];
      delete s.sessions[hash(token)];
      return { ok: true };
    case "search":
      must(text(a.query, 1, 30), "INPUT");
      return {
        matches: Object.values(s.rooms)
          .filter(
            (x) =>
              x.searchable &&
              !x.club &&
              !["closed", "closing"].includes(x.status) &&
              x.title.toLowerCase().includes(a.query.trim().toLowerCase()) &&
              !x.blocked.includes(p.id),
          )
          .slice(0, 20)
          .map((x) => ({
            id: x.id,
            title: x.title,
            count: occupied(x),
            capacity: x.capacity,
            approval: x.approval,
            ...dealRule(x),
          })),
      };
    case "create": {
      const settings = {capacity:9, seconds:15, hours:2, buy:10000, ...a};
      const automatic = a.autoTitle === true || a.title == null;
      const title = automatic ? nextRoomTitle(s) : a.title;
      must(["listed","searchable","approval","peek","watch","autoTitle","autoRevealHoles","autoRevealBoard"].every(key=>a[key] == null || typeof a[key] === "boolean"),"INPUT");
      must(
        a.club == null &&
          text(title, 2, 20) &&
          integer(settings.capacity, 2, 9) &&
          [15, 20, 30].includes(settings.seconds) &&
          [1, 2, 4].includes(settings.hours),
        "INPUT",
      );
      const startCount = a.startCount ?? 2;
      must(integer(startCount, 2, settings.capacity), "INPUT");
      const botCount = a.bots ?? 0;
      const watch = a.watch === true;
      const autoRevealHoles = a.autoRevealHoles === true;
      const autoRevealBoard = a.autoRevealBoard === true;
      must(
        integer(botCount, 0, settings.capacity - (watch ? 0 : 1)) &&
          (!watch || botCount === 0 || botCount >= 2),
        "INPUT",
      );
      const botBuyIn = a.botBuyIn ?? (a.buy != null ? settings.buy : 10000);
      if (a.botBuyIn != null) must(integer(botBuyIn,400,10000), "INPUT");
      must(a.botMode == null || ["program","ai"].includes(a.botMode), "INPUT");
      const botMode = botCount ? a.botMode ?? "program" : "program";
      must(a.botStyle == null || validAdviceStyle(a.botStyle), "INPUT");
      const dealMode=a.dealMode ?? "standard", dealStrength=a.dealStrength ?? "medium";
      must(["standard","favored"].includes(dealMode) && ["light","medium","strong"].includes(dealStrength),"INPUT");
      const gameMode = a.gameMode ?? "classic";
      must(["classic", "brawl"].includes(gameMode), "INPUT");
      if (gameMode === "brawl") {
        must(capabilities.brawlEnabled !== false, "UNAVAILABLE");
      }
      if (botMode === "ai") {
        must(capabilities.aiAvailable, "AI_CONFIG");
      }
      const beanFee = (botMode === "ai" ? 20 : 0) + (dealMode === "favored" ? 50 : 0)
        + (autoRevealHoles ? 10 : 0) + (autoRevealBoard ? 10 : 0)
        + (gameMode === "brawl" ? BRAWL_ROOM_COST : 0);
      must(availableBeans(s,p) >= beanFee, "BEANS");
      if (!watch) {
        must(integer(settings.buy,400,10000), "BUYIN");
        must(p.balance >= settings.buy, "BALANCE");
      }
      must(integer(botBuyIn,400,10000), "INPUT");
      const room = makeRoom(s, {...settings,title,autoTitle:automatic,botMode,dealMode,dealStrength,autoRevealHoles,autoRevealBoard}, p.id, startCount, botBuyIn, now);
      if (gameMode === "brawl") initBrawl(room);
      eventRoom = room.id;
      focusRoomId = room.id;
      join(s, p, room, settings.buy, watch);
      if (botMode === "ai") changeBeans(s,p,-20,"bean-ai-room",now);
      if (dealMode === "favored") changeBeans(s,p,-50,"bean-deal-room",now);
      if (autoRevealHoles) changeBeans(s,p,-10,"bean-auto-holes",now);
      if (autoRevealBoard) changeBeans(s,p,-10,"bean-auto-board",now);
      if (gameMode === "brawl") changeBeans(s,p,-BRAWL_ROOM_COST,"bean-brawl-room",now);
      if (botCount && !watch) room.members[0].ready = true;
      for (let i = 0; i < botCount; i++) {
        addBot(s, room, i, now);
      }
      break;
    }
    case "roomOptions": {
      must(host && r.id === a.room,"ROLE");
      must(["waiting","playing","paused"].includes(r.status),"STATE");
      if(a.version != null) must(a.version === r.version,"STALE");
      const supplied=Object.fromEntries(optionKeys.filter(key=>Object.hasOwn(a,key)).map(key=>[key,a[key]]));
      const settings={...roomOptions(s,r),...pendingOptions(r),...supplied};
      must(text(settings.title,2,20) && integer(settings.capacity,2,9) &&
        integer(settings.startCount,2,settings.capacity) && [15,20,30].includes(settings.seconds) &&
        [1,2,4].includes(settings.hours) && integer(settings.bots,0,9) &&
        integer(settings.botBuyIn,400,10000) && validAdviceStyle(settings.botStyle) &&
        ["program","ai"].includes(settings.botMode) && ["standard","favored"].includes(settings.dealMode) &&
        ["light","medium","strong"].includes(settings.dealStrength) &&
        ["listed","searchable","approval","peek","autoRevealHoles","autoRevealBoard"].every(key=>typeof settings[key]==="boolean"),"INPUT");
      const humans=r.members.filter(member=>!member.watching && !s.users[member.id].bot).length;
      must(humans+settings.bots <= settings.capacity,"FULL");
      settings.title=settings.title.trim();
      if(!settings.bots) settings.botMode="program";
      if(settings.botMode === "ai") must(capabilities.aiAvailable,"AI_CONFIG");
      const aiFee=settings.botMode === "ai" && !r.aiBotsPaid ? 20 : 0;
      const dealFee=settings.dealMode === "favored" && !r.dealPaid ? 50 : 0;
      const holesFee=settings.autoRevealHoles && !r.autoRevealHolesPaid ? 10 : 0;
      const boardFee=settings.autoRevealBoard && !r.autoRevealBoardPaid ? 10 : 0;
      must(availableBeans(s,p)>=aiFee+dealFee+holesFee+boardFee,"BEANS");
      if(aiFee) {changeBeans(s,p,-aiFee,"bean-ai-room",now);r.aiBotsPaid=true;}
      if(dealFee) {changeBeans(s,p,-dealFee,"bean-deal-room",now);r.dealPaid=true;}
      if(holesFee) {changeBeans(s,p,-holesFee,"bean-auto-holes",now);r.autoRevealHolesPaid=true;}
      if(boardFee) {changeBeans(s,p,-boardFee,"bean-auto-board",now);r.autoRevealBoardPaid=true;}
      if(Object.hasOwn(a,"hours")) {
        settings.expiresAt=now+settings.hours*3600000;
        // Expiry is independent of the current hand and must also extend paused rooms.
        r.expires=settings.expiresAt;
      } else if(r.pendingRoomOptions?.expiresAt != null) settings.expiresAt=r.pendingRoomOptions.expiresAt;
      if(r.hand && r.hand.street !== "done") {
        r.pendingRoomOptions=settings;
        r.version++;
      } else applyRoomOptions(s,r,settings,now);
      break;
    }
    case "preview":
    case "join": {
      const target = Object.values(s.rooms).find(
        (x) =>
          x.code === String(a.code).toUpperCase() ||
          (x.id === a.room &&
            (x.searchable ||
              x.listed || x.heldStacks?.[p.id] ||
              x.members.some((m) => m.id === p.id) ||
              p.invites.some((i) => i.room === x.id))),
      );
      must(
        target &&
          !target.club &&
          !["closing", "closed"].includes(target.status) &&
          !target.blocked.includes(p.id),
        "UNAVAILABLE",
      );
      const approval = target.approval && !(target.heldStacks?.[p.id] && !target.members.some(m => m.id === target.owner || m.admin));
      if (op === "preview")
        return {
          preview: {
            title: target.title,
            heldStack: target.heldStacks?.[p.id] ?? 0,
            refundedStack: lastRefund(target, p),
            defaultBuyIn:target.botBuyIn ?? 10000,
            peek: !!target.peek,
            autoRevealHoles: !!target.autoRevealHoles,
            autoRevealBoard: !!target.autoRevealBoard,
            count: occupied(target),
            capacity: target.capacity,
            seconds: target.seconds,
            ...dealRule(target),
            approval,
          },
        };
      const watching = a.watch === true;
      eventRoom = target.id;
      focusRoomId = target.id;
      if (target.members.some((m) => m.id === p.id)) {
        eventKind = "join";
        break;
      }
      eventKind = approval ? "joinRequest" : watching ? "watch" : "join";
      if (!watching) must(occupied(target) < target.capacity && canTakePendingSeat(s, target), "FULL");
      if (!watching && !target.heldStacks?.[p.id]) checkBuyIn(target, p, a.buy);
      must(watching || !target.peek || a.acceptPeek === true, "CONSENT");
      if (approval) {
        target.pending[p.id] = watching ? 0 : (target.heldStacks?.[p.id] ?? a.buy);
        target.version++;
        extra = { pending: true };
      } else join(s, p, target, a.buy, watching);
      break;
    }
    case "refillBeans":
      must(integer(a.amount,1,100), "AMOUNT");
      changeBeans(s,p,a.amount,"bean-refill",now);
      break;
    case "gift":
    case "refill":
      must(op === "refill" ? integer(a.amount,100,100000) : integer(a.amount,1,10000), "AMOUNT");
      if (op === "gift") {
        const to = s.users[String(a.to)];
        must(to && to.pw && to.id !== p.id, "RECIPIENT");
        const gift = id();
        credit(p, -a.amount, "gift-held", gift);
        (to.gifts ??= []).push({ id: gift, sender: p.id, amount: a.amount });
      } else credit(p, a.amount, "practice-credit", cmd.id);
      break;
    case "acceptGift":
    case "declineGift": {
      const g = (p.gifts || []).find((g) => g.id === a.gift);
      must(g, "UNAVAILABLE");
      credit(
        op === "acceptGift" ? p : s.users[g.sender],
        g.amount,
        op === "acceptGift" ? "gift-in" : "gift-return",
        g.id,
      );
      p.gifts = p.gifts.filter((x) => x.id !== g.id);
      break;
    }
    case "recoveryCode": {
      must(passwordMatches(p, a.password), "CREDENTIALS");
      const code = randomBytes(16).toString("hex");
      p.recovery = hash(code);
      extra = { recoveryCode: code };
      break;
    }
    case "reportQueue":
      must(support(p), "ROLE");
      return {
        tickets: s.reports
          .filter((x) => !x.reply)
          .slice(0, 50)
          .map((x) => ({
            id: x.id,
            reason: x.reason,
            room: x.room,
            at: x.at,
          })),
      };
    case "resolveReport": {
      must(support(p), "ROLE");
      const ticket = s.reports.find((x) => x.id === a.ticket);
      must(ticket && !ticket.reply && text(a.reply, 2, 200), "INPUT");
      Object.assign(ticket, {
        reply: a.reply.trim(),
        handledBy: p.id,
        handledAt: now,
      });
      break;
    }
    case "report":
      must(text(a.reason, 2, 200), "INPUT");
      must(
        s.reports.filter((x) => x.uid === p.id && !x.reply).length < 10,
        "LIMIT",
      );
      s.reports.push({
        id: id(),
        uid: p.id,
        room: r?.id,
        at: now,
        reason: a.reason,
      });
      break;
    default: {
      must(r && r.id === a.room, "ROOM");
      if (op === "brawlPick") {
        pickBrawlDraft(s, r, p.id, a.card, now, displayName);
        if (
          r.status === "waiting" &&
          !r.brawl?.draft &&
          r.members.filter(canPlay).length >= (r.startCount ?? 2)
        ) {
          deal(s, r, now);
        }
        break;
      }
      if (op === "brawlCast") {
        castBrawlSkill(s, r, p.id, a, now, displayName);
        break;
      }
      if (op === "act") {
        must(
          ["playing", "closing"].includes(r.status) &&
            r.version === a.version &&
            r.order[r.hand.actor] === p.id,
          "STALE",
        );
        must(["fold", "call", "raise"].includes(a.action?.kind), "ACTION");
        if (a.locked != null) must(
          (a.locked === "fold" && a.action.kind === "fold") ||
          (a.locked === "check" && a.action.kind === "call" && options(r.hand).call === 0), "STALE");
        (r.acted ??= {})[p.id] = true;
        move(s, r, a.action, now, a.locked ? "preselect" : "player");
        break;
      }
      if (op === "extend") {
        must(
          ["playing", "closing"].includes(r.status) &&
            r.version === a.version &&
            r.order[r.hand.actor] === p.id &&
            !r.extended.includes(p.id),
          "STALE",
        );
        (r.acted ??= {})[p.id] = true;
        changeBeans(s,p,-1,"bean-extend",now);
        r.extended.push(p.id);
        r.deadline += r.seconds * 1000;
        r.version++;
        break;
      }
      if (op === "peekRequest" || op === "peekAllow" || op === "peekDeny") {
        must(
          r.peek &&
            r.hand?.street === "done" &&
            r.status === "waiting" &&
            r.order.includes(p.id) &&
            a.number === r.number,
          "STATE",
        );
        const target = r.members.find((x) => x.id === a.to);
        must(
          target && target.id !== p.id && r.order.includes(target.id),
          "RECIPIENT",
        );
        if (op === "peekRequest") {
          must(!r.peekRequests.some((q) => q.from === p.id), "LIMIT");
          must(availableBeans(s,p) >= 1, "BEANS");
          const seat = r.hand.seats[r.order.indexOf(target.id)];
          must(
            seat.folded || r.hand.seats.filter((s) => !s.folded).length === 1,
            "STATE",
          );
          r.peekRequests.push({ from: p.id, to: target.id, status: "pending" });
        } else {
          const q = r.peekRequests.find(
            (q) =>
              q.from === target.id && q.to === p.id && q.status === "pending",
          );
          must(q, "STATE");
          // Pending requests from older clients can predate the bean reservation.
          const requester = s.users[q.from];
          q.status = op === "peekAllow" && (requester?.beans ?? 0) >= 1 ? "granted" : "denied";
          if (q.status === "granted") changeBeans(s,requester,-1,"bean-peek",now);
        }
      } else if (op === "autoDeal") {
        must(
          host &&
            ["playing", "waiting", "paused"].includes(r.status) &&
            typeof a.enabled === "boolean",
          "ROLE",
        );
        // Older clients may still send this toggle. Starting is governed by seat count.
      } else if (op === "addBot") {
        must(host, "ROLE");
        must(!r.pendingRoomOptions,"STALE");
        must(r.botMode !== "ai" || r.aiBotsPaid === true, "BEANS");
        must(["waiting", "playing", "paused"].includes(r.status), "STATE");
        must(occupied(r) < r.capacity, "FULL");
        const count = r.members.filter(member => s.users[member.id].bot).length;
        must(a.expectedCount === count, "STALE");
        addBot(s, r, count, now);
      } else if (op === "startCount") {
        must(host && ["waiting", "playing", "paused"].includes(r.status), "ROLE");
        must(!r.pendingRoomOptions,"STALE");
        must(integer(a.startCount, 2, r.capacity), "INPUT");
        r.startCount = a.startCount;
      } else if (op === "sit") {
        must(
          m.watching && !m.leaving && ["waiting", "playing"].includes(r.status),
          "STATE",
        );
        must(occupied(r) < r.capacity, "FULL");
        must(canTakePendingSeat(s,r),"FULL");
        if (a.seat != null) {
          must(
            integer(a.seat, 0, r.capacity - 1) &&
              !r.members.some((x) => !x.watching && x.seatNo === a.seat),
            "FULL",
          );
          m.seatNo = a.seat;
        }
        Object.assign(m, { stack: takeStack(s, r, p, a.buy), watching: false, ready: true });
        assignSeats(r);
      } else if (op === "stand") {
        must(
          !m.watching &&
            !m.leaving &&
            ["waiting", "playing"].includes(r.status),
          "STATE",
        );
        if (r.status === "playing" && r.order.includes(p.id)) {
          delete r.preselected?.[p.id];
          m.standAfter = true;
          m.ready = false;
        } else stand(s, r, m, true);
      } else if (op === "queue") {
        must(
          r.status === "playing" &&
            !r.order.includes(p.id) &&
            !m.leaving &&
            m.stack > 0 &&
            typeof a.ready === "boolean",
          "STATE",
        );
        m.ready = a.ready;
      } else if (op === "seat") {
        must(r.status === "waiting" && !m.watching && !m.leaving, "STATE");
        must(integer(a.seat, 0, r.capacity - 1), "INPUT");
        assignSeats(r);
        must(!r.members.some((x) => x !== m && x.seatNo === a.seat), "FULL");
        m.seatNo = a.seat;
        m.ready = false;
      } else if (op === "ready") {
        must(r.status === "waiting" && !m.leaving && m.stack > 0, "STATE");
        m.ready = !m.ready;
      } else if (op === "topup") {
        const rebuy = m.rebuyUntil != null;
        must(!rebuy || now < m.rebuyUntil, "STATE");
        const live = ["playing", "paused"].includes(r.status);
        const seat = live ? r.hand.seats[r.order.indexOf(m.id)] : null;
        must(a.number == null || a.number === r.number, "STALE");
        must(
          (r.status === "waiting" || live) && !m.leaving && !m.standAfter && !m.watching &&
            Number.isSafeInteger(a.amount) && a.amount > 0,
          "AMOUNT",
        );
        must(p.balance >= a.amount, "BALANCE");
        const tableChips = r.members.reduce((total, member) => total + member.stack + (member.pendingTopup ?? 0), 0);
        const reserved = Object.values(r.heldStacks ?? {}).reduce((total, value) => total + value, 0);
        must(Number.isSafeInteger(tableChips + reserved + a.amount), "AMOUNT");
        recordChips(s, r, p.id, a.amount, 0);
        credit(p, -a.amount, "buyin", r.id);
        if (seat) m.pendingTopup = (m.pendingTopup ?? 0) + a.amount;
        else m.stack += a.amount;
        if (rebuy) m.ready = true;
        delete m.rebuyUntil;
      } else if (op === "deal") {
        must(host && r.status === "waiting", "ROLE");
        must(r.hand?.street !== "done" || now >= r.nextDeal, "STATE");
        deal(s, r, now);
      } else if (op === "pause") {
        must(host && r.status === "playing", "STATE");
        r.remaining = Math.max(1, r.deadline - now);
        r.deadline = null;
        delete r.preselected;
        r.status = "paused";
      } else if (op === "resume") {
        must(host && r.status === "paused", "STATE");
        r.deadline = now + r.remaining;
        r.remaining = null;
        r.status = "playing";
      } else if (op === "close") {
        must(host, "ROLE");
        close(s, r, now);
      } else if (op === "dissolve") {
        must(host, "ROLE");
        dissolve(s, r);
      } else if (op === "leave" || op === "remove") {
        const target =
          op === "leave" ? m : r.members.find((x) => x.id === a.to);
        must(target && (op === "leave" || (host && target !== m)), "ROLE");
        if (op === "remove") r.blocked.push(target.id);
        const seatIdx = r.hand && r.hand.street !== "done" ? r.order.indexOf(target.id) : -1;
        if (seatIdx >= 0 && !r.hand.seats[seatIdx]?.folded) {
          delete r.preselected?.[target.id];
          target.leaving = true;
          target.ready = false;
        } else {
          if (seatIdx >= 0) {
            target.stack = r.hand.seats[seatIdx].stack + (target.pendingTopup ?? 0);
            delete target.pendingTopup;
          }
          remove(s, r, target, false);
        }
      } else if (op === "settings") {
        must(host && r.status === "waiting", "ROLE");
        must(!r.pendingRoomOptions,"STALE");
        must(r.version === a.version, "STALE");
        must(
          text(a.title, 2, 20) &&
            integer(a.capacity, Math.max(2, occupied(r)), 9) &&
            [15, 20, 30].includes(a.seconds),
          "INPUT",
        );
        r.title = a.title.trim();
        const startCount = a.startCount ?? Math.min(r.startCount ?? 2, a.capacity);
        must(integer(startCount, 2, a.capacity), "INPUT");
        r.startCount = startCount;
        r.capacity = a.capacity;
        assignSeats(r);
        r.seconds = a.seconds;
        r.approval = !!a.approval;
        r.searchable = !!a.searchable;
        if (typeof a.listed === "boolean") r.listed = !r.club && a.listed;
      } else if (op === "admin") {
        const target = r.members.find((x) => x.id === a.to);
        must(host && target && !s.users[target.id].bot && target !== m, "ROLE");
        must(
          target.admin || r.members.filter((x) => x.admin).length < 2,
          "LIMIT",
        );
        target.admin = !target.admin;
      } else if (op === "invite") {
        const target = s.users[String(a.to)];
        must(
          manager &&
            target?.pw &&
            !r.club &&
            !r.blocked.includes(target.id) &&
            target.id !== p.id,
          "RECIPIENT",
        );
        target.invites = target.invites.filter((x) => x.room !== r.id);
        target.invites.push({ room: r.id, title: r.title, from: displayName(p) });
      } else if (op === "approve" || op === "reject") {
        must(manager && Object.hasOwn(r.pending, a.to), "ROLE");
        if (op === "approve")
          join(s, s.users[a.to], r, r.pending[a.to], r.pending[a.to] === 0);
        delete r.pending[a.to];
      } else fail("UNKNOWN");
      r.version++;
    }
  }
  const touchedRoom = eventRoom ? s.rooms[eventRoom] : (focusRoomId ? s.rooms[focusRoomId] : null);
  if (touchedRoom && syncStartCountdown(touchedRoom, now)) {
    touchedRoom.version++;
  }
  if (!["sync", "search", "preview"].includes(op)) {
    s.receipts[receipt] = now;
    if (!["act","peekRequest","peekAllow","peekDeny"].includes(op))
      recordEvent(p.id, "account", now, {kind:eventKind, room:eventRoom ? alias(eventRoom) : undefined});
  }
  return { me: profile(s, p, focusRoomId), ...extra };
}
