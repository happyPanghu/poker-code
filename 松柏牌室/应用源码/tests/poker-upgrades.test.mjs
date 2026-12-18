import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { blank, execute, tick } from "../server/game.mjs";
import { generateNickname, formatTableName } from "../src/online/nicknames.ts";
import { evaluateSliderPoint } from "../src/online/raiseSliderLogic.ts";
import { bestFiveKeys } from "../src/poker/hand.ts";
import { buildRunoutSchedule, computeRunoutState, settlementDelayMs } from "../src/poker/runoutTiming.ts";

function fixture() {
  let state = blank();
  let now = Date.now();
  function player(account) {
    const { token, me } = execute(
      state,
      { op: "register", args: { name: account, password: "UpgradeTest99" } },
      now,
    );
    const call = (op, args = {}, id = randomUUID()) => {
      const next = structuredClone(state);
      const res = execute(next, { op, args, id, token }, now, { aiAvailable: true });
      state = next;
      return res;
    };
    call("activate");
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
    clock(ms) {
      now += ms;
      tick(state, now);
    },
  };
}

test("nickname hides account name everywhere, supports random combos, updates live, and clamps display length", () => {
  const f = fixture();
  const a = f.player("secret_account_alpha");
  const b = f.player("secret_account_beta");

  // Before setting nickname, account name is never exposed in displayName or room views
  assert.equal(a.profile().nickname, "");
  assert.notEqual(a.profile().displayName, "secret_account_alpha");

  const r = a.call("create", { title: "昵称验证", capacity: 6, buy: 400 }).me.room;
  b.call("join", { code: r.code, watch: true });
  assert.ok(r.members.every((m) => m.name !== "secret_account_alpha"));

  // Set fun custom nicknames
  assert.throws(() => a.call("nickname", { nickname: "a" }), /INPUT/);
  assert.throws(() => a.call("nickname", { nickname: "一二三四五六七八九十十一十二" }), /INPUT/);
  a.call("nickname", { nickname: "萝卜炖牛腩" });
  b.call("nickname", { nickname: "你不如他" });

  assert.equal(a.profile().nickname, "萝卜炖牛腩");
  assert.equal(a.profile().displayName, "萝卜炖牛腩");

  b.call("sit", { room: r.id, buy: 400, seat: 2 });
  f.clock(10000);
  const live = a.profile(r.id).room;
  assert.deepEqual(
    live.members.map((m) => m.name).sort(),
    ["你不如他", "萝卜炖牛腩"],
  );
  assert.ok(live.hand.seats.every((s) => !s.name.includes("secret_account")));
  assert.ok(live.hand.seats.every((s) => typeof s.id === "string"));

  // Random generator & visual width truncation
  for (let i = 0; i < 20; i++) {
    const nick = generateNickname();
    assert.ok(nick.length >= 2 && nick.length <= 10);
  }
  assert.equal(formatTableName("萝卜炖牛腩", 12), "萝卜炖牛腩");
  assert.equal(formatTableName("超级无敌麻辣小龙虾王", 12), "超级无敌麻辣…");
});

test("clicking room joins directly as spectator, then sit buys in with custom amount >= room minimum", () => {
  const f = fixture();
  const host = f.player("JoinHost");
  const guest = f.player("JoinGuest");
  host.call("nickname", { nickname: "房主大厨" });
  guest.call("nickname", { nickname: "路过牌圣" });

  const room = host.call("create", { capacity: 6, buy: 1000, peek: true }).me.room;
  // Guest enters room directly as spectator (no consent block on watch)
  const entered = guest.call("join", { room: room.id, watch: true }).me;
  assert.equal(entered.room.id, room.id);
  const guestMember = entered.room.members.find((m) => m.id === guest.id);
  assert.equal(guestMember.watching, true);
  assert.equal(entered.balance, 10000);

  // Below minimum buy-in fails; default minimum or higher slider value succeeds
  assert.throws(() => guest.call("sit", { room: room.id, seat: 3, buy: 400 }), /BUYIN/);
  const seated = guest.call("sit", { room: room.id, seat: 3, buy: 2400 }).me;
  const seatedMember = seated.room.members.find((m) => m.id === guest.id);
  assert.equal(seatedMember.watching, false);
  assert.equal(seatedMember.seatNo, 3);
  assert.equal(seatedMember.stack, 2400);
  assert.equal(seated.balance, 7600);
});

