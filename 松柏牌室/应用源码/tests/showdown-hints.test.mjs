import test from "node:test";
import assert from "node:assert/strict";
import { showdownBoardHint } from "../src/online/showdown.ts";

function cards(value) {
  return value.split(" ").map(str => ({ rank: +str.slice(0, -1), suit: str.at(-1) }));
}

function showdown() {
  return {
    street: "done",
    pos: 1,
    board: cards("3S 8H 7D 2C 9S"),
    seats: [
      { folded: false, hole: cards("6C 10H") },
      { folded: false, hole: cards("14H 14D") },
      { folded: true, hole: [] },
    ],
    awards: [{ kind: "pot", shares: [{ seat: 0, amount: 100 }] }],
  };
}

test("only the losing showdown player sees three cards from the winning straight", () => {
  const t = showdown();
  assert.deepEqual(showdownBoardHint(t), new Set([1, 2, 4]));
  for (const pos of [0, 2, -1]) assert.equal(showdownBoardHint({ ...t, pos }).size, 0);
  assert.equal(showdownBoardHint({ ...t, street: "river" }).size, 0);
  assert.equal(showdownBoardHint({ ...t, board: [] }).size, 0);
  t.seats[0].hole = [];
  assert.equal(showdownBoardHint(t).size, 0);
});

test("four or five playing board cards still only outline three, with made groups first", () => {
  const t = showdown();
  t.board = cards("14S 5C 12H 5D 11H");
  t.seats[0].hole = cards("5S 2H");
  t.seats[1].hole = cards("10S 10D");
  assert.deepEqual(showdownBoardHint(t), new Set([0, 1, 3]));
  t.board = cards("14S 5S 4S 3S 2S");
  t.seats[0].hole = cards("7H 8H");
  t.seats[1].hole = cards("6C 7D");
  t.awards[0].shares.push({seat: 1, amount: 100});
  assert.equal(showdownBoardHint(t).size, 0);
});

test("refunds do not count as wins, and side pots never add more outlines", () => {
  const t = showdown();
  t.seats.push({folded: false, hole: cards("9H 9D")});
  t.awards.unshift({kind: "refund", shares: [{seat: 1, amount: 30}]});
  t.awards.push({kind: "pot", shares: [{seat: 3, amount: 50}]});
  assert.deepEqual(showdownBoardHint(t), new Set([1, 2, 4]));
  assert.equal(showdownBoardHint({...t, pos: 3}).size, 0);
});
