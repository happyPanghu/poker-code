import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blank, execute, tick } from "../server/game.mjs";
import { createFeatureStore } from "../server/brawl/features.mjs";
import { BRAWL_ROOM_COST, BRAWL_DRAFT_MS, SQUID_LOSS_THRESHOLD } from "../server/brawl/cards.mjs";
import { opsWalletHandler } from "../server/ops-wallet.mjs";
import { webHandler } from "../server/web.mjs";

function fixture(defaultCaps = { brawlEnabled: true }) {
  let state = blank();
  let now = Date.now();
  let caps = { ...defaultCaps };
  function player(account, beans = 200) {
    const { token, me } = execute(
      state,
      { op: "register", args: { name: account, password: "BrawlTest99" } },
      now,
      caps,
    );
    const call = (op, args = {}, id = randomUUID()) => {
      const next = structuredClone(state);
      const res = execute(next, { op, args, id, token }, now, caps);
      state = next;
      return res;
    };
    call("activate");
    if (beans > 0) state.users[me.id].beans = beans;
    return {
      id: me.id,
      call,
      profile: (room) => call("sync", room ? { room } : {}).me,
    };
  }
  return {
    player,
    state: () => state,
    now: () => now,
    setCaps(next) {
      caps = { ...caps, ...next };
    },
    clock(ms) {
      now += ms;
      tick(state, now);
    },
  };
}

function foldCurrentHand(f, playersById, roomId) {
  const room = f.state().rooms[roomId];
  assert.ok(room.hand && room.hand.street !== "done", "expected active hand");
  const actorId = room.order[room.hand.actor];
  const actor = playersById[actorId];
  assert.ok(actor, "expected actor player");
  actor.call("act", {
    room: roomId,
    version: room.version,
    action: { kind: "fold" },
  });
}

function finishHandWithWinner(f, playersById, roomId, loserId) {
  const state = f.state();
  const room = state.rooms[roomId];
  assert.ok(room.hand && room.hand.street !== "done", "expected active hand");
  // Drive actions until loserId acts, then fold loserId; otherwise call/check.
  for (let guard = 0; guard < 12 && room.hand && room.hand.street !== "done"; guard++) {
    const curRoom = f.state().rooms[roomId];
    if (!curRoom.hand || curRoom.hand.street === "done") break;
    const actorId = curRoom.order[curRoom.hand.actor];
    const actor = playersById[actorId];
    if (actorId === loserId) {
      actor.call("act", { room: roomId, version: curRoom.version, action: { kind: "fold" } });
      break;
    }
    actor.call("act", { room: roomId, version: curRoom.version, action: { kind: "call" } });
  }
}

function totalChipsInRoom(state, roomId) {
  const room = state.rooms[roomId];
  const handChips = room.hand && room.hand.street !== "done"
    ? room.hand.seats.reduce((sum, s) => sum + s.stack + s.total, 0)
    : room.members.reduce((sum, m) => sum + m.stack, 0);
  const wallets = Object.values(state.users).reduce((sum, u) => sum + u.balance, 0);
  return handChips + wallets;
}

test("brawl room is strictly isolated from classic rooms, charges 50 beans, and can be hot-disabled", () => {
  const f = fixture({ brawlEnabled: true });
  const poor = f.player("PoorHost", 30);
  const rich = f.player("RichHost", 200);
  const guest = f.player("GuestOne", 0);

  // Classic room: free (0 beans), gameMode="classic", no brawl state at all
  const classic = poor.call("create", { title: "经典房", capacity: 6, buy: 400 }).me.room;
  assert.equal(classic.gameMode, "classic");
  assert.equal(classic.brawl, undefined);
  assert.equal(f.state().rooms[classic.id].brawl, undefined);
  assert.equal(poor.profile().beans, 30);

  // Classic room with both reveal switches costs 10 + 10 = 20 beans
  const revealRoom = poor.call("create", {
    title: "看牌房",
    capacity: 6,
    buy: 400,
    autoRevealHoles: true,
    autoRevealBoard: true,
  }).me.room;
  assert.equal(revealRoom.gameMode, "classic");
  assert.equal(revealRoom.brawl, undefined);
  assert.equal(poor.profile().beans, 10);

  // Brawl room requires 50 beans; insufficient beans rejects atomically
  assert.throws(
    () => poor.call("create", { title: "大乱斗穷", capacity: 6, buy: 400, gameMode: "brawl" }),
    /BEANS/,
  );
  assert.equal(poor.profile().beans, 10);

  // Brawl room creation charges 50 beans (+10 if autoRevealHoles enabled)
  const brawl = rich.call("create", {
    title: "海克斯一桌",
    capacity: 6,
    buy: 400,
    gameMode: "brawl",
    autoRevealHoles: true,
  }).me.room;
  assert.equal(brawl.gameMode, "brawl");
  assert.ok(brawl.brawl);
  assert.equal(rich.profile().beans, 200 - BRAWL_ROOM_COST - 10);

  // Guest joins brawl room without paying extra room beans
  guest.call("join", { code: brawl.code, watch: true });
  guest.call("sit", { room: brawl.id, buy: 400, seat: 1 });
  assert.equal(guest.profile(brawl.id).room.gameMode, "brawl");

  // Hot-disable brawl mode: creating new brawl rooms fails with UNAVAILABLE, classic still works
  f.setCaps({ brawlEnabled: false });
  assert.throws(
    () => rich.call("create", { title: "已下线大乱斗", capacity: 6, buy: 400, gameMode: "brawl" }),
    /UNAVAILABLE/,
  );
  const classicStillWorks = rich.call("create", { title: "经典不受影响", capacity: 6, buy: 400 }).me.room;
  assert.equal(classicStillWorks.gameMode, "classic");
  assert.equal(classicStillWorks.brawl, undefined);
});