test("multi-room allows creating and joining multiple rooms simultaneously and evicts idle player from abandoned room", () => {
  const f = fixture();
  const a = f.player("MultiA");
  const b = f.player("MultiB");
  const roomA = a.call("create", { title: "房间A", capacity: 6, buy: 1000 }).me.room;
  b.call("join", { code: roomA.code, buy: 1000 });

  // While still in Room A, player A creates Room B freely without being forced back to Room A
  const createdB = a.call("create", { title: "房间B", capacity: 6, buy: 1000 }).me;
  const roomB = createdB.room;
  assert.notEqual(roomB.id, roomA.id);
  assert.equal(createdB.myRooms.length, 2);
  assert.deepEqual(
    createdB.myRooms.map((x) => x.id).sort(),
    [roomA.id, roomB.id].sort(),
  );

  // Sync can focus either Room A or Room B independently
  assert.equal(a.profile(roomA.id).room.id, roomA.id);
  assert.equal(a.profile(roomB.id).room.id, roomB.id);
  assert.equal(
    a.profile().publicTables.find((t) => t.id === roomA.id).inRoom,
    true,
  );

  // If A leaves Room B, A still stays in Room A with Room B chips refunded
  a.call("leave", { room: roomB.id });
  assert.equal(a.profile().myRooms.length, 1);
  assert.equal(a.profile().myRooms[0].id, roomA.id);
  assert.equal(a.profile().balance, 9000);
});

test("dissolve immediately cancels hand without settlement, refunds pre-hand stacks, and wipes all room data", () => {
  const f = fixture();
  const host = f.player("DissolveHost");
  const guest = f.player("DissolveGuest");
  const room = host.call("create", { title: "解散测试", capacity: 6, buy: 1000 }).me.room;
  guest.call("join", { code: room.code, buy: 1000 });
  f.clock(10000);

  // Raise mid-hand so chips are in the pot
  let live = host.profile(room.id).room;
  assert.equal(live.status, "playing");
  const actor = live.hand.seats[live.hand.actor].id === host.id ? host : guest;
  actor.call("act", { room: room.id, version: live.version, action: { kind: "raise", to: 200 } });

  // Non-host cannot dissolve
  assert.throws(() => guest.call("dissolve", { room: room.id }), /ROLE/);

  // Host dissolves immediately: zero settlement, full 10000 restored to both, no closedTables, no history
  host.call("dissolve", { room: room.id });
  assert.equal(host.profile().room, null);
  assert.equal(guest.profile().room, null);
  assert.equal(host.profile().balance, 10000);
  assert.equal(guest.profile().balance, 10000);
  assert.equal(host.profile().closedTables.some((t) => t.id === room.id), false);
  assert.equal(guest.profile().closedTables.some((t) => t.id === room.id), false);
  assert.equal(host.profile().history.some((h) => h.id.startsWith(room.id + "-")), false);
  assert.throws(() => host.call("finalScores", { room: room.id }), /ROOM/);
});

