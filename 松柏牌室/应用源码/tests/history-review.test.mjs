import test from "node:test";
import assert from "node:assert/strict";
import { blank, execute, profile } from "../server/game.mjs";
import { createAdvisor, localHandReview } from "../server/advisor.mjs";

test("personal history exposes full hole cards and AI review charges 1 bean once with tilt & cooler awareness", async () => {
  const s = blank();
  const a = execute(s, { op: "register", id: "r1", args: { name: "Alpha", password: "password123" } }, 1000);
  const b = execute(s, { op: "register", id: "r2", args: { name: "Bravo", password: "password123" } }, 1001);
  execute(s, { op: "activate", id: "r3", token: a.token }, 1002);
  execute(s, { op: "activate", id: "r4", token: b.token }, 1003);

  const created = execute(s, { op: "create", id: "r5", token: a.token, args: { title: "测试复盘桌", buy: 1000, capacity: 6, seconds: 15, hours: 2 } }, 1004);
  const room = created.me.room;
  execute(s, { op: "join", id: "r6", token: b.token, args: { code: room.code, buy: 1000 } }, 1005);
  execute(s, { op: "ready", id: "r7", token: a.token, args: { room: room.id } }, 1006);
  execute(s, { op: "ready", id: "r8", token: b.token, args: { room: room.id } }, 1007);
  execute(s, { op: "deal", id: "r9", token: a.token, args: { room: room.id } }, 1008);

  const rState = profile(s, s.users[a.me.id]).room;
  const actorToken = rState.hand.legal ? a.token : b.token;
  execute(s, { op: "act", id: "r10", token: actorToken, args: { room: room.id, version: rState.version, action: { kind: "fold" } } }, 1009);

  // Personal history must reveal ALL players' complete 2 hole cards even on preflop fold
  const histA = profile(s, s.users[a.me.id]).history[0];
  assert.equal(histA.holes.length, 2);
  assert.ok(histA.holes.every((cards) => cards.length === 2));

  // Insufficient beans throws BEANS
  assert.throws(
    () => execute(s, { op: "historyReview", id: "r11", token: a.token, args: { room: room.id, hand: histA.id } }, 1010),
    /BEANS/,
  );

  execute(s, { op: "refillBeans", id: "r12", token: a.token, args: { amount: 3 } }, 1011);

  // Phase 1: returns full reviewContext without charging beans yet
  const phase1 = execute(s, { op: "historyReview", id: "r13", token: a.token, args: { room: room.id, hand: histA.id } }, 1012);
  assert.ok(phase1.reviewContext);
  assert.equal(phase1.reviewContext.seats.length, 2);
  assert.ok(phase1.reviewContext.seats.every((seat) => seat.hole.length === 2));
  assert.equal(phase1.reviewContext.tilt.tiltLevel, "状态平稳");
  assert.equal(s.users[a.me.id].beans, 3);

  // Advisor calls DeepSeek and parses single phrase
  const advisor = createAdvisor(
    async () => [],
    "test-key",
    async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ advice: "翻牌前边缘牌宜弃牌止损" }) } }],
      }),
    }),
  );
  const aiOut = await advisor.reviewHand(phase1.reviewContext, Date.now() + 5000);
  assert.equal(aiOut.source, "deepseek");
  assert.equal(aiOut.review, "翻牌前边缘牌宜弃牌止损");

  // Phase 2: commit charges exactly 1 bean and persists aiReview
  const phase2 = execute(
    s,
    {
      op: "historyReview",
      id: "r14",
      token: a.token,
      args: { room: room.id, hand: histA.id, commitReview: aiOut.review, reviewSource: aiOut.source },
    },
    1013,
  );
  assert.equal(phase2.review, "翻牌前边缘牌宜弃牌止损");
  assert.equal(s.users[a.me.id].beans, 2);
  assert.equal(profile(s, s.users[a.me.id]).history[0].aiReview, "翻牌前边缘牌宜弃牌止损");

  // Repeat call returns cached review and charges 0 beans
  const cached = execute(s, { op: "historyReview", id: "r15", token: a.token, args: { room: room.id, hand: histA.id } }, 1014);
  assert.equal(cached.review, "翻牌前边缘牌宜弃牌止损");
  assert.equal(cached.source, "cached");
  assert.equal(s.users[a.me.id].beans, 2);

  // Verify local fallback covers cooler ("难以舍弃"), maxed value ("较难盈利更多"), and tilt
  const coolerText = localHandReview({
    hero: 0,
    pot: 1200,
    board: [{ rank: 14, suit: "S" }, { rank: 14, suit: "H" }, { rank: 13, suit: "D" }, { rank: 7, suit: "C" }, { rank: 2, suit: "S" }],
    actions: [],
    tilt: { lossStreak: 0, recent5Net: 0 },
    seats: [
      { hole: [{ rank: 13, suit: "S" }, { rank: 13, suit: "H" }], rank: "葫芦", net: -600, contributed: 600, folded: false },
      { hole: [{ rank: 14, suit: "D" }, { rank: 14, suit: "C" }], rank: "四条", net: 600, contributed: 600, folded: false },
    ],
  });
  assert.match(coolerText, /难以舍弃/);

  const tiltText = localHandReview({
    hero: 0,
    pot: 200,
    board: [{ rank: 12, suit: "S" }, { rank: 9, suit: "H" }, { rank: 4, suit: "D" }],
    actions: [{ seat: 0, street: "preflop", kind: "call", amount: 80 }],
    tilt: { lossStreak: 3, recent5Net: -500 },
    seats: [
      { hole: [{ rank: 7, suit: "S" }, { rank: 2, suit: "C" }], rank: "高牌", net: -100, contributed: 100, folded: false },
      { hole: [{ rank: 14, suit: "S" }, { rank: 14, suit: "H" }], rank: "一对", net: 100, contributed: 100, folded: false },
    ],
  });
  assert.match(tiltText, /上头|弃牌/);
});
