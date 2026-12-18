import test from "node:test";
import assert from "node:assert/strict";
import {isNextToAct, resolveAdvanceChoice} from "../src/online/advanceChoice.ts";

test("advance controls appear only for the next pending seat on this street", () => {
  const hand = {actor:3, pos:1, seats:[{stack:4},{stack:9},{stack:8},{stack:2}],
    preselect:{faced:null, canCheck:true}};
  assert.equal(isNextToAct(hand), false);
  hand.seats[0].folded = true;
  assert.equal(isNextToAct(hand), true);
  hand.seats[0] = {stack:0};
  assert.equal(isNextToAct(hand), true);
  hand.preselect.faced = 20;
  assert.equal(isNextToAct(hand), false);
  hand.preselect.canCheck = false;
  assert.equal(isNextToAct(hand), true);
  delete hand.preselect;
  assert.equal(isNextToAct(hand), false);
});

test("advance fold always folds while an advance check requires a free action", () => {
  for (const call of [0,10,20]) assert.equal(resolveAdvanceChoice("fold",call),"fold");
  assert.equal(resolveAdvanceChoice("check",20),null);
  assert.equal(resolveAdvanceChoice("check",0),"call");
});