test("close finishes the current hand, exposes final report to everyone, and removes the room", () => {
  const f = fixture();
  const host = f.player("CloseHost");
  const guest = f.player("CloseGuest");
  const room = host.call("create", { title: "关闭测试", capacity: 6, buy: 1000 }).me.room;
  guest.call("join", { code: room.code, buy: 1000 });
  f.clock(10000);

  host.call("close", { room: room.id });
  assert.equal(host.profile(room.id).room.status, "closing");

  // Finish the current hand
  const live = host.profile(room.id).room;
  const actor = live.hand.seats[live.hand.actor].id === host.id ? host : guest;
  actor.call("act", { room: room.id, version: live.version, action: { kind: "fold" } });

  // Room is now closed and both players can view final scores
  assert.equal(host.profile().room, null);
  assert.equal(guest.profile().room, null);
  assert.equal(host.profile().closedTables[0].id, room.id);
  assert.equal(guest.profile().closedTables[0].id, room.id);
  const scores = guest.call("finalScores", { room: room.id }).scores;
  assert.equal(scores.length, 2);
  assert.equal(scores.reduce((sum, s) => sum + s.net, 0), 0);
});

test("two independent 10-bean switches auto-reveal all holes and remaining board for everyone for free", () => {
  const f = fixture();
  const host = f.player("SwitchHost");
  const guest = f.player("SwitchGuest");
  const viewer = f.player("SwitchViewer");

  // Insufficient beans fails atomically for both switches (20 beans total)
  host.call("refillBeans", { amount: 19 });
  assert.throws(
    () => host.call("create", { capacity: 6, buy: 1000, autoRevealHoles: true, autoRevealBoard: true }),
    /BEANS/,
  );
  assert.equal(host.profile().beans, 19);

  // Add 1 bean -> 20 beans -> create succeeds and charges 20 once
  host.call("refillBeans", { amount: 1 });
  const created = host.call("create", {
    capacity: 6,
    buy: 1000,
    autoRevealHoles: true,
    autoRevealBoard: true,
  }).me;
  assert.equal(created.beans, 0);
  const room = created.room;
  assert.equal(room.autoRevealHoles, true);
  assert.equal(room.autoRevealHolesPaid, true);
  assert.equal(room.autoRevealBoard, true);
  assert.equal(room.autoRevealBoardPaid, true);

  guest.call("join", { code: room.code, buy: 1000 });
  viewer.call("join", { code: room.code, watch: true });
  f.clock(10000);

  // Fold preflop -> everyone (including viewer with 0 beans) sees ALL hole cards AND all 5 undealt board cards!
  const live = host.profile(room.id).room;
  const actor = live.hand.seats[live.hand.actor].id === host.id ? host : guest;
  actor.call("act", { room: room.id, version: live.version, action: { kind: "fold" } });

  for (const p of [host, guest, viewer]) {
    const view = p.profile(room.id).room;
    assert.equal(view.reviewed, true);
    assert.ok(view.hand.seats.every((s) => s.hole.length === 2));
    assert.equal(view.runoutCards.length, 5);
    assert.equal(p.profile().beans, 0);
  }

  // Room history also exposes all holes and remaining board for free
  const report = viewer.call("roomReport", { room: room.id }).report;
  assert.ok(report.hands[0].holes.every((h) => h.length === 2));
  assert.equal(report.hands[0].runoutCards.length, 5);

  // Toggling off and back on costs 0 beans because already paid for this room
  host.call("roomOptions", { room: room.id, autoRevealHoles: false, autoRevealBoard: false });
  const reEnabled = host.call("roomOptions", { room: room.id, autoRevealHoles: true, autoRevealBoard: true }).me;
  assert.equal(reEnabled.beans, 0);
  assert.equal(reEnabled.room.autoRevealHoles, true);
  assert.equal(reEnabled.room.autoRevealBoard, true);
});

