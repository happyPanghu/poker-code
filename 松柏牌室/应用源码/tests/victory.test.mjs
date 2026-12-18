import test from "node:test";
import assert from "node:assert/strict";
import { victoryAwards } from "../src/online/victoryAwards.ts";

test("split winners each get a flight, side pots merge by hand seat", () => {
  const totals = victoryAwards([
    {kind:"pot", amount:601, shares:[{seat:2,amount:301},{seat:0,amount:300}]},
    {kind:"pot", amount:100, shares:[{seat:2,amount:100}]},
    {kind:"refund", amount:20, shares:[{seat:2,amount:20}]},
  ]);
  assert.deepEqual([...totals], [[2,401],[0,300]]);
});

test("unmatched bets and zero shares do not celebrate", () => {
  assert.equal(victoryAwards([
    {kind:"refund", amount:10, shares:[{seat:0,amount:10}]},
    {kind:"pot", amount:0, shares:[{seat:1,amount:0}]},
  ]).size, 0);
});
