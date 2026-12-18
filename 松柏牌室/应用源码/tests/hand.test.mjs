import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateHand, compareHands, currentHandLabel } from "../src/poker/hand.ts";
const cards = (input) =>
  input
    .split(" ")
    .map((x) => ({ rank: Number(x.slice(0, -1)), suit: x.slice(-1) }));

test("recognizes all nine categories", () => {
  assert.equal(currentHandLabel(cards("8S 3H"),[],"category"),"高牌");
  assert.equal(currentHandLabel(cards("9S 8S"),cards("9H 8H 3C"),"category"),"两对");
  const cases = [
    "14S 11D 9H 5C 2S",
    "14S 14D 9H 5C 2S",
    "14S 14D 9H 9C 2S",
    "14S 14D 14H 5C 2S",
    "9S 8D 7H 6C 5S",
    "14S 11S 9S 5S 2S",
    "14S 14D 14H 5C 5S",
    "14S 14D 14H 14C 2S",
    "9S 8S 7S 6S 5S",
  ];
  cases.forEach((hand, i) =>
    assert.equal(evaluateHand(cards(hand)).category, i),
  );
});

test("labels the hero's visible hand from preflop through the river", () => {
  const hero = cards("14S 13D");
  const board = cards("14D 12C 11S 10H 2D");
  assert.equal(currentHandLabel(hero, []), "A 高牌");
  assert.equal(currentHandLabel(cards("7S 7H"), []), "一对 7");
  assert.equal(currentHandLabel(hero, board.slice(0, 3)), "一对 A");
  assert.equal(currentHandLabel(hero, board.slice(0, 4)), "顺子（10–A）");
  assert.equal(currentHandLabel(hero, board), "顺子（10–A）");
  assert.equal(currentHandLabel(hero, cards("14H 5D 4S 3C 2D")), "顺子（A–5）");
  assert.equal(currentHandLabel(hero, cards("5D 6S 7C 8H 9D")), "顺子（5–9）");
  assert.equal(currentHandLabel(hero, cards("9H 10H 11H 12H 13H")), "同花顺（9–K）");
  assert.equal(currentHandLabel([], board), "");
});
test("wheel and broadway straights are ordered correctly", () => {
  const wheel = evaluateHand(cards("14S 2D 3H 4C 5S 9D 10H"));
  const broadway = evaluateHand(cards("14H 13S 12D 11C 10S 3H 2C"));
  assert.deepEqual(wheel, { category: 4, tiebreak: [5] });
  assert.deepEqual(broadway, { category: 4, tiebreak: [14] });
  assert.ok(compareHands(broadway, wheel) > 0);
});
test("finds best full house from two triplets", () => {
  assert.deepEqual(evaluateHand(cards("14S 14H 14D 13S 13H 13D 2C")), {
    category: 6,
    tiebreak: [14, 13],
  });
});
test("selects best two pairs and kicker", () => {
  assert.deepEqual(evaluateHand(cards("14S 14H 13D 13S 12D 12C 11S")), {
    category: 2,
    tiebreak: [14, 13, 12],
  });
});
test("compares kickers and exact ties regardless of suit", () => {
  const a = evaluateHand(cards("10S 10H 14D 13C 8S"));
  const b = evaluateHand(cards("10D 10C 14H 12C 8D"));
  const c = evaluateHand(cards("10D 10C 14H 13S 8D"));
  assert.ok(compareHands(a, b) > 0);
  assert.equal(compareHands(a, c), 0);
});
test("rejects invalid, duplicate or wrong count cards", () => {
  assert.throws(() => evaluateHand(cards("14S 14S 3H 4C 5S")), /Duplicate/);
  assert.throws(() => evaluateHand(cards("15S 2D 3H 4C 5S")), /Invalid/);
  assert.throws(() => evaluateHand(cards("14S 2D 3H 4C")), /5 to 7/);
});