test("ops feature switch API toggles brawl mode online/offline and persists to disk", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "poker-brawl-feat-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "web");
  const releases = join(dir, "releases");
  await mkdir(root, { recursive: true });
  await mkdir(releases, { recursive: true });

  const featureStore = createFeatureStore(dir);
  assert.equal(featureStore.isEnabled("brawl"), true);

  let broadcasts = 0;
  const state = blank();
  const opsHandler = opsWalletHandler(
    () => state,
    async (apply) => apply(state),
    async () => ({ items: [] }),
    null,
    () => {
      broadcasts += 1;
    },
    featureStore,
  );
  const handler = webHandler(root, false, opsHandler);
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const auth = "Basic " + Buffer.from("test1234:test1234").toString("base64");

  // GET current features
  const getRes = await fetch(base + "/ops/api/features", { headers: { Authorization: auth } });
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), { features: { brawl: true } });

  // POST disable brawl
  const offRes = await fetch(base + "/ops/api/features", {
    method: "POST",
    headers: {
      Authorization: auth,
      Origin: base,
      "X-Ops-Action": "features",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ brawl: false }),
  });
  assert.equal(offRes.status, 200);
  assert.deepEqual(await offRes.json(), { features: { brawl: false } });
  assert.equal(featureStore.isEnabled("brawl"), false);
  assert.equal(broadcasts, 1);

  // Reload from disk verifies persistence
  const reloaded = createFeatureStore(dir);
  assert.equal(reloaded.isEnabled("brawl"), false);
});

test("brawl draft triggers on hand 1 (4 offers), timeout auto-picks, next wave 5-10 hands later voids old cards", () => {
  const f = fixture({ brawlEnabled: true });
  const a = f.player("DraftA", 200);
  const b = f.player("DraftB", 200);

  const room = a.call("create", { title: "选卡周期测试", capacity: 6, buy: 400, gameMode: "brawl" }).me.room;
  b.call("join", { code: room.code, watch: true });
  b.call("sit", { room: room.id, buy: 400, seat: 1 });

  // Trigger 10s first-hand countdown -> starts Wave 1 draft before dealing hand 1
  f.clock(10000);
  const viewA = a.profile(room.id).room;
  const viewB = b.profile(room.id).room;
  assert.equal(viewA.status, "waiting");
  assert.ok(viewA.brawl.draft);
  assert.equal(viewA.brawl.draft.round, 1);
  assert.equal(viewA.brawl.draft.offers.length, 4);
  assert.equal(new Set(viewA.brawl.draft.offers.map((c) => c.id)).size, 4);
  assert.equal(viewA.brawl.draft.picked, null);

  // Player A picks first offer; draft waits for B
  const chosenA = viewA.brawl.draft.offers[0].id;
  a.call("brawlPick", { room: room.id, card: chosenA });
  assert.equal(a.profile(room.id).room.brawl.draft.picked, chosenA);
  assert.equal(a.profile(room.id).room.status, "waiting");

  // Player B does not pick -> after 12s timeout, B auto-picks first offer and next tick deals hand 1
  const expectedAutoB = viewB.brawl.draft.offers[0].id;
  f.clock(BRAWL_DRAFT_MS + 100);
  const rawRoom = f.state().rooms[room.id];
  assert.equal(rawRoom.brawl.draft, null);
  assert.equal(rawRoom.brawl.cards[a.id].id, chosenA);
  assert.equal(rawRoom.brawl.cards[b.id].id, expectedAutoB);
  // Next draft is scheduled 5-10 hands after hand 1 (i.e. hand 6..11)
  assert.ok(rawRoom.brawl.nextDraftAt >= 6 && rawRoom.brawl.nextDraftAt <= 11);

  // Hand 1 is now playing
  assert.equal(rawRoom.status, "playing");
  assert.equal(rawRoom.number, 1);

  // Inject an unspent card and jump nextDraftAt to verify new wave voids old cards immediately
  rawRoom.brawl.cards[a.id] = { id: "silence", remainingHands: 3, remainingUses: 3 };
  rawRoom.brawl.nextDraftAt = 2;
  foldCurrentHand(f, { [a.id]: a, [b.id]: b }, room.id);
  f.clock(5000);
  assert.equal(f.state().rooms[room.id].brawl.draft.round, 2);
  // Old unspent card was wiped when Wave 2 arrived
  assert.deepEqual(f.state().rooms[room.id].brawl.cards, {});
});