test("heads-up auto reveal holds both players on the same hand for five seconds after a fold", () => {
  const f = fixture();
  const a = f.player("ReviewHost");
  const b = f.player("ReviewGuest");
  a.call("refillBeans", { amount: 20 });
  const room = a.call("create", {
    capacity: 2, buy: 1000, autoRevealHoles: true, autoRevealBoard: true,
  }).me.room;
  b.call("join", { code: room.code, buy: 1000 });
  f.clock(10000);
  const modes = [[true, true], [false, true], [true, false]];
  for (const [i, [holes, board]] of modes.entries()) {
    const current = f.state().rooms[room.id];
    const actor = current.order[current.hand.actor] === a.id ? a : b;
    actor.call("act", { room: room.id, version: current.version, action: { kind: "fold" } });
    const end = f.now();
    assert.equal(a.profile(room.id).room.reviewUntil, end + 5000);
    f.clock(4999);
    for (const player of [a, b]) {
      const view = player.profile(room.id).room;
      assert.equal(view.number, current.number);
      assert.equal(view.hand.street, "done");
      assert.equal(view.hand.seats.every(s => s.hole.length === 2), holes);
      assert.equal(view.runoutCards?.length ?? 0, board ? 5 : 0);
    }
    assert.throws(() => a.call("deal", { room: room.id }), /STATE/);
    const next = modes[i + 1];
    if (next) a.call("roomOptions", { room: room.id, autoRevealHoles: next[0], autoRevealBoard: next[1] });
    f.clock(1);
    assert.equal(a.profile(room.id).room.number, current.number + 1);
  }
});

test("raise slider shows no number on initial press, keeps All-In past top, and cancels sideways or back to origin", () => {
  const start = { pageX: 200, pageY: 600 };
  const travel = 180;

  // Initial press at origin: armed, no progress/number yet
  const initial = evaluateSliderPoint(start, { pageX: 200, pageY: 600 }, travel, false);
  assert.equal(initial.phase, "armed");
  assert.equal(initial.progress, null);
  assert.equal(initial.slidUp, false);

  // Tiny jitter within deadzone before sliding up: still armed, no number
  const jitter = evaluateSliderPoint(start, { pageX: 202, pageY: 592 }, travel, false);
  assert.equal(jitter.phase, "armed");
  assert.equal(jitter.progress, null);

  // Slide up past deadzone: active with numeric progress
  const mid = evaluateSliderPoint(start, { pageX: 200, pageY: 500 }, travel, false);
  assert.equal(mid.phase, "active");
  assert.ok(mid.progress > 0 && mid.progress < 1);
  assert.equal(mid.slidUp, true);

  // Slide to top and WAY past top: stays active at progress === 1 (All-In), never cancels!
  const atTop = evaluateSliderPoint(start, { pageX: 200, pageY: 420 }, travel, true);
  assert.equal(atTop.phase, "active");
  assert.equal(atTop.progress, 1);

  // At the wider top, the finger can retreat a few pixels while lifting.
  const edge = evaluateSliderPoint(start, { pageX: 275, pageY: 420 }, travel, true);
  const lift = evaluateSliderPoint(start, { pageX: 275, pageY: 423 }, travel, true, edge.progress);
  assert.equal(lift.progress, 1);
  assert.equal(evaluateSliderPoint(start, { pageX: 200, pageY: 423 }, travel, true).progress < 1, true);
  assert.ok(evaluateSliderPoint(start, { pageX: 200, pageY: 440 }, travel, true, 1).progress < 1);
  assert.equal(evaluateSliderPoint(start, { pageX: 285, pageY: 420 }, travel, true, 1).phase, "cancelled");

  const wayPastTop = evaluateSliderPoint(start, { pageX: 220, pageY: 100 }, travel, true);
  assert.equal(wayPastTop.phase, "active");
  assert.equal(wayPastTop.progress, 1);

  // Slide left or right outside track: cancelled
  const leftCancel = evaluateSliderPoint(start, { pageX: 100, pageY: 500 }, travel, true);
  assert.equal(leftCancel.phase, "cancelled");
  assert.equal(leftCancel.progress, null);

  const rightCancelAtAllIn = evaluateSliderPoint(start, { pageX: 310, pageY: 350 }, travel, true);
  assert.equal(rightCancelAtAllIn.phase, "cancelled");
  assert.equal(rightCancelAtAllIn.progress, null);

  // Slide back down to initial press position after having slid up: cancelled
  const backToOrigin = evaluateSliderPoint(start, { pageX: 200, pageY: 598 }, travel, true);
  assert.equal(backToOrigin.phase, "cancelled");
  assert.equal(backToOrigin.progress, null);
});

