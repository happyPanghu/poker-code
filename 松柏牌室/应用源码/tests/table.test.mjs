import { test } from "node:test";
import assert from "node:assert/strict";
import { act, startHand, nextHand, options } from "../src/poker/table.ts";
const start = (...stacks) =>
  startHand(stacks.map((stack, i) => ({ name: String(i), stack })));
const play = (t, kind, to) => act(t, t.actor, { kind, to });
const checkDown = (t) => {
  let steps = 0;
  while (t.street !== "done") {
    assert.ok(++steps < 60);
    t = play(t, "call");
  }
  return t;
};
test("heads-up button acts first before flop and last after, big blind has an option", () => {
  let t = start(1000, 1000);
  assert.equal(t.actor, 0);
  t = play(t, "call");
  assert.equal(t.actor, 1);
  assert.equal(options(t).call, 0);
  t = play(t, "call");
  assert.equal(t.actor, 1);
  assert.equal(t.street, "flop");
  t = checkDown(t);
  assert.equal(t.board.length, 5);
  assert.equal(nextHand(t)?.dealer, 1);
});
test("fold win preserves private board and returns unmatched money", () => {
  let t = start(1000, 1000);
  t = play(t, "fold");
  assert.equal(t.board.length, 0);
  assert.deepEqual(
    t.seats.map((p) => p.stack),
    [990, 1010],
  );
  assert.deepEqual(
    t.awards.map((p) => [p.kind, p.amount]),
    [
      ["pot", 20],
      ["refund", 10],
    ],
  );
});
test("nested all-ins give a main pot and side pot", () => {
  let t = start(100, 200, 400);
  t = play(t, "raise", 100);
  t = play(t, "raise", 200);
  t = play(t, "call");
  assert.equal(t.street, "done");
  assert.deepEqual(
    t.awards.map((p) => p.amount),
    [300, 200],
  );
  assert.ok(t.awards[1].shares.every((s) => s.seat !== 0));
  assert.equal(
    t.seats.reduce((sum, p) => sum + p.stack, 0),
    700,
  );
});
test("a single short raise does not reopen betting, cumulative full amount does", () => {
  let t = start(1000, 140, 1000);
  t = play(t, "raise", 100);
  t = play(t, "raise", 140);
  t = play(t, "call");
  assert.equal(options(t).canRaise, false);
  assert.throws(() => play(t, "raise", 300));
  t = start(1000, 140, 180, 1000);
  t = play(t, "call");
  t = play(t, "raise", 100);
  t = play(t, "raise", 140);
  t = play(t, "raise", 180);
  t = play(t, "call");
  assert.equal(t.actor, 0);
  assert.equal(options(t).canRaise, true);
});
test("short blind is matched at actual amount heads-up; no dry side bet", () => {
  let t = start(1000, 15);
  assert.equal(options(t).call, 5);
  assert.equal(options(t).canRaise, false);
  t = play(t, "call");
  assert.deepEqual(
    t.awards.map((x) => x.amount),
    [30],
  );
});
test("short stacks, folds and raises conserve chips throughout 2–9 seat games", () => {
  let seed = 174;
  const random = () =>
    (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  for (let n = 2; n <= 9; n++)
    for (let run = 0; run < 45; run++) {
      const stacks = Array.from(
        { length: n },
        () => 1 + Math.floor(random() * 1000),
      );
      const sum = stacks.reduce((a, b) => a + b, 0);
      let t = start(...stacks);
      let turns = 0;
      while (t.street !== "done") {
        assert.ok(++turns < 240);
        const o = options(t),
          draw = random();
        if (o.canRaise && draw < 0.32)
          t = play(t, "raise", random() < 0.4 ? o.max : Math.min(o.min, o.max));
        else t = play(t, draw > 0.82 ? "fold" : "call");
        assert.equal(
          t.seats.reduce(
            (a, p) => a + p.stack + (t.street === "done" ? 0 : p.total),
            0,
          ),
          sum,
        );
      }
    }
});
