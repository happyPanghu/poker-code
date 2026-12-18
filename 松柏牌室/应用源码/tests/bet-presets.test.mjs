import test from "node:test";
import assert from "node:assert/strict";
import {betPresets, sliderTarget} from "../src/poker/betPresets.ts";

test("unopened postflop streets size five bets from the whole pot", () => {
  const seats = [{round:0,total:200},{round:0,total:250},{round:0,total:150}];
  for (const street of ["flop","turn","river"]) {
    assert.deepEqual(betPresets(street,seats), [120,200,300,450,600]);
  }
  assert.deepEqual(betPresets("flop",[{round:0,total:101}]),[20,34,51,76,101]);
  const original = [20,40,60,80,100];
  assert.deepEqual(betPresets("preflop", seats), original);
  // Facing a flop bet of 40 (min raise 80) produces multiple ascending re-raise presets instead of capping at 100
  const flopRaise = betPresets("flop", [...seats, { round: 40, total: 40 }], { min: 80, max: 2000 });
  assert.equal(flopRaise[0], 80);
  assert.ok(flopRaise.length >= 4);
  for (let i = 1; i < flopRaise.length; i++) assert.ok(flopRaise[i] > flopRaise[i - 1]);
});

test("preflop and postflop re-raises generate multiple ascending presets starting from legal min", () => {
  // Preflop: Hero 20, Opponent raises to 60 -> legal min 100
  const facing60 = betPresets(
    "preflop",
    [{ round: 20, total: 20 }, { round: 60, total: 60 }],
    { min: 100, max: 1000 },
  );
  assert.deepEqual(facing60, [100, 140, 180, 240, 300]);

  // Preflop: Hero 20, Opponent raises to 80 -> legal min 140
  const facing80 = betPresets(
    "preflop",
    [{ round: 20, total: 20 }, { round: 80, total: 80 }],
    { min: 140, max: 1000 },
  );
  assert.deepEqual(facing80, [140, 200, 260, 320, 400]);

  // Preflop 4-bet: facing 260 over 80 -> legal min 440
  const facing260 = betPresets(
    "preflop",
    [{ round: 80, total: 80 }, { round: 260, total: 260 }],
    { min: 440, max: 5000 },
  );
  assert.equal(facing260[0], 440);
  assert.equal(facing260.length, 5);
  for (let i = 1; i < facing260.length; i++) assert.ok(facing260[i] > facing260[i - 1]);

  // Shallow stack caps presets strictly below max while still offering multiple options
  const shallow = betPresets(
    "preflop",
    [{ round: 20, total: 20 }, { round: 80, total: 80 }],
    { min: 140, max: 280 },
  );
  assert.ok(shallow.length >= 2);
  assert.equal(shallow[0], 140);
  assert.ok(shallow.every((v) => v >= 140 && v < 280));
});

test("slider steps by ten above this pot, preserving legal minimum and exact all-in",()=>{
  const forRaw = raw => sliderTarget(40, 997, 200, Math.cbrt((raw + 0.25 - 40) / 957));
  assert.deepEqual([199,200,201,209,210,211,219,220].map(forRaw),[199,200,200,200,210,210,210,220]);
  assert.equal(sliderTarget(213,997,200,0),213);
  assert.equal(sliderTarget(40,997,200,1),997);
  assert.equal(sliderTarget(207,207,200,0.6),207);
  assert.deepEqual(betPresets("flop",[{round:0,total:200}]),[40,67,100,150,200]);
});