test("first hand of a room runs a 10s table countdown, cancels if player stands, and does not repeat on hand 2", () => {
  const f = fixture();
  const host = f.player("CountHost");
  const guest = f.player("CountGuest");

  // Single seated player: no countdown yet
  const room = host.call("create", { title: "倒计时房", capacity: 6, buy: 1000 }).me.room;
  assert.equal(room.startCountdownUntil, null);

  // Guest joins as spectator: still no countdown
  guest.call("join", { code: room.code, watch: true });
  assert.equal(host.profile(room.id).room.startCountdownUntil, null);

  // Guest sits down -> 10s countdown immediately begins
  const seated = guest.call("sit", { room: room.id, buy: 1000, seat: 1 }).me.room;
  assert.equal(seated.status, "waiting");
  assert.equal(seated.startCountdownUntil, f.now() + 10000);

  // At 5s: still waiting with countdown active
  f.clock(5000);
  assert.equal(host.profile(room.id).room.status, "waiting");
  assert.equal(host.profile(room.id).room.number, 0);

  // Guest stands up before 10s -> countdown cancels cleanly
  guest.call("stand", { room: room.id });
  assert.equal(host.profile(room.id).room.startCountdownUntil, null);
  f.clock(6000);
  assert.equal(host.profile(room.id).room.status, "waiting");
  assert.equal(host.profile(room.id).room.number, 0);

  // Guest sits again -> fresh 10s countdown
  const resit = guest.call("sit", { room: room.id, buy: 1000, seat: 1 }).me.room;
  assert.equal(resit.startCountdownUntil, f.now() + 10000);
  f.clock(9999);
  assert.equal(host.profile(room.id).room.status, "waiting");

  // At exactly 10000ms -> hand 1 deals and countdown clears
  f.clock(1);
  const live = host.profile(room.id).room;
  assert.equal(live.status, "playing");
  assert.equal(live.number, 1);
  assert.equal(live.startCountdownUntil, null);

  // Hand 1 ends by fold -> Hand 2 uses 2s fold settlement delay without 10s first-hand countdown
  const actor = live.hand.seats[live.hand.actor].id === host.id ? host : guest;
  actor.call("act", { room: room.id, version: live.version, action: { kind: "fold" } });
  assert.equal(host.profile(room.id).room.startCountdownUntil, null);
  f.clock(1999);
  assert.equal(host.profile(room.id).room.number, 1);
  f.clock(1);
  assert.equal(host.profile(room.id).room.number, 2);
});

