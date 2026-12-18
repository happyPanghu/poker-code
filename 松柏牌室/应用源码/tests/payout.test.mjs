import test from "node:test";
import assert from "node:assert/strict";
import { shuffledDeck, startHand, act } from "../src/poker/table.ts";

test("a tied board divides an odd pot clockwise from the button, including folded money", () => {
  const draws = [
    "2C",
    "3C",
    "4C",
    "5C",
    "6C",
    "7C",
    "2D",
    "10S",
    "11S",
    "12S",
    "3D",
    "13S",
    "4D",
    "14S",
  ];
  const label = (c) => String(c.rank) + c.suit;
  const cards = shuffledDeck((n) => n - 1);
  const fixed = [
    ...cards.filter((c) => !draws.includes(label(c))),
    ...draws.map((d) => cards.find((c) => label(c) === d)).reverse(),
  ];
  let t = startHand(
    ["A", "B", "C"].map((name) => ({ name, stack: 400 })),
    0,
    fixed,
  );
  t = act(t, t.actor, { kind: "raise", to: 41 });
  for (let i = 0; i < 3; i++) t = act(t, t.actor, { kind: "call" });
  assert.equal(t.actor, 2);
  t = act(t, 2, { kind: "fold" });
  while (t.street !== "done") t = act(t, t.actor, { kind: "call" });
  assert.equal(t.board.map(label).join(" "), "10S 11S 12S 13S 14S");
  assert.deepEqual(t.awards, [
    {
      kind: "pot",
      amount: 123,
      shares: [
        { seat: 1, amount: 62 },
        { seat: 0, amount: 61 },
      ],
    },
  ]);
});
