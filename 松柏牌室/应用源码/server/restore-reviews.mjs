import {alias} from "./ops-data.mjs";
import {readHand, rememberHandView, settledCards} from "./room-report.mjs";

// A legacy wallet debit alone could also be a single-seat peek. Only a successful
// full-table review event or the engine's settlement buyer list proves access.
export const paidReviewEvents = "SELECT player_id,at_ms,details FROM ops_player_events WHERE category='account' AND details LIKE '%\"kind\":\"reviewTable\"%'";

export function restorePaidViews(state, events) {
  const rooms = new Map(Object.values(state.rooms).map(r=>[alias(r.id),r]));
  const changed = new Set();
  function grant(room, user, hand) {
    if (!user?.pw || !hand || user.handViews?.[hand.id]?.holes) return;
    const holes = settledCards(state,room,hand);
    rememberHandView(state,user,hand.id,{holes});
    changed.add(user);
  }
  for (const row of events) {
    const user = state.users[row.player_id], event = JSON.parse(row.details), room = rooms.get(event.room);
    if (!room || !user?.pw || event.kind !== "reviewTable") continue;
    const entries = new Map();
    for (const h of [...user.history, ...(room.archive ?? [])]) {
      if (h.id.startsWith(room.id+"-")) entries.set(Number(h.id.slice(room.id.length+1)), h);
    }
    for (const [n, h] of entries) {
      const next = entries.get(n+1);
      const end = next?.endedAt ?? (n+1 === room.number ? room.handStart : undefined);
      if (h.endedAt <= row.at_ms && (n === room.number || row.at_ms < end)) {
        grant(room,user,readHand(h));
        break;
      }
    }
  }
  for (const room of rooms.values()) {
    if (!room.reviewBuyers?.length || room.hand?.street !== "done") continue;
    const h = room.archive?.find(e=>e.id===room.id+"-"+room.number);
    if (h) for (const uid of room.reviewBuyers) grant(room,state.users[uid],readHand(h));
  }
  return changed;
}
