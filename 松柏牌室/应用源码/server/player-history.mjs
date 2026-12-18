import { AsyncLocalStorage } from "node:async_hooks";
import { alias } from "./ops-data.mjs";
import { readHand } from "./room-report.mjs";
import { seal, unseal } from "./secure-record.mjs";
import { BIG_BLIND, SMALL_BLIND } from "../src/poker/table.ts";

// Only events from the current successful game mutation reach its database transaction.
const transaction = new AsyncLocalStorage();
export const collectHistory = (events, key, apply) => transaction.run({events,key}, apply);
export function recordEvent(uid, category, at, details) {
  transaction.getStore()?.events.push([uid, category, at, JSON.stringify(details)]);
}
export function eraseHistory(uid) {
  transaction.getStore()?.events.push([uid]);
}

function holeEvent(key, uid, roomId, hand, cards, at, settlementTime = false) {
  const room = alias(roomId);
  const encrypted = seal(key, cards.map(({rank,suit}) => ({rank,suit})), `ops-hole/${uid}/${room}/${hand}`);
  return [uid, "hand", at ?? 0, JSON.stringify({kind:"holeCards", source:"system", room, hand,
    street:"preflop", settlementTime, sealedCards:encrypted.toString("base64")})];
}
export function recordDeal(room, now) {
  const tx = transaction.getStore();
  if (tx) room.order.forEach((uid,i) => tx.events.push(
    holeEvent(tx.key, uid, room.id, room.number, room.hand.seats[i].hole, now)));
}

export function* retainedHoleCards(state, key) {
  const seen = new Set();
  function* add(uid, room, number, cards, at, approximate) {
    const user = state.users[uid];
    if (!(user?.pw || user?.bot) || !Array.isArray(cards) || cards.length !== 2) return;
    const id = room + "/" + number + "/" + uid;
    if (seen.has(id)) return;
    seen.add(id);
    yield holeEvent(key, uid, room, number, cards, at, approximate);
  }
  function* archived(hand, owner) {
    const split = hand.id.lastIndexOf("-");
    for (const [i,seat] of hand.seats.entries()) {
      if (!owner || owner === seat.uid) yield* add(seat.uid, hand.id.slice(0,split),
        Number(hand.id.slice(split+1)), hand.holes?.[i], hand.startedAt ?? hand.endedAt, !hand.startedAt && !!hand.endedAt);
    }
  }
  for (const room of Object.values(state.rooms)) {
    if (room.hand) for (const [i,seat] of room.hand.seats.entries())
      yield* add(room.order[i], room.id, room.number, seat.hole, room.handStart, false);
    for (const entry of room.archive ?? []) yield* archived(readHand(entry));
  }
  for (const user of Object.values(state.users))
    for (const hand of user.history) yield* archived(hand, user.id);
}

export function walletDetails(row) {
  const details = {kind: row.kind, amount: row.amount, balance: row.balance};
  if (["buyin", "leave", "review-cards"].includes(row.kind)) details.room = alias(row.ref);
  return details;
}
export function actionDetails(room, hand, action, source) {
  return {room: alias(room), hand, kind: action.kind, street: action.street,
    amount: action.amount, allIn: !!action.allIn, source};
}
export function* blinds(hand) {
  for (const [seat, kind, limit] of [[hand.small, "small", SMALL_BLIND], [hand.big, "big", BIG_BLIND]]) {
    const paid = hand.seats[seat]?.contributed ?? hand.seats[seat]?.total;
    if (Number.isFinite(paid)) yield {seat, kind, amount: Math.min(paid, limit), street:"preflop"};
  }
}

// Room and personal archives often contain copies of the same hand.
export function* retainedHistory(state) {
  const seen = new Set();
  function* actions(room, number, hand, ids, start, end) {
    const handId = room + "-" + number;
    if (seen.has(handId)) return;
    seen.add(handId);
    for (const action of [...blinds(hand), ...(hand.actions ?? [])]) {
      const uid = ids[action.seat], user = state.users[uid];
      if (!(user?.pw || user?.bot)) continue;
      const at = action.at ?? (["small","big"].includes(action.kind) ? start : null);
      const details = actionDetails(room, number, action);
      if (at == null && end != null) details.settlementTime = true;
      yield [uid, "hand", at ?? end ?? 0, JSON.stringify(details)];
    }
  }
  function* archive(entry) {
    if (seen.has(entry.id)) return;
    const hand = readHand(entry);
    const split = hand.id.lastIndexOf("-");
    yield* actions(hand.id.slice(0, split), Number(hand.id.slice(split+1)), hand,
      hand.seats.map(s => s.uid), hand.startedAt, hand.endedAt);
  }
  for (const r of Object.values(state.rooms)) {
    if (r.hand) yield* actions(r.id, r.number, {...r.hand, actions:r.actions}, r.order, r.handStart,
      r.hand.street === "done" ? r.archive?.[0]?.endedAt : null);
    for (const entry of r.archive ?? []) yield* archive(entry);
  }
  for (const user of Object.values(state.users)) {
    if (!(user.pw || user.bot)) continue;
    for (const row of user.ledger) yield [user.id, "wallet", row.at, JSON.stringify(walletDetails(row))];
    for (const entry of user.history) yield* archive(entry);
  }
}

export const historyInsert = "INSERT INTO ops_player_events (player_id, category, at_ms, details) VALUES ";
export function historyQuery(uid, category, cursor) {
  const params = [uid];
  let sql = "SELECT seq, category, at_ms, details FROM ops_player_events WHERE player_id=?";
  if (category) { sql += " AND category=?"; params.push(category); }
  if (cursor) {
    sql += " AND (at_ms < ? OR (at_ms = ? AND seq < ?))";
    params.push(cursor[0], cursor[0], cursor[1]);
  }
  return {sql: sql + " ORDER BY at_ms DESC, seq DESC LIMIT 51", params};
}
export function historyPage(rows, key, uid) {
  const page = rows.slice(0, 50), last = page.at(-1);
  return {events: page.map(r => {
    const {sealedCards, ...details} = JSON.parse(r.details);
    if (sealedCards) details.cards = unseal(key, Buffer.from(sealedCards, "base64"),
      `ops-hole/${uid}/${details.room}/${details.hand}`);
    return {...details, at:r.at_ms, category:r.category};
  }),
    next: rows.length > 50 ? last.at_ms + "." + last.seq : null};
}
