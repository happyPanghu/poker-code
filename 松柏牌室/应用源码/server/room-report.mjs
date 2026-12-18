import {gzipSync,gunzipSync} from 'node:zlib';
export function compactHand(hand){
  if(hand.packed) return hand;
  return {id:hand.id,endedAt:hand.endedAt,packed:gzipSync(JSON.stringify(hand),{level:1}).toString('base64')};
}
export function readHand(hand){
  return hand.packed ? JSON.parse(gunzipSync(Buffer.from(hand.packed,'base64')).toString()) : hand;
}
export function rememberHandView(state, user, handId, fields) {
  const views = user.handViews ??= {};
  if (!views[handId]) {
    const personal = new Set(user.history.map(h => h.id));
    for (const id of Object.keys(views)) {
      if (personal.has(id)) continue;
      const archive = state.rooms[id.slice(0,id.lastIndexOf("-"))]?.archive;
      if (!archive?.some(h => h.id === id)) delete views[id];
    }
  }
  Object.assign(views[handId] ??= {}, fields);
}

function userDisplayName(user) {
  if (!user) return "—";
  if (user.bot) return user.name;
  if (typeof user.nickname === "string" && user.nickname.trim()) return user.nickname.trim();
  return "牌友" + String(user.id || "").slice(-4);
}
export function visibleHistory(hand, viewer, own = hand, opts = {}) {
  const {runout, ranks, dealtHoles, autoRunoutCards, ...publicHand} = hand;
  const view = viewer.handViews?.[hand.id];
  const full = (opts.fullHoles || hand.autoRevealHoles)
    ? (dealtHoles?.length
      ? dealtHoles
      : opts.state
        ? settledCards(opts.state, opts.room, hand)
        : (view?.holes ?? own.holes))
    : null;
  const holes = full ?? view?.holes ?? own.holes;
  const unlocked = !!(full || view?.holes);
  const revealedRunout = view?.runoutCards ?? (autoRunoutCards?.length ? autoRunoutCards : undefined);
  return {...publicHand, holes,
    ...(unlocked && {holesUnlocked:true}),
    ...(view?.ranks && {viewedRanks:view.ranks}),
    ...((runout?.length || revealedRunout) && {canRunout:true}),
    ...(revealedRunout && {runoutCards:revealedRunout}),
    ...(view?.aiReview && {aiReview:view.aiReview})};
}
function ledgerBook(state, room) {
  const entries = {};
  for (const user of Object.values(state.users)) {
    let brought = 0,
      returned = 0;
    for (const row of user.ledger) {
      if (row.ref !== room.id) continue;
      if (row.kind === "buyin") brought -= row.amount;
      else if (row.kind === "leave") returned += row.amount;
    }
    if (brought || returned) entries[user.id] = { brought, returned };
  }
  return entries;
}
export function recordChips(state, room, uid, incoming, outgoing) {
  const book = (room.book ??= ledgerBook(state, room));
  const row = (book[uid] ??= { brought: 0, returned: 0 });
  row.brought += incoming;
  row.returned += outgoing;
}
function historicalHands(state, room) {
  const byId = new Map();
  for (const u of Object.values(state.users))
    for (const h of u.history) {
      if (!h.id.startsWith(room.id + "-") || byId.has(h.id)) continue;
      const showdown = h.seats.filter((p) => !p.folded).length > 1;
      byId.set(h.id, {
        ...h,
        holes: h.holes.map((cards, i) =>
          showdown && !h.seats[i].folded ? cards : [],
        ),
      });
    }
  return [...byId.values()]
    .sort(
      (a, b) => Number(b.id.split("-").pop()) - Number(a.id.split("-").pop()),
    )
    .slice(0, 50);
}
export function archiveHand(state, room, record) {
  const archive = (room.archive ??= historicalHands(state, room));
  archive.unshift(room.testBatch ? compactHand(record) : record);
  if (archive.length > 50) archive.pop();
}
export function settledCards(state, room, hand) {
  if (hand.dealtHoles) return hand.dealtHoles;
  return hand.seats.map((seat, index) => {
    if (room?.hand?.street === "done" && hand.id === room.id+"-"+room.number && room.order[index] === seat.uid)
      return room.hand.seats[index].hole;
    const own = state.users[seat.uid]?.history.find(h => h.id === hand.id);
    return own?.holes[index]?.length ? own.holes[index] : hand.holes[index] ?? [];
  });
}
export function completedHand(state, room, viewer, roomId, handId) {
  if (typeof roomId !== "string" || typeof handId !== "string" || !handId.startsWith(roomId+"-")) return null;
  const archive = room?.id === roomId && (room.archive ?? historicalHands(state,room)).find(h=>h.id===handId);
  const entry = archive || viewer.history.find(h=>h.id === handId);
  return entry ? readHand(entry) : null;
}
export function roomReport(state, room, viewer) {
  const history = room.archive ?? historicalHands(state, room);
  const mine = new Map(viewer.history.map((h) => [h.id, h]));
  const hands = history.map((entry) => {
    const h = readHand(entry);
    return visibleHistory(h, viewer, mine.get(h.id));
  });
  const book = room.book ?? ledgerBook(state, room);
  const scores = Object.entries(book)
    .map(([id, row]) => {
      const seated = room.members.find((m) => m.id === id);
      return {
        id,
        name: (state.users[id]?.pw || state.users[id]?.bot) ? userDisplayName(state.users[id]) : "—",
        avatar: state.users[id]?.avatar,
        active: !!seated,
        brought: row.brought,
        returned: row.returned,
        stack: seated?.stack ?? 0,
        net: row.returned + (room.heldStacks?.[id] ?? 0) + (seated?.stack ?? 0) + (seated?.pendingTopup ?? 0) - row.brought,
      };
    })
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
  return { scores, hands, number: room.number };
}