test("brawl active & passive skill cards enforce rules, privacy, deck integrity, and chip conservation", () => {
  const f = fixture({ brawlEnabled: true });
  const a = f.player("SkillA", 200);
  const b = f.player("SkillB", 200);
  const byId = { [a.id]: a, [b.id]: b };

  const room = a.call("create", { title: "技能全测", capacity: 6, buy: 800, gameMode: "brawl" }).me.room;
  b.call("join", { code: room.code, watch: true });
  b.call("sit", { room: room.id, buy: 800, seat: 1 });
  const initialTotalChips = totalChipsInRoom(f.state(), room.id);

  // Start Wave 1 (after 10s first-hand countdown) and pick quickly to enter Hand 1
  f.clock(10000);
  const da = a.profile(room.id).room.brawl.draft.offers[0].id;
  const db = b.profile(room.id).room.brawl.draft.offers[0].id;
  a.call("brawlPick", { room: room.id, card: da });
  b.call("brawlPick", { room: room.id, card: db });
  assert.equal(f.state().rooms[room.id].status, "playing");

  // 1. Mulligan (起手重铸): replaces hole[0], keeps 52 unique cards in deck + seats
  {
    const raw = f.state().rooms[room.id];
    raw.brawl.cards[a.id] = { id: "mulligan", remainingHands: 3, remainingUses: 2 };
    const beforeHole0 = raw.hand.seats[raw.order.indexOf(a.id)].hole[0];
    a.call("brawlCast", { room: room.id, index: 0 });
    const after = f.state().rooms[room.id];
    const allCards = [
      ...after.hand.deck,
      ...after.hand.board,
      ...after.hand.seats.flatMap((s) => s.hole),
    ];
    assert.equal(allCards.length, 52);
    assert.equal(new Set(allCards.map((c) => `${c.rank}${c.suit}`)).size, 52);
    assert.notEqual(
      `${after.hand.seats[after.order.indexOf(a.id)].hole[0].rank}${after.hand.seats[after.order.indexOf(a.id)].hole[0].suit}`,
      `${beforeHole0.rank}${beforeHole0.suit}`,
    );
    assert.equal(after.brawl.cards[a.id].remainingUses, 1);
    // Cannot cast twice in the same hand
    assert.throws(() => a.call("brawlCast", { room: room.id, index: 0 }), /LIMIT/);
  }

  // 2. Silence (沉默领域): target cannot raise on this street
  {
    const raw = f.state().rooms[room.id];
    const actorUid = raw.order[raw.hand.actor];
    const otherUid = actorUid === a.id ? b.id : a.id;
    delete raw.brawl.handState.usedThisHand[otherUid];
    raw.brawl.cards[otherUid] = { id: "silence", remainingHands: 2, remainingUses: 2 };
    byId[otherUid].call("brawlCast", { room: room.id, to: actorUid });
    const actorView = byId[actorUid].profile(room.id).room;
    assert.equal(actorView.hand.legal.canRaise, false);
    assert.throws(
      () =>
        byId[actorUid].call("act", {
          room: room.id,
          version: actorView.version,
          action: { kind: "raise", to: 40 },
        }),
      /ACTION/,
    );
  }

  // 3. Open Storm (全桌明牌风暴): everyone sees opponent's 1st hole card
  {
    const raw = f.state().rooms[room.id];
    delete raw.brawl.handState.usedThisHand[a.id];
    raw.brawl.cards[a.id] = { id: "open_storm", remainingHands: 2, remainingUses: 1 };
    a.call("brawlCast", { room: room.id });
    const aView = a.profile(room.id).room;
    const bSeatIdx = aView.hand.seats.findIndex((s) => s.id === b.id);
    assert.equal(aView.hand.seats[bSeatIdx].hole.length, 1);
    assert.equal(f.state().rooms[room.id].brawl.cards[a.id], undefined); // 1 use exhausted -> deleted
  }

  // 4. Suit Peek (花色透视): rejected on preflop, private to caster on flop
  {
    const raw = f.state().rooms[room.id];
    delete raw.brawl.handState.usedThisHand[a.id];
    raw.brawl.cards[a.id] = { id: "suit_peek", remainingHands: 3, remainingUses: 2 };
    assert.throws(() => a.call("brawlCast", { room: room.id, to: b.id }), /STATE/);

    // Advance to flop
    for (let i = 0; i < 6; i++) {
      const cur = f.state().rooms[room.id];
      if (cur.hand.street === "flop") break;
      const actorId = cur.order[cur.hand.actor];
      byId[actorId].call("act", { room: room.id, version: cur.version, action: { kind: "call" } });
    }
    assert.equal(f.state().rooms[room.id].hand.street, "flop");
    a.call("brawlCast", { room: room.id, to: b.id });
    const aView = a.profile(room.id).room;
    const bView = b.profile(room.id).room;
    assert.ok(aView.brawl.suitPeeks[b.id]);
    assert.deepEqual(bView.brawl.suitPeeks, {});
  }

  // Advance street to River to test River Rewind (河牌时光机) + Free Review (顺手牵羊)
  {
    const raw = f.state().rooms[room.id];
    raw.brawl.cards[b.id] = { id: "free_review", remainingHands: 3, remainingUses: 3 };
    for (let i = 0; i < 16; i++) {
      const cur = f.state().rooms[room.id];
      if (cur.hand.street === "river" || cur.hand.street === "done") break;
      const actorId = cur.order[cur.hand.actor];
      byId[actorId].call("act", { room: room.id, version: cur.version, action: { kind: "call" } });
    }
    const cur = f.state().rooms[room.id];
    assert.equal(cur.hand.street, "river");
    delete cur.brawl.handState.usedThisHand[a.id];
    cur.brawl.cards[a.id] = { id: "river_rewind", remainingHands: 2, remainingUses: 1 };
    const oldRiver = cur.hand.board[4];
    const beforeRiverCount =
      cur.hand.deck.length + cur.hand.board.length + cur.hand.seats.flatMap((s) => s.hole).length;
    a.call("brawlCast", { room: room.id });
    const after = f.state().rooms[room.id];
    assert.notEqual(
      `${after.hand.board[4].rank}${after.hand.board[4].suit}`,
      `${oldRiver.rank}${oldRiver.suit}`,
    );
    const allCards = [
      ...after.hand.deck,
      ...after.hand.board,
      ...after.hand.seats.flatMap((s) => s.hole),
    ];
    assert.equal(allCards.length, beforeRiverCount);
    assert.equal(new Set(allCards.map((c) => `${c.rank}${c.suit}`)).size, beforeRiverCount);

    // Finish hand by folding -> B has free_review passive, so B still sees A's full 2 hole cards for free!
    foldCurrentHand(f, byId, room.id);
    const bDoneView = b.profile(room.id).room;
    const aSeatInBView = bDoneView.hand.seats.find((s) => s.id === a.id);
    assert.equal(aSeatInBView.hole.length, 2);
  }

  // Strict chip conservation
  assert.equal(totalChipsInRoom(f.state(), room.id), initialTotalChips);
});

