import test from "node:test";
import assert from "node:assert/strict";
import { boardTiming, dealDuration, flightMs, holeLaunch, holeFlipMs, holeStaggerMs } from "../src/online/dealTiming.ts";

test("deal two rounds starting after the button and reveal only after the last landing", () => {
  for (let n = 2; n <= 9; n++) {
    for (let dealer = 0; dealer < n; dealer++) {
      const launches = Array.from({length: 2 * n}, (_, index) =>
        holeLaunch(n, dealer, (dealer + index + 1) % n, Math.floor(index / n)));
      assert.equal(launches[0], 0);
      assert(launches.slice(1).every((ms, i) => ms > launches[i]));
      assert(launches.at(-1) + flightMs < dealDuration(n));
      assert(dealDuration(n) + holeFlipMs + holeStaggerMs <= 2050);
    }
  }
});

test("flop arrives face down before the staggered reveal, turn and river each start independently", () => {
  const [left, middle, right, turn, river] = [0, 1, 2, 3, 4].map(boardTiming);
  assert(left.launch < middle.launch && middle.launch < right.launch);
  assert(right.launch + flightMs <= left.flip);
  assert(left.flip < middle.flip && middle.flip < right.flip);
  assert.deepEqual(turn, river);
  assert.equal(turn.launch, left.launch);
  assert(turn.flip >= turn.launch + flightMs);
});