test("bestFiveKeys identifies exact winning 5 cards and settlement uses 2s fold, 4s showdown, and 1s/2s all-in runout", () => {
  // Exact best 5 cards (flush in hearts from 7 cards)
  const keys = bestFiveKeys(
    [
      { rank: 14, suit: "H" },
      { rank: 2, suit: "S" },
    ],
    [
      { rank: 13, suit: "H" },
      { rank: 9, suit: "H" },
      { rank: 6, suit: "H" },
      { rank: 4, suit: "H" },
      { rank: 13, suit: "C" },
    ],
  );
  assert.deepEqual([...keys].sort(), ["13H", "14H", "4H", "6H", "9H"]);

  // Exact runout schedule: cards 0-2 = 1s gap + 1s flip; cards 3-4 = 2s gap + 2s flip
  const preflop = buildRunoutSchedule(0, 5);
  assert.equal(preflop.totalRevealMs, 14000);
  assert.deepEqual(
    preflop.steps.map((s) => [s.index, s.dealAt, s.flipMs, s.doneAt]),
    [
      [0, 1000, 1000, 2000],
      [1, 3000, 1000, 4000],
      [2, 5000, 1000, 6000],
      [3, 8000, 2000, 10000],
      [4, 12000, 2000, 14000],
    ],
  );
  assert.equal(buildRunoutSchedule(3, 5).totalRevealMs, 8000);
  assert.equal(buildRunoutSchedule(4, 5).totalRevealMs, 4000);

  // Settlement delays: 2s fold, 4s showdown, reveal + 4s all-in
  assert.equal(settlementDelayMs({ prevBoardCount: 0, finalBoardCount: 0, showdown: false }), 2000);
  assert.equal(settlementDelayMs({ prevBoardCount: 5, finalBoardCount: 5, showdown: true }), 4000);
  assert.equal(settlementDelayMs({ prevBoardCount: 0, finalBoardCount: 5, showdown: true }), 18000);
  assert.equal(settlementDelayMs({ prevBoardCount: 3, finalBoardCount: 5, showdown: true }), 12000);
  assert.equal(settlementDelayMs({ prevBoardCount: 4, finalBoardCount: 5, showdown: true }), 8000);
  assert.equal(settlementDelayMs({ prevBoardCount: 5, finalBoardCount: 5, showdown: true, autoReveal: true }), 5000);
  assert.equal(settlementDelayMs({ prevBoardCount: 0, finalBoardCount: 5, showdown: true, autoReveal: true }), 19000);

  // Normal showdown holds for 4s
  const f = fixture();
  const a = f.player("ShowA");
  const b = f.player("ShowB");
  const byId = { [a.id]: a, [b.id]: b };
  const room = a.call("create", { title: "摊牌时长", capacity: 6, buy: 1000 }).me.room;
  b.call("join", { code: room.code, buy: 1000 });
  f.clock(10000);

  // Check/call all the way to river showdown
  for (let i = 0; i < 16; i++) {
    const cur = f.state().rooms[room.id];
    if (!cur.hand || cur.hand.street === "done") break;
    const actorId = cur.order[cur.hand.actor];
    byId[actorId].call("act", { room: room.id, version: cur.version, action: { kind: "call" } });
  }
  assert.equal(f.state().rooms[room.id].hand.street, "done");
  assert.equal(a.profile(room.id).room.number, 1);
  f.clock(3999);
  assert.equal(a.profile(room.id).room.number, 1);
  f.clock(1);
  assert.equal(a.profile(room.id).room.number, 2);

  // Preflop all-in sets server runoutReveal and drives 1-by-1 reveal (0 -> 1 -> 2 -> 3 -> 4 -> 5 -> settled at 14s, next hand at 18s)
  const h2 = f.state().rooms[room.id];
  const actor1Id = h2.order[h2.hand.actor];
  const actor2Id = h2.order.find((id) => id !== actor1Id);
  // The first showdown changes both stacks. Include the blind already posted.
  const actor = h2.hand.seats[h2.hand.actor];
  byId[actor1Id].call("act", { room: room.id, version: h2.version, action: { kind: "raise", to: actor.stack + actor.round } });
  const h2AfterRaise = f.state().rooms[room.id];
  byId[actor2Id].call("act", { room: room.id, version: h2AfterRaise.version, action: { kind: "call" } });
  const allInView = a.profile(room.id).room;
  assert.ok(allInView.runoutReveal);
  assert.equal(allInView.runoutReveal.hand, 2);
  assert.equal(allInView.runoutReveal.from, 0);
  const t0 = allInView.runoutReveal.startedAt;
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0), { count: 0, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 1000), { count: 1, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 3000), { count: 2, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 5000), { count: 3, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 8000), { count: 4, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 12000), { count: 5, settling: true, runoutFrom: 0 });
  assert.deepEqual(computeRunoutState(5, "done", allInView.runoutReveal, 2, t0 + 14000), { count: 5, settling: false, runoutFrom: 0 });
});