test("squid game cards (glass_bridge, time_bomb) and 5-loss-streak passive trigger and reset accurately", () => {
  const f = fixture({ brawlEnabled: true });
  const a = f.player("SquidA", 200);
  const b = f.player("SquidB", 200);
  const byId = { [a.id]: a, [b.id]: b };

  const room = a.call("create", { title: "鱿鱼惩罚验证", capacity: 6, buy: 1000, gameMode: "brawl" }).me.room;
  b.call("join", { code: room.code, watch: true });
  b.call("sit", { room: room.id, buy: 1000, seat: 1 });

  // Wave 1 draft (after 10s first-hand countdown)
  f.clock(10000);
  a.call("brawlPick", { room: room.id, card: a.profile(room.id).room.brawl.draft.offers[0].id });
  b.call("brawlPick", { room: room.id, card: b.profile(room.id).room.brawl.draft.offers[0].id });

  // Push nextDraftAt far away so drafts don't interrupt our 7-hand sequence
  f.state().rooms[room.id].brawl.nextDraftAt = 99;

  // Test Glass Bridge (玻璃桥): miss exposes caster's hole[0]; hit privately peeks opponent's hole[0]
  {
    const raw = f.state().rooms[room.id];
    const bCard0 = raw.hand.seats[raw.order.indexOf(b.id)].hole[0];
    const bIsRed = bCard0.suit === "H" || bCard0.suit === "D";
    // First test wrong guess -> A exposes own hole[0]
    raw.brawl.cards[a.id] = { id: "glass_bridge", remainingHands: 3, remainingUses: 2 };
    a.call("brawlCast", { room: room.id, to: b.id, choice: bIsRed ? "black" : "red" });
    const bView = b.profile(room.id).room;
    const aSeatInB = bView.hand.seats.find((s) => s.id === a.id);
    assert.equal(aSeatInB.hole.length, 1);

    // Then test right guess -> A privately peeks B's hole[0]
    delete f.state().rooms[room.id].brawl.handState.usedThisHand[a.id];
    a.call("brawlCast", { room: room.id, to: b.id, choice: bIsRed ? "red" : "black" });
    const aView = a.profile(room.id).room;
    const bSeatInA = aView.hand.seats.find((s) => s.id === b.id);
    assert.equal(bSeatInA.hole.length, 1);
  }

  // Test Time Bomb (定时炸弹): A plants on B, B loses 3 hands -> detonates on hand 4
  {
    const raw = f.state().rooms[room.id];
    delete raw.brawl.handState.usedThisHand[a.id];
    raw.brawl.cards[a.id] = { id: "time_bomb", remainingHands: 3, remainingUses: 1 };
    a.call("brawlCast", { room: room.id, to: b.id });
    assert.equal(f.state().rooms[room.id].brawl.bombs[b.id].countdown, 3);
  }

  // Make B lose 5 hands in a row
  for (let handNo = 1; handNo <= SQUID_LOSS_THRESHOLD; handNo++) {
    finishHandWithWinner(f, byId, room.id, b.id);
    assert.equal(f.state().rooms[room.id].brawl.streaks[b.id], handNo);
    assert.equal(f.state().rooms[room.id].brawl.streaks[a.id], 0);
    if (handNo === 3) {
      // Bomb detonated after 3 non-wins!
      assert.equal(f.state().rooms[room.id].brawl.bombs[b.id], undefined);
      assert.equal(f.state().rooms[room.id].brawl.pendingPenalties[b.id], "bomb_boom");
    }
    f.clock(5000);
    if (handNo === 3) {
      // Hand 4 starts with bomb_boom penalty active (exposed card + halved turn clock)
      assert.equal(f.state().rooms[room.id].brawl.handState.penalties[b.id], "bomb_boom");
      const aView = a.profile(room.id).room;
      const bSeat = aView.hand.seats.find((s) => s.id === b.id);
      assert.equal(bSeat.hole.length, 1);
    }
  }

  // Hand 6: B has 5 consecutive losses -> Squid open_card passive triggers automatically!
  assert.equal(f.state().rooms[room.id].brawl.handState.penalties[b.id], "open_card");
  {
    const aView = a.profile(room.id).room;
    const bSeat = aView.hand.seats.find((s) => s.id === b.id);
    assert.equal(bSeat.hole.length, 1);
    assert.equal(aView.brawl.seats[b.id].lossStreak, 5);
    assert.equal(aView.brawl.seats[b.id].penalty, "open_card");
  }

  // Hand 6 ends with B losing again -> streak = 6 -> Hand 7 triggers fast_clock passive
  finishHandWithWinner(f, byId, room.id, b.id);
  f.clock(5000);
  assert.equal(f.state().rooms[room.id].brawl.handState.penalties[b.id], "fast_clock");

  // Hand 7: B wins (A folds) -> B's streak resets to 0 and recovery banner fires!
  finishHandWithWinner(f, byId, room.id, a.id);
  assert.equal(f.state().rooms[room.id].brawl.streaks[b.id], 0);
  const events = f.state().rooms[room.id].brawl.events;
  assert.ok(events.some((e) => e.kind === "recover"));
});
