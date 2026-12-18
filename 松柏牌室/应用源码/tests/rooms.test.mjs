import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { blank, execute, tick, needsSessionWrite } from "../server/game.mjs";
import { presetStyle } from "../src/poker/adviceStyle.ts";

test("player sessions renew from a valid last-day visit and never revive after expiry", () => {
  const s = blank(), start = 1700000000000, day = 86400000;
  const args = {name:"SessionAlice",password:"FixturePass901"};
  const {token} = execute(s,{id:"1",op:"register",args},start);
  const sync = (t, at) => execute(s,{id:"2",op:"sync",token:t},at);
  assert.equal(needsSessionWrite(s,token,start + 5*day),false);
  assert.ok(sync(token,start + 5*day).me);
  assert.equal(needsSessionWrite(s,token,start + 6*day),true);
  assert.ok(sync(token,start + 6*day).me);
  assert.equal(needsSessionWrite(s,token,start + 7*day),false);
  assert.ok(sync(token,start + 7*day).me);
  assert.throws(() => sync(token,start + 13*day),/LOGIN/);
  const next = execute(s,{id:"3",op:"login",args},start + 14*day);
  execute(s,{op:"logout",id:"4",token:next.token},start + 14*day);
  assert.throws(() => sync(next.token,start + 14*day),/LOGIN/);
});

function setup() {
  let state = blank(),
    now = 1700000000000;
  function call(token, op, args = {}, id = randomBytes(12).toString("hex")) {
    const candidate = structuredClone(state);
    const result = execute(candidate, { id, op, args, token }, now);
    state = candidate;
    return result;
  }
  function player(name) {
    const a = call("", "register", { name, password: "Example901" });
    const q = (op, args, id) => call(a.token, op, args, id);
    return {
      id: a.me.id,
      q,
      activate: () => q("activate"),
      profile: () => q("sync").me,
    };
  }
  function create(p, opts = {}) {
    return p.q("create", {
      title: "Private practice",
      capacity: 6,
      hours: 2,
      seconds: 20,
      buy: 400,
      searchable: false,
      listed: false,
      approval: false,
      ...opts,
    }).me.room;
  }
  function clock(ms) {
    now += ms;
    tick(state, now);
  }
  return { player, create, clock, registry: () => state };
}

test("advice charges one available bean per accepted click, including duplicate delivery and turn changes",()=>{
  const f=setup(), a=f.player("AdviceAlice"), b=f.player("AdviceBoris");
  for(const p of [a,b]) p.activate();
  const room=f.create(a,{seconds:30});
  b.q("join",{code:room.code,buy:400});
  const ref={room:room.id};
  a.q("ready",ref); b.q("ready",ref); a.q("deal",ref);
  const actor=a.profile().room.hand.legal ? a : b, other=actor===a ? b : a;
  const r=actor.profile().room,args={...ref,number:r.number,revision:r.hand.revision};
  assert.equal(actor.q("claimStyleNotice",ref).showStyleNotice,true);
  assert.equal(actor.q("claimStyleNotice",ref).showStyleNotice,false);
  assert.equal(other.q("claimStyleNotice",ref).showStyleNotice,true);
  assert.equal(actor.q("warmAdvice",{room:room.id}).context.turn,args.revision);
  assert.throws(()=>other.q("tableAdvice",args),/STALE/);
  assert.throws(()=>actor.q("tableAdvice",args),/BEANS/);
  actor.q("refillBeans",{amount:2});
  actor.q("tableAdvice",args,"same-click");
  assert(actor.q("tableAdvice",args,"same-click").repeated);
  assert.equal(actor.profile().beans,1);
  actor.q("act",{...ref,version:actor.profile().room.version,action:{kind:"call"}});
  assert.throws(()=>actor.q("tableAdvice",args),/STALE/);
  assert.equal(actor.profile().beans,1);
});

test("AI style is private, free, validated and captured separately for each request",()=>{
  const f=setup(), a=f.player("StyleAlice"), b=f.player("StyleBoris");
  for(const p of [a,b]) p.activate();
  const room=f.create(a); b.q("join",{code:room.code,buy:400});
  const before=a.profile(), style=presetStyle("wangYe");
  const saved=a.q("adviceStyle",{style}).me;
  assert.deepEqual(saved.adviceStyle,style);
  assert.equal(saved.beans,before.beans); assert.equal(saved.room.version,before.room.version);
  assert(!JSON.stringify(b.profile().room).includes("adviceStyle"));
  assert.deepEqual(b.profile().adviceStyle,presetStyle("balanced"));
  const old=a.q("warmAdvice",{room:room.id}).context;
  a.q("adviceStyle",{style:presetStyle("tightPassive")});
  assert.deepEqual(old.strategy,style);
  assert.deepEqual(a.q("warmAdvice",{room:room.id}).context.strategy,presetStyle("tightPassive"));
  assert.throws(()=>a.q("adviceStyle",{style:{...style,sizing:20}}),/INPUT/);
  assert.deepEqual(a.profile().adviceStyle,presetStyle("tightPassive"));
});

test("a waiting seat may add its entire wallet beyond the initial buy-in limit", () => {
  const f = setup(), a = f.player("Alice"), b = f.player("Boris");
  for (const player of [a, b]) {
    player.activate();
    player.q("refill", { amount: 10000 });
  }
  assert.throws(() => f.create(a, { buy: 10001 }), /BUYIN/);
  const room = f.create(a, { buy: 10000 });
  assert.equal(a.profile().balance, 10000);
  assert.throws(() => b.q("join", { code: room.code, buy: 400 }), /BUYIN/);
  b.q("join", { code: room.code, buy: 10000 });
  b.q("topup", { room: room.id, amount: 10000 });
  assert.equal(b.profile().balance, 0);
  assert.equal(b.profile().room.members.find(m=>m.id===b.id).stack, 20000);
  assert.throws(() => b.q("topup", { room: room.id, amount: 1 }), /BALANCE/);
});

test("both seats can extend their own turn with an empty wallet", () => {
  const f = setup(), a = f.player("Alice"), b = f.player("Boris");
  for (const p of [a, b]) p.activate();
  const room = f.create(a, { buy: 10000, seconds: 30 });
  const ref = { room: room.id };
  b.q("join", { code: room.code, buy: 10000 });
  a.q("ready", ref);
  b.q("ready", ref);
  a.q("deal", ref);
  const first = [a, b].find(p => p.profile().room.hand.legal);
  for (const p of [first, first === a ? b : a]) {
    const before = p.profile();
    assert.equal(before.balance, 0);
    assert.throws(()=>p.q("extend",{...ref,version:before.room.version}),/BEANS/);
    p.q("refillBeans",{amount:1});
    const { me } = p.q("extend", { ...ref, version: before.room.version });
    assert.equal(me.beans,0);
    assert.equal(me.room.deadline, before.room.deadline + 30000);
    assert.deepEqual(me.ledger, before.ledger);
    assert.throws(() => p.q("extend", { ...ref, version: me.room.version }), /STALE/);
    p.q("act", { ...ref, version: me.room.version, action: { kind: "call" } });
  }
});

test("multiple in-hand topups reserve the wallet and settle in full even for the winner", () => {
  const f = setup(), a = f.player("Alice"), b = f.player("Boris");
  for (const p of [a, b]) {
    p.activate();
    p.q("refill", { amount: 10000 });
    p.q("refill", { amount: 10000 });
  }
  const room = f.create(a, { buy: 10000 });
  const ref = { room: room.id };
  b.q("join", { code: room.code, buy: 10000 });
  a.q("ready", ref);
  b.q("ready", ref);
  a.q("deal", ref);
  const actor = [a, b].find(p => p.profile().room.hand.legal);
  for (const p of [a, b]) {
    const before = p.profile();
    const hand = before.room.hand;
    const amount = before.balance;
    p.q("topup", { ...ref, amount: 15000, number: before.room.number });
    p.q("topup", { ...ref, amount: amount - 15000, number: before.room.number });
    const after = p.profile();
    assert.deepEqual(after.room.hand, hand);
    assert.equal(after.balance, before.balance - amount);
    assert.equal(after.room.members.find(m => m.id === p.id).pendingTopup, amount);
    assert.throws(() => p.q("topup", { ...ref, amount: 1 }), /BALANCE/);
  }
  actor.q("act", { ...ref, version: actor.profile().room.version, action: { kind: "fold" } });
  for (const p of [a,b]) {
    const {room: current, balance} = p.profile();
    const seat = current.members.find(m => m.id === p.id);
    assert.equal(seat.pendingTopup, undefined);
    assert.equal(seat.stack, 20000 + current.hand.seats[current.hand.pos].stack);
    assert.equal(balance, 0);
  }
});

test("membership, private invitation, approval and admin privileges", () => {
  const f = setup(),
    a = f.player("Alice"),
    b = f.player("Boris"),
    c = f.player("Carla");
  assert.throws(() => f.create(a), /MEMBERSHIP/);
  for (const p of [a, b, c]) p.activate();
  const r = f.create(a, { approval: true });
  const rr = { room: r.id };
  assert.deepEqual(b.q("search", { query: "Private" }).matches, []);
  assert.throws(() => b.q("join", { ...rr, buy: 400 }), /UNAVAILABLE/);
  a.q("invite", { ...rr, to: b.id });
  assert.equal(b.profile().invites.length, 1);
  b.q("join", { ...rr, buy: 400 });
  assert.equal(b.profile().balance, 10000);
  a.q("approve", { ...rr, to: b.id });
  a.q("admin", { ...rr, to: b.id });
  assert.equal(b.profile().balance, 9600);
  c.q("join", { code: r.code, buy: 400 });
  b.q("approve", { ...rr, to: c.id });
  assert.throws(() => b.q("remove", { ...rr, to: c.id }), /ROLE/);
  assert.throws(() => b.q("close", rr), /ROLE/);
  a.q("close", rr);
  for (const p of [a, b, c]) {
    assert.equal(p.profile().balance, 10000);
    assert.equal(p.profile().room, null);
  }
});

test("wallet reservation, acceptance, rejection and duplicate operation", () => {
  const f = setup(),
    a = f.player("Alice"),
    b = f.player("Boris");
  const id = randomBytes(12).toString("hex");
  for (let n = 0; n < 2; n++) a.q("gift", { to: b.id, amount: 200 }, id);
  assert.equal(a.profile().balance, 9800);
  let p = b.profile();
  assert.equal(p.balance, 10000);
  assert.equal(p.gifts.length, 1);
  b.q("acceptGift", { gift: p.gifts[0].id });
  assert.equal(b.profile().balance, 10200);
  b.q("gift", { to: a.id, amount: 100 });
  a.q("declineGift", { gift: a.profile().gifts[0].id });
  assert.equal(b.profile().balance, 10200);
  assert.throws(() => a.q("gift", { to: b.id, amount: 10000 }), /BALANCE/);
  assert.equal(a.profile().balance, 9800);
});

test("encrypted service views, stale moves, pausing, removal after showdown, closing stack conservation", () => {
  const f = setup(),
    a = f.player("Alice"),
    b = f.player("Boris");
  a.activate();
  b.activate();
  const r = f.create(a),
    rr = { room: r.id };
  b.q("join", { code: r.code, buy: 600 });
  a.q("ready", rr);
  b.q("ready", rr);
  a.q("deal", rr);
  for (const p of [a, b]) {
    const t = p.profile().room.hand;
    assert.equal(t.seats[t.pos].hole.length, 2);
    assert.equal(t.seats[1 - t.pos].hole.length, 0);
    assert.equal(t.deck, undefined);
  }
  a.q("pause", rr);
  const pre = a.profile().room;
  f.clock(45000);
  assert.deepEqual(a.profile().room.hand, pre.hand);
  a.q("resume", rr);
  const actor = [a, b].find((p) => p.profile().room.hand.legal);
  let live = actor.profile().room;
  actor.q("refillBeans",{amount:1});
  actor.q("extend", { ...rr, version: live.version });
  assert.equal(actor.profile().room.deadline, live.deadline + live.seconds * 1000);
  assert.throws(
    () =>
      actor.q("act", {
        ...rr,
        version: live.version,
        action: { kind: "fold" },
      }),
    /STALE/,
  );
  a.q("remove", { ...rr, to: b.id });
  assert.equal(
    b.profile().room.members.find((m) => m.id === b.id).leaving,
    true,
  );
  a.q("close", rr);
  assert.equal(a.profile().room.status, "closing");
  for (let i = 0; i < 16 && a.profile().room; i++) {
    const turn = [a, b].find((p) => p.profile().room?.hand.legal);
    const t = turn.profile().room;
    turn.q("act", { ...rr, version: t.version, action: { kind: "call" } });
  }
  assert.equal(a.profile().room, null);
  assert.equal(b.profile().room, null);
  assert.equal(a.profile().balance + b.profile().balance, 20000);
  assert.equal(a.profile().history.length, 1);
  assert.equal(a.profile().history[0].board.length, 5);
});
test("post-hand peek stays private until consent, charges once and clears on next deal", () => {
  const f = setup(),
    a = f.player("Alice"),
    b = f.player("Boris");
  a.activate();
  b.activate();
  const r = f.create(a, { peek: true }),
    rr = { room: r.id, number: 1 };
  assert.throws(() => b.q("join", { code: r.code, buy: 400 }), /CONSENT/);
  b.q("join", { code: r.code, buy: 400, acceptPeek: true });
  for (const p of [a, b]) p.q("ready", rr);
  a.q("deal", rr);
  const fold = [a, b].find((p) => p.profile().room.hand.legal),
    ask = fold === a ? b : a;
  assert.throws(() => ask.q("peekRequest", { ...rr, to: fold.id }), /STATE/);
  fold.q("act", {
    ...rr,
    version: fold.profile().room.version,
    action: { kind: "fold" },
  });
  ask.q("refillBeans",{amount:1});
  ask.q("peekRequest", { ...rr, to: fold.id });
  assert.equal(ask.profile().availableBeans,0);
  assert.throws(()=>ask.q("reviewTable",rr),/BEANS/);
  const before = ask.profile();
  assert.equal(
    before.room.hand.seats.find((p) => p.id === fold.id).hole
      .length,
    0,
  );
  fold.q("peekAllow", { ...rr, to: ask.id });
  const after = ask.profile();
  assert.equal(after.balance, before.balance);
  assert.equal(after.beans, before.beans-1);
  assert.equal(
    after.room.hand.seats.find((p) => p.id === fold.id).hole
      .length,
    2,
  );
  assert.throws(() => fold.q("peekAllow", { ...rr, to: ask.id }), /STATE/);
  f.clock(4000);
  assert.equal(ask.profile().room.number,rr.number+1);
  assert.equal(ask.profile().room.requests.length, 0);
});
for (const resolution of ["deny", "next deal"]) {
  test("a pending peek releases its bean on " + resolution, () => {
    const f = setup(), a = f.player("Alice"), b = f.player("Boris");
    a.activate(); b.activate();
    const room = f.create(a, {peek:true});
    b.q("join", {code:room.code, buy:400, acceptPeek:true});
    f.clock(10000);
    const live = a.profile().room, ref = {room:room.id, number:live.number};
    const fold = live.hand.legal ? a : b, requester = fold === a ? b : a;
    fold.q("act", {...ref, version:live.version, action:{kind:"fold"}});
    requester.q("refillBeans", {amount:1});
    requester.q("peekRequest", {...ref, to:fold.id});
    assert.equal(requester.profile().availableBeans, 0);
    if (resolution === "deny") fold.q("peekDeny", {...ref, to:requester.id});
    else f.clock(4000);
    assert.equal(requester.profile().beans, 1);
    assert.equal(requester.profile().availableBeans, 1);
    assert.throws(()=>fold.q("peekAllow", {...ref, to:requester.id}), /STATE/);
  });
}

test("deadline auto-action, idle host transfer and expiry refund", () => {
  const f = setup(),
    a = f.player("Alice"),
    b = f.player("Boris");
  a.activate();
  b.activate();
  const r = f.create(a, { hours: 1 }),
    rr = { room: r.id };
  b.q("join", { code: r.code, buy: 400 });
  a.q("admin", { ...rr, to: b.id });
  a.q("ready", rr);
  b.q("ready", rr);
  a.q("deal", rr);
  f.clock(20001);
  assert.equal(b.profile().room.hand.street, "done");
  f.clock(275000);
  b.profile();
  f.clock(6000);
  assert.equal(b.profile().room.owner, b.id);
  f.clock(3600000);
  assert.equal(b.profile().room, null);
  assert.equal(a.profile().balance + b.profile().balance, 20000);
});

test("retired club tables stay private and cash out exactly once", () => {
  const f = setup(),
    host = f.player("Juniper"),
    guest = f.player("Cedar");
  for (const p of [host, guest]) p.activate();
  assert.throws(() => f.create(host, { club: "retired" }), /INPUT/);
  assert.throws(() => guest.q("clubCreate", { name: "Forest" }));
  const r = f.create(host, { searchable: true, listed: true });
  f.registry().rooms[r.id].club = "retired";
  assert.equal("clubs" in guest.profile(), false);
  assert.deepEqual(guest.profile().publicTables, []);
  assert.deepEqual(guest.q("search", { query: "Private" }).matches, []);
  assert.throws(() => guest.q("preview", { code: r.code }), /UNAVAILABLE/);
  assert.throws(
    () => guest.q("join", { code: r.code, buy: 400 }),
    /UNAVAILABLE/,
  );
  f.clock(1000);
  f.clock(1000);
  assert.equal(host.profile().room, null);
  assert.equal(host.profile().balance, 10000);
  assert.equal(
    host.profile().ledger.filter((x) => x.kind === "leave").length,
    1,
  );
});

test("retiring a paused club table settles its hand and leaves ordinary rooms open", () => {
  const f = setup(),
    host = f.player("Juniper"),
    guest = f.player("Cedar"),
    friend = f.player("Maple");
  for (const p of [host, guest, friend]) p.activate();
  const r = f.create(host),
    ordinary = f.create(friend),
    key = { room: r.id };
  guest.q("join", { code: r.code, buy: 400 });
  for (const p of [host, guest]) p.q("ready", key);
  host.q("deal", key);
  host.q("pause", key);
  f.registry().rooms[r.id].club = "retired";
  f.clock(1000);
  assert.equal(host.profile().room.status, "closing");
  f.clock(30000);
  assert.equal(host.profile().room, null);
  assert.equal(guest.profile().room, null);
  assert.equal(host.profile().balance + guest.profile().balance, 20000);
  assert.equal(host.profile().history.length, 1);
  assert.equal(friend.profile().room.id, ordinary.id);
});

test("room listing can be disabled independently and tracks closure and edits", () => {
  const f = setup(),
    host = f.player("Oakley"),
    viewer = f.player("Poppy");
  host.activate();
  viewer.activate();
  const r = f.create(host, { searchable: true });
  assert.equal(viewer.profile().publicTables.length, 0);
  host.q("settings", {
    room: r.id,
    title: r.title,
    capacity: r.capacity,
    seconds: r.seconds,
    approval: false,
    searchable: false,
    listed: true,
    version: r.version,
  });
  assert.equal(viewer.profile().publicTables[0].id, r.id);
  assert.equal(viewer.q("preview", { room: r.id }).preview.title, r.title);
  host.q("close", { room: r.id });
  assert.deepEqual(viewer.profile().publicTables, []);
});

test("room scores track deposits, returned chips, left players and unfinished hands", () => {
  const f = setup(),
    a = f.player("Avon"),
    b = f.player("Brook");
  for (const p of [a, b]) p.activate();
  const room = f.create(a),
    k = { room: room.id };
  b.q("join", { code: room.code, buy: 600 });
  b.q("topup", { ...k, amount: 100 });
  const report = () => a.q("roomReport", k).report;
  assert.equal(report().scores.find((x) => x.id === b.id).brought, 700);
  assert.ok(report().scores.every((x) => x.net === 0));
  a.q("ready", k);
  b.q("ready", k);
  a.q("deal", k);
  assert.ok(report().scores.every((x) => x.net === 0));
  const current = a.profile().room;
  const who = current.hand.legal ? a : b;
  who.q("act", { ...k, version: current.version, action: { kind: "fold" } });
  assert.equal(report().hands.length, 1);
  assert.equal(
    report().scores.reduce((n, p) => n + p.net, 0),
    0,
  );
  const before = report().scores.find((x) => x.id === b.id);
  b.q("leave", k);
  const after = report().scores.find((x) => x.id === b.id);
  assert.equal(after.active, false);
  assert.equal(after.stack, 0);
  assert.equal(after.net, before.net);
  assert.equal(after.returned, before.returned + before.stack);
  assert.throws(() => b.q("roomReport", k), /ROOM/);
  delete f.registry().rooms[k.room].book;
  assert.equal(report().scores.find((x) => x.id === b.id).net, after.net);
  b.q("join", { code: room.code, buy: before.stack });
  assert.equal(report().scores.find((x) => x.id === b.id).brought, 700 + before.stack);
  assert.equal(report().scores.find(x=>x.id===b.id).stack, before.stack);
});
test("room replay keeps mucked cards private for late joiners and restores legacy history", () => {
  const f = setup(),
    a = f.player("Sable"),
    b = f.player("Finch"),
    c = f.player("Lynx");
  for (const p of [a, b, c]) p.activate();
  const room = f.create(a),
    k = { room: room.id };
  b.q("join", { code: room.code, buy: 400 });
  for (const p of [a, b]) p.q("ready", k);
  a.q("deal", k);
  let r = a.profile().room;
  const actor = r.hand.legal ? a : b;
  actor.q("act", { ...k, version: r.version, action: { kind: "fold" } });
  c.q("join", { code: room.code, buy: 400 });
  const own = a.q("roomReport", k).report.hands[0];
  assert.equal(own.holes[own.seats.findIndex((x) => x.uid === a.id)].length, 2);
  for (const legacy of [false, true]) {
    if (legacy) delete f.registry().rooms[k.room].archive;
    const h = c.q("roomReport", k).report.hands[0];
    assert.deepEqual(h.holes, [[], []]);
    assert.equal(h.actions.at(-1).street, "preflop");
  }
});
test("seat selection preserves distinct positions and players select their own portraits", () => {
  const f = setup(),
    a = f.player("Moss"),
    b = f.player("Fern");
  for (const p of [a, b]) p.activate();
  const room = f.create(a),
    k = { room: room.id };
  b.q("join", { code: room.code, buy: 400 });
  assert.deepEqual(
    a.profile().room.members.map((m) => m.seatNo),
    [0, 3],
  );
  b.q("avatar", { avatar: 7 });
  assert.equal(a.profile().room.members[1].avatar, 7);
  b.q("avatar", { avatar: 9 });
  assert.equal(a.profile().room.members[1].avatar, 9);
  b.q("avatar", { avatar: 112 });
  assert.equal(a.profile().room.members[1].avatar, 112);
  assert.throws(() => a.q("avatar", { avatar: 113 }), /INPUT/);
  assert.throws(() => a.q("avatar", { avatar: -1 }), /INPUT/);
  assert.throws(() => b.q("seat", { ...k, seat: 0 }), /FULL/);
  b.q("ready", k);
  b.q("seat", { ...k, seat: 5 });
  assert.equal(b.profile().room.members[1].ready, false);
  a.q("settings", {
    ...k,
    version: a.profile().room.version,
    title: "Small room",
    capacity: 2,
    seconds: 20,
  });
  assert.deepEqual(
    a.profile().room.members.map((m) => m.seatNo),
    [0, 1],
  );
});

test("spectators reserve real seats, bots play, closed scores remain private", () => {
  const f = setup(),
    host = f.player("Observer"),
    friend = f.player("Visitor"),
    stranger = f.player("Outside");
  for (const p of [host, friend, stranger]) p.activate();
  const room = f.create(host, {
    capacity: 3,
    watch: true,
    bots: 2,
    approval: true,
  });
  const ref = { room: room.id };
  assert.equal(host.profile().balance, 10000);
  assert.equal(room.seated, 2);
  assert.equal(room.members.find((m) => m.id === host.id).seatNo, undefined);
  friend.q("join", { code: room.code, watch: true });
  host.q("approve", { ...ref, to: friend.id });
  f.clock(11500);
  const hand = host.profile().room.hand;
  assert.equal(hand.pos, -1);
  assert.equal(hand.legal, null);
  assert(hand.seats.every((m) => !m.hole.length));
  host.q("sit", { ...ref, buy: 400 });
  assert.equal(host.profile().balance, 9600);
  assert.equal(host.profile().room.hand.pos, -1);
  assert.throws(() => friend.q("sit", { ...ref, buy: 400 }), /FULL/);
  for (let i = 0; i < 60 && host.profile().room.number < 2; i++) f.clock(6500);
  assert.equal(host.profile().room.number, 2);
  assert(host.profile().room.hand.pos >= 0);
  host.q("stand", ref);
  host.q("autoDeal", { ...ref, enabled: false });
  for (let i = 0; i < 65 && host.profile().room.status !== "waiting"; i++)
    f.clock(21000);
  assert.equal(
    host.profile().room.members.find((m) => m.id === host.id).watching,
    true,
  );
  host.q("close", ref);
  assert.equal(host.profile().room, null);
  assert.equal(host.profile().closedTables[0].id, room.id);
  const scores = host.q("finalScores", ref).scores;
  assert.equal(
    scores.reduce((sum, p) => sum + p.net, 0),
    0,
  );
  assert(scores.every((p) => p.name !== "—"));
  assert.throws(() => stranger.q("finalScores", ref), /ROOM/);
  assert.deepEqual(friend.q("finalScores", ref).scores,scores);
});

test("full tables admit approved spectators without debiting or disclosing hands", () => {
  const f = setup(),
    a = f.player("Host full"),
    b = f.player("Guest full");
  a.activate();
  b.activate();
  const r = f.create(a, { capacity: 2, bots: 1 });
  b.q("join", { code: r.code, watch: true });
  assert.equal(b.profile().room.seated, 2);
  assert.equal(b.profile().balance, 10000);
  b.q("leave", { room: r.id });
  assert.equal(b.profile().balance, 10000);
  a.q("close", { room: r.id });
  assert.equal(a.profile().balance, 10000);
});

test("recovery is single use and support replies are scoped", () => {
  const f = setup(),
    a = f.player("Recoverable"),
    b = f.player("Supporter");
  const code = a.q("recoveryCode", { password: "Example901" }).recoveryCode;
  const c = {
    id: "reset",
    op: "recover",
    args: { name: "Recoverable", password: "NewExample900", code },
  };
  const state = f.registry(),
    now = 1700000000100;
  const result = execute(state, c, now);
  assert(result.token);
  assert.throws(() => execute(state, c, now), /RECOVERY/);
  assert.throws(() => a.q("sync"), /LOGIN/);
  execute(
    state,
    {
      id: "send",
      op: "report",
      token: result.token,
      args: { reason: "牌局待复核" },
    },
    now,
  );
  assert.throws(() => b.q("reportQueue"), /ROLE/);
  const previous = process.env.POKER_SUPPORT_IDS;
  try {
    process.env.POKER_SUPPORT_IDS = b.id;
    const ticket = b.q("reportQueue").tickets[0];
    b.q("resolveReport", { ticket: ticket.id, reply: "已复核本手结算" });
    assert.equal(
      execute(f.registry(), { op: "sync", token: result.token }, now).me
        .myReports[0].reply,
      "已复核本手结算",
    );
  } finally {
    if (previous === undefined) delete process.env.POKER_SUPPORT_IDS;
    else process.env.POKER_SUPPORT_IDS = previous;
  }
});


test("new rooms appear in name search and the room list by default", () => {
  const f = setup(), host = f.player("Rowan"), viewer = f.player("Wren");
  host.activate();
  viewer.activate();
  const room = host.q("create", {title:"2342",capacity:9,hours:2,seconds:20,buy:400}).me.room;
  assert.equal(viewer.q("search", {query:"2342"}).matches[0].id, room.id);
  assert.equal(viewer.profile().publicTables[0].id, room.id);
});

for (const rebuy of [true, false]) {
  test(rebuy ? "a busted player can rebuy during the 60s countdown" : "a busted player is kicked from the room after 60 seconds", () => {
    const f = setup(), a = f.player("Aster"), b = f.player("Linden"), c = f.player("Clover");
    for (const p of [a,b,c]) p.activate();
    const r = f.create(a), ref = {room:r.id};
    b.q("join",{code:r.code,buy:400});
    a.q("ready",ref); b.q("ready",ref); a.q("deal",ref);
    const game = f.registry().rooms[r.id];
    const card = (rank,suit) => ({rank,suit});
    game.hand.seats[0].hole = [card(14,"D"),card(14,"C")];
    game.hand.seats[1].hole = [card(13,"C"),card(13,"D")];
    game.hand.deck = [card(9,"S"),card(2,"C"),card(4,"D"),card(6,"H"),card(10,"S"),card(8,"C"),card(11,"D"),card(12,"H")].reverse();
    const players = [a,b], actor = players.find(p => p.id === game.order[game.hand.actor]);
    const other = players.find(p => p !== actor);
    const live = actor.profile().room;
    actor.q("act",{...ref,version:live.version,action:{kind:"raise",to:live.hand.legal.max}});
    assert.ok(actor.profile().room.members.every(m => !m.rebuyUntil));
    other.q("act",{...ref,version:other.profile().room.version,action:{kind:"call"}});
    const loser = players.find(p => p.profile().room.members.find(m=>m.id===p.id).stack === 0);
    const own = () => loser.profile().room?.members.find(m=>m.id===loser.id);
    assert.ok(own().rebuyUntil);
    c.q("join",{code:r.code,buy:400}); c.q("ready",ref);
    // Preflop all-in runout: 3×(1s gap + 1s flip) + 2×(2s gap + 2s flip) + 4s showdown = 18s
    f.clock(18000);
    assert.equal(a.profile().room.number,live.number+1);
    f.clock(41999);
    assert.ok(!own().watching);
    if (rebuy) loser.q("topup",{...ref,amount:200});
    f.clock(1);
    if (rebuy) {
      assert.equal(own().watching, false);
      assert.equal(own().rebuyUntil, undefined);
      assert.equal(own().stack, 200);
      assert.equal(loser.profile().balance, 9400);
    } else {
      assert.equal(loser.profile().room, null);
      assert.equal(loser.profile().balance, 9600);
    }
  });
}

test("automatic dealing counts occupied funded seats and excludes spectators", () => {
  const f = setup();
  const [host, friend, observer] = ["Host", "Guest", "Observer"].map(f.player);
  for (const player of [host, friend, observer]) player.activate();
  const room = f.create(host, {capacity: 4, startCount: 3});
  const ref = {room: room.id};
  friend.q("join", {code: room.code, buy: 400});
  observer.q("join", {code: room.code, watch: true});
  f.clock(2000);
  assert.equal(host.profile().room.status, "waiting");
  observer.q("sit", {...ref, buy: 400});
  f.clock(10000);
  assert.equal(host.profile().room.hand.seats.length, 3);
  assert.throws(() => friend.q("startCount", {...ref, startCount: 4}), /ROLE/);
  assert.throws(() => host.q("startCount", {...ref, startCount: 5}), /INPUT/);
  host.q("startCount", {...ref, startCount: 4});
  assert.equal(host.profile().room.number, 1);
  assert.equal(host.profile().room.startCount, 4);
});

test("only the host can seat a practice bot and late bots wait for the next deal", () => {
  const f = setup(), host = f.player("Host bot"), guest = f.player("Guest bot");
  host.activate(); guest.activate();
  const room = f.create(host, {capacity: 3});
  const ref = {room: room.id};
  guest.q("join", {code: room.code, watch: true});
  assert.throws(() => guest.q("addBot", {...ref, expectedCount: 0}), /ROLE/);
  const add = count => host.q("addBot", {...ref, expectedCount: count}).me.room;
  assert.equal(add(0).seated, 2);
  assert.throws(() => add(0), /STALE/);
  f.clock(10000);
  const live = add(1);
  assert.equal(live.hand.seats.length, 2);
  assert.equal(live.seated, 3);
  assert.equal(live.members.filter(m => m.bot).length, 2);
  assert.throws(() => add(2), /FULL/);
});

test("player cards scope notes, deduplicate likes, charge beans for props and mute only the viewer", () => {
  const f=setup(), a=f.player("Alice"), b=f.player("Ben"), outsider=f.player("Outside");
  for(const p of [a,b,outsider]) p.activate();
  const room=f.create(a);
  b.q("join",{code:room.code,buy:400});
  const args={room:room.id,to:b.id};
  const interact=(action,extra={})=>a.q("playerInteract",{...args,action,...extra}).playerCard;
  assert.throws(()=>outsider.q("playerCard",args),/ROOM/);
  assert.equal(interact("note",{note:"紧手"}).note,"紧手");
  assert.equal(b.q("playerCard",args).playerCard.note,"");
  assert.equal(interact("like").likes,1);assert.equal(interact("like").likes,1);
  const version=a.profile().room.version;
  assert.throws(()=>interact("prop",{emoji:"👏"}),/BEANS/);
  a.q("refillBeans",{amount:3});
  for(let i=2;i>=0;i--) assert.equal(interact("prop",{emoji:"👏"}).remaining,i);
  assert.throws(()=>interact("prop",{emoji:"👏"}),/LIMIT/);
  assert.equal(b.profile().room.reaction.emoji,"👏");
  b.q("playerInteract",{room:room.id,to:a.id,action:"mute",muted:true});
  assert.equal(b.profile().room.reaction,undefined);
  assert.equal(a.profile().room.version,version);
});

test("voluntary reveal stays private until settlement, selects exact cards, and resets between hands", () => {
  const f=setup(), a=f.player("Alice"), b=f.player("Ben"), obs=f.player("Viewer");
  for(const p of [a,b,obs]) p.activate();
  const r=f.create(a); b.q("join",{code:r.code,buy:400}); obs.q("join",{code:r.code,watch:true});
  f.clock(10000);
  const h=a.profile().room, actor=h.hand.actor===h.hand.pos?a:b;
  const own=actor.profile().room, i=own.hand.pos, ref={room:r.id,number:own.number};
  const cards=own.hand.seats[i].hole;
  assert.throws(()=>obs.q("showCard",{...ref,index:0,enabled:true}),/STATE/);
  actor.q("showCard",{...ref,index:0,enabled:true});
  actor.q("showCard",{...ref,index:0,enabled:false});
  actor.q("showCard",{...ref,index:1,enabled:true});
  assert.equal(actor.profile().room.showMask,2);
  assert.equal(obs.profile().room.showMask,0);
  assert.deepEqual(obs.profile().room.hand.seats[i].hole,[]);
  actor.q("act",{...ref,version:own.version,action:{kind:"fold"}});
  assert.deepEqual(obs.profile().room.hand.seats[i].hole,[cards[1]]);
  assert.deepEqual(obs.q("roomReport",ref).report.hands[0].holes[i],[cards[1]]);
  f.clock(6100);
  assert.equal(actor.profile().room.showMask,0);
  assert.throws(()=>actor.q("showCard",{...ref,index:1,enabled:true}),/STATE/);
});

for(const returns of [true,false]) test("three fully timed-out hands reserve seat then "+(returns?"resume":"refund once"),()=>{
  const f=setup(), a=f.player("Active"), b=f.player("Absent");
  a.activate();b.activate();
  const r=f.create(a,{buy:1000});b.q("join",{code:r.code,buy:1000});
  const ref={room:r.id}, own=()=>b.profile().room.members.find(m=>m.id===b.id);
  function hand(manual) {
    f.clock(10100);
    for(let i=0;i<30;i++){
      const room=b.profile().room;
      if(room.status==="waiting")return;
      if(room.hand.pos===room.hand.actor && !manual) f.clock(21000);
      else {
        const player=room.hand.pos===room.hand.actor?b:a;
        player.q("act",{...ref,version:room.version,action:{kind:"call"}});
      }
    }
    assert.fail("hand did not settle");
  }
  hand(false);hand(false);assert(!own().offlineUntil);
  hand(true);assert.equal(own().idleHands,0);
  hand(false);hand(false);assert(!own().offlineUntil);
  hand(false);assert(own().offlineUntil);
  const n=b.profile().room.number,stack=own().stack,balance=b.profile().balance;
  f.clock(119999);
  assert.equal(own().watching,false);assert.equal(b.profile().room.number,n);
  if(returns){
    b.q("backAtTable",ref);assert(!own().offlineUntil);f.clock(1);
    assert.equal(b.profile().room.hand.seats.length,2);assert.equal(b.profile().room.number,n+1);
  }else{
    f.clock(1);assert.equal(b.profile().room,null);assert.equal(b.profile().balance,balance+stack);
    f.clock(5000);assert.equal(b.profile().balance,balance+stack);
    assert.equal(b.q("preview",{code:r.code}).preview.refundedStack,stack);
    if (stack !== 400) assert.throws(()=>b.q("join",{code:r.code,buy:400}),/STALE/);
    b.q("join",{code:r.code,buy:stack});
    assert.equal(own().stack,stack);
    assert.equal(b.profile().balance,balance);

  }
});

test("settlement review charges each buyer once, stays private and delays one deal three seconds", () => {
  const f = setup(), a = f.player("Alice"), b = f.player("Ben"), c = f.player("Viewer");
  for (const p of [a,b,c]) p.activate();
  const room = f.create(a);
  b.q("join",{code:room.code,buy:400});
  c.q("join",{code:room.code,watch:true});
  f.clock(10000);
  const live = a.profile().room, ref = {room:room.id,number:live.number};
  assert.throws(()=>a.q("reviewTable",ref), /STATE/);
  const historical = {room:room.id, hand:room.id+"-"+live.number};
  assert.throws(()=>c.q("historyRanks",historical), /UNAVAILABLE/);
  assert.throws(()=>c.q("historyRunout",historical), /UNAVAILABLE/);
  const actor = live.hand.pos === live.hand.actor ? a : b;
  actor.q("act",{...ref,version:live.version,action:{kind:"fold"}});
  const before = a.profile().balance;
  const otherView=()=>b.q("roomReport",{room:room.id}).report.hands.find(h=>h.id===historical.hand);
  const ended=f.registry().rooms[room.id].hand;
  const deck=[...ended.deck].reverse();
  const expected=[deck[1],deck[2],deck[3],deck[5],deck[7]];
  assert.deepEqual(otherView().board,[]);
  assert.doesNotMatch(JSON.stringify(otherView()),/"(?:runout|dealtHoles|runoutCards)"/);
  assert.throws(()=>c.q("historyRanks",historical),/BEANS/);
  c.q("refillBeans",{amount:2});
  const {ranks,holes} = c.q("historyRanks",historical);
  assert.deepEqual(holes,ended.seats.map(s=>s.hole));
  assert.deepEqual(c.q("roomReport",{room:room.id}).report.hands[0].holes,holes);
  assert.deepEqual(otherView().holes.map(x=>x.length).sort(),[0,2]);
  assert.deepEqual(c.q("historyRunout",historical).runoutCards,expected);
  assert.deepEqual(c.q("roomReport",{room:room.id}).report.hands[0].board,[]);
  assert.equal(otherView().runoutCards,undefined);
  assert.equal(ranks.length, 2);
  assert.ok(ranks.every(value => /高牌|一对/.test(value)));
  assert.equal(c.profile().balance, 10000);
  assert.equal(c.profile().room.reviewed, true);
  assert.throws(()=>a.q("reviewTable",ref),/BEANS/);
  a.q("refillBeans",{amount:1});
  a.q("reviewTable",ref);
  a.q("reviewTable",ref);
  assert.equal(a.profile().beans,0);
  assert.equal(a.profile().balance,before);
  assert.ok(a.profile().room.hand.seats.every(s=>s.hole.length===2));
  assert.ok(c.profile().room.hand.seats.every(s=>s.hole.length===2));
  c.q("reviewTable",ref);
  assert.equal(c.profile().balance,10000);
  assert.equal(c.profile().beans,0);
  f.clock(4999);
  assert.equal(a.profile().room.number,ref.number);
  assert.throws(()=>a.q("deal",{room:room.id}),/STATE/);
  f.clock(1);
  assert.equal(a.profile().room.number,ref.number+1);
  assert.equal(a.profile().room.reviewed,false);
  assert.deepEqual(a.profile().history[0].holes,holes);
  assert.deepEqual(c.q("roomReport",{room:room.id}).report.hands[0].runoutCards,expected);
  assert.deepEqual(c.q("roomReport",{room:room.id}).report.hands[0].viewedRanks,ranks);
  assert.deepEqual(c.q("historyRanks",historical).ranks, ranks);
  delete f.registry().rooms[room.id].archive[0].ranks;
  assert.deepEqual(c.q("historyRanks",historical).ranks, ranks);
  assert.throws(()=>a.q("reviewTable",ref),/STATE/);
});

for (const first of [null, "reviewTable", "historyRunout"]) {
  test(`settlement keeps the final second open and delays once on ${first ?? "no click"}`, () => {
    const f = setup(), a = f.player("Alice"), b = f.player("Ben");
    a.activate(); b.activate();
    const room = f.create(a);
    b.q("join",{code:room.code,buy:400});
    f.clock(10000);
    const live = a.profile().room, ref = {room:room.id,number:live.number,hand:room.id+"-"+live.number};
    const actor = live.hand.pos === live.hand.actor ? a : b;
    actor.q("act",{...ref,version:live.version,action:{kind:"fold"}});
    const original = a.profile().room.reviewUntil;
    f.clock(1999);
    assert.equal(a.profile().room.reviewAvailable,true);
    assert.throws(()=>a.q("deal",ref),/STATE/);
    if (first) {
      for(const player of [a,b]) player.q("refillBeans",{amount:1});
      a.q(first,ref);
      a.q(first,ref);
      b.q(first === "reviewTable" ? "historyRunout" : "reviewTable",ref);
      assert.equal(b.profile().room.reviewUntil,original+3000);
      f.clock(3000);
      assert.equal(a.profile().room.number,ref.number);
    }
    f.clock(1);
    assert.equal(a.profile().room.number,ref.number+1);
    assert.throws(()=>a.q("reviewTable",ref),/STATE/);
  });
}

test("full robot test table deals eight independently funded 10000 stacks", () => {
  const f = setup(), host = f.player("Test host");
  host.activate();
  const options = {capacity:8, startCount:8, bots:8, watch:true, botBuyIn:10000};
  assert.throws(() => f.create(host,{...options,botBuyIn:10001}),/INPUT/);
  const room = f.create(host,options);
  const bots = room.members.filter(m=>m.bot && !m.watching);
  assert.equal(new Set(bots.map(m=>m.id)).size,8);
  assert.ok(bots.every(m=>m.stack===10000));
  assert.equal(host.profile().balance,10000);
  f.clock(10000);
  assert.equal(host.profile().room.hand.seats.reduce((n,s)=>n+s.stack+s.total,0),80000);
});

function preselectTable(count = 4) {
  const fixture = setup();
  const players = Array.from({ length: count }, (_, i) => fixture.player("预选" + i));
  for (const player of players) player.activate();
  const owner = players[0];
  const room = fixture.create(owner, { capacity: count });
  for (const player of players.slice(1)) player.q("join", { code: room.code, buy: 400 });
  owner.q("deal", { room: room.id });
  const current = () => owner.profile().room;
  const at = offset => {
    const hand = current().hand;
    const uid = hand.seats[(hand.actor + offset) % count].id;
    return players.find(p => p.id === uid);
  };
  const actNow = (kind, to) => at(0).q("act", {
    room: room.id, version: current().version, action: { kind, to },
  });
  function selection(player, choice) {
    const { number, hand } = player.profile().room;
    return { room: room.id, number, street: hand.street, faced: hand.preselect.faced,
      previous: hand.preselect.selected, choice };
  }
  function flop() {
    while (current().hand.street === "preflop") actNow("call");
    assert.equal(current().hand.street, "flop");
  }
  return { fixture, owner, room, current, at, actNow, selection, flop };
}

test("preselected actions are private, execute in seat order and never carry into the next street", () => {
  const { current, at, actNow, selection, flop } = preselectTable();
  flop();
  const [actor, next, third, fourth] = [0, 1, 2, 3].map(at);
  const oldVersion = current().version;
  const oldHand = actor.profile().room.hand;
  next.q("preselect", selection(next, "check"));
  third.q("preselect", selection(third, "fold"));
  fourth.q("preselect", selection(fourth, "check"));
  assert.equal(current().version, oldVersion);
  assert.deepEqual(actor.profile().room.hand, oldHand);
  assert.equal(next.profile().room.hand.preselect.selected, "check");
  const oldRequest = selection(next, null);
  actNow("call");
  assert.equal(current().hand.street, "turn");
  assert.deepEqual(current().recentActions.slice(-4).map(a => a.kind), ["check", "check", "fold", "check"]);
  assert.equal(third.profile().room.hand.seats[third.profile().room.hand.pos].folded, true);
  assert.throws(() => next.q("preselect", oldRequest), /STALE/);
  assert.equal(next.profile().room.hand.preselect.selected, null);
});

test("queued and on-turn locked folds work against a blind and a free check", () => {
  const {room,current,at,actNow,selection} = preselectTable(3);
  const next = at(1);
  next.q("preselect",selection(next,"fold"));
  actNow("call");
  assert.ok(next.profile().room.hand.seats[next.profile().room.hand.pos].folded);
  assert.equal(current().hand.seats[current().hand.actor].round,20);
  at(0).q("act",{room:room.id,version:current().version,locked:"fold",action:{kind:"fold"}});
  assert.equal(current().recentActions.at(-1).kind,"fold");
});

test("preselect can switch and cancel without charging chips or committing an action", () => {
  const { room, current, at, actNow, selection } = preselectTable(2);
  const next = at(1);
  const id = "abcd1234abcd1234abcd1234";
  const check = selection(next, "check");
  next.q("preselect", check, id);
  next.q("preselect", selection(next, "fold"));
  assert.equal(next.profile().room.hand.preselect.selected, "fold");
  assert.equal(next.q("preselect", check, id).repeated, true);
  assert.equal(next.profile().room.hand.preselect.selected, "fold");
  const cancel = selection(next, null);
  assert.throws(() => next.q("preselect", { ...cancel, room: room.id + "x" }), /ROOM/);
  assert.throws(() => next.q("preselect", { ...cancel, choice: "raise" }), /ACTION/);
  assert.throws(() => next.q("preselect", { ...cancel, previous: "check" }), /STALE/);
  next.q("preselect", cancel);
  actNow("call");
  assert.equal(current().hand.street, "preflop");
  assert.equal(next.profile().room.hand.legal.call, 0);
  assert.equal(current().recentActions.length, 1);
});

test("a bet cancels pending checks immediately, keeps folds, and cannot turn a late check into a call", () => {
  const { current, at, actNow, selection, flop } = preselectTable();
  flop();
  const second = at(1), third = at(2), fourth = at(3);
  const lateCheck = selection(third, "check");
  second.q("preselect", selection(second, "fold"));
  fourth.q("preselect", selection(fourth, "check"));
  const seatBefore = fourth.profile().room.hand;
  actNow("raise", 20);
  assert.deepEqual(current().recentActions.slice(-2).map(a => a.kind), ["raise", "fold"]);
  assert.equal(third.profile().room.hand.legal.call, 20);
  const turn = third.profile().room;
  assert.throws(() => third.q("act", {room:turn.id, version:turn.version, locked:"check",
    action:{kind:"call"}}), /STALE/);
  assert.equal(third.profile().room.hand.legal.call, 20);
  assert.equal(fourth.profile().room.hand.preselect.selected, null);
  assert.equal(fourth.profile().room.hand.preselect.canCheck, false);
  assert.throws(() => third.q("preselect", lateCheck), /STALE/);
  assert.throws(() => fourth.q("preselect", selection(fourth, "check")), /STALE/);
  const seatAfter = fourth.profile().room.hand;
  assert.equal(seatAfter.seats[seatAfter.pos].stack, seatBefore.seats[seatBefore.pos].stack);
});

test("late valid preselection acts once, and delayed commands cannot cross a player's action or hand", () => {
  const { fixture, owner, current, at, actNow, selection, flop } = preselectTable();
  flop();
  const second = at(1);
  const lateCheck = selection(second, "check");
  const lateFold = selection(second, "fold");
  actNow("call");
  second.q("preselect", lateCheck);
  actNow("raise", 20);
  assert.throws(() => second.q("preselect", lateFold), /STALE/);
  const actor = at(0), other = at(1);
  const oldHand = selection(other, "fold");
  owner.q("pause", {room: current().id});
  assert.throws(() => other.q("preselect", oldHand), /STALE/);
  owner.q("resume", {room: current().id});
  // After the bet the current player folds, then all remaining opponents fold.
  actor.q("act", { room:current().id, version:current().version, action:{kind:"fold"} });
  while (current().hand.street !== "done") actNow("fold");
  fixture.clock(6500);
  assert.equal(current().number, oldHand.number + 1);
  assert.throws(() => other.q("preselect", oldHand), /STALE/);
});

test("a player who checked can preselect for reopened action; pause and standing clear it", () => {
  const { room, owner, at, actNow, selection, flop } = preselectTable();
  flop();
  const checked = at(0);
  actNow("call");
  checked.q("preselect", selection(checked, "fold"));
  owner.q("pause", {room:room.id});
  owner.q("resume", {room:room.id});
  assert.equal(checked.profile().room.hand.preselect.selected, null);
  checked.q("preselect", selection(checked, "fold"));
  actNow("raise", 20);
  assert.equal(checked.profile().room.hand.preselect.selected, "fold");
  checked.q("stand", {room:room.id});
  assert.equal(checked.profile().room.hand.preselect, undefined);
  actNow("call");
  actNow("call");
  assert.equal(checked.profile().room.hand.legal.call, 20);
});

test("physical chairs govern blinds, every betting street, and rotation after the dealer leaves", () => {
  const f=setup(), players=["ChairA","ChairB","ChairC","ChairD"].map(f.player);
  for (const player of players) player.activate();
  const owner=players[0], room=f.create(owner,{capacity:6,startCount:3}), ref={room:room.id};
  for (const p of players.slice(1)) p.q("join",{code:room.code,buy:400});
  owner.q("deal",ref);
  const current=()=>players[0].profile().room;
  let r=current();
  const chairs=r.hand.seats.map(s=>r.members.find(m=>m.name===s.name).seatNo);
  assert.deepEqual(chairs,[0,1,2,3]);
  const dealer=chairs[r.hand.dealer];
  assert.equal(r.hand.small,(r.hand.dealer+1)%4);
  assert.equal(r.hand.big,(r.hand.dealer+2)%4);
  const ids=players.map(p=>p.id);
  for (const street of ["preflop","flop","turn","river"]) {
    const first=(r.hand[street==="preflop"?"big":"dealer"]+1)%4;
    for(let i=0;i<4;i++){
      assert.equal(r.hand.street,street);
      assert.equal(r.hand.actor,(first+i)%4);
      players[ids.indexOf(r.hand.seats[r.hand.actor].id)].q("act",{...ref,version:r.version,action:{kind:"call"}});
      r=current();
    }
  }
  const previous=players[ids.indexOf(r.hand.seats[r.hand.dealer].id)];
  previous.q("leave",ref);
  f.clock(7500);
  r=players.find(p=>p!==previous).profile().room;
  assert.equal(r.members.find(m=>m.id===r.hand.seats[r.hand.dealer].id).seatNo,chairs[(dealer+1)%4]);
});

test("a player with an empty wallet keeps the exact stack when standing and refunds on leave", () => {
  const f=setup(), a=f.player("ReturnSeat");
  a.activate();
  const room=f.create(a,{buy:10000,approval:true}), ref={room:room.id};
  a.q("stand",ref);
  assert.equal(a.profile().room.heldStack,10000);
  assert.equal(a.profile().balance,0);
  a.q("sit",{...ref,buy:400});
  assert.equal(a.profile().room.members[0].stack,10000);
  a.q("leave",ref);
  assert.equal(a.profile().balance,10000);
  assert.equal(a.profile().room,null);
  assert.equal(a.profile().ledger.filter(e=>e.kind==="buyin").length,1);
  assert.equal(a.profile().ledger.filter(e=>e.kind==="leave").length,1);
});

test("settlement review places a departing opponent's cards at the original physical chair", () => {
  const {room,current,at,actNow}=preselectTable(3);
  const departing = at(0);
  const buyer = at(1);
  const chair = current().members.find(m=>m.id===departing.id).seatNo;
  const before=departing.profile().room.hand;
  const cards=before.seats[before.pos].hole;
  departing.q("leave",{room:room.id});
  actNow("fold");
  actNow("fold");
  assert.equal(departing.profile().room,null);
  buyer.q("refillBeans",{amount:1});
  const paid=buyer.q("reviewTable",{room:room.id,number:1}).me.room;
  const seat=paid.hand.seats.find(s=>s.reviewSeat?.id===departing.id);
  assert.equal(seat.reviewSeat.seatNo,chair);
  assert.deepEqual(seat.hole,cards);
});

test("a wallet-refunded stack outside the first-buy limits returns by sit or approved join", () => {
  for (const [amount,rejoin] of [[10002,false],[157,true]]) {
    const f=setup(), host=f.player("RestoreHost"), guest=f.player("RestoreGuest");
    host.activate();guest.activate();
    const room=f.create(host,{approval:rejoin}),ref={room:room.id};
    guest.q("refill",{amount:500});
    guest.q("join",{code:room.code,buy:500});
    if(rejoin)host.q("approve",{...ref,to:guest.id});
    const record=f.registry().rooms[room.id], member=record.members.find(m=>m.id===guest.id);
    member.stack=amount;
    member.offlineUntil=1;
    f.clock(1);
    assert.equal(guest.profile().room,null);
    const returned=guest.profile().balance;
    if(rejoin){
      assert.equal(guest.q("preview",{code:room.code}).preview.refundedStack,amount);
      assert.throws(()=>guest.q("join",{code:room.code,buy:400}),/STALE/);
      guest.q("join",{code:room.code,buy:amount});
      host.q("approve",{...ref,to:guest.id});
    }else{
      guest.q("join",{code:room.code,watch:true});
      assert.equal(guest.profile().room.refundedStack,amount);
      const buyer=f.registry().users[guest.id];
      buyer.balance=amount-1;
      assert.throws(()=>guest.q("sit",{...ref,buy:amount}),/BALANCE/);
      assert.equal(guest.profile().balance,amount-1);
      f.registry().users[guest.id].balance=returned;
      const id="retry-restore";
      guest.q("sit",{...ref,buy:amount,seat:1},id);
      guest.q("sit",{...ref,buy:amount,seat:1},id);
    }
    assert.equal(guest.profile().room.members.find(m=>m.id===guest.id).stack,amount);
    assert.equal(guest.profile().balance,returned-amount);
    guest.q("stand",ref);
    assert.equal(guest.profile().room.heldStack,amount);
    assert.equal(guest.profile().room.refundedStack,undefined);
    guest.q("sit",{...ref,buy:amount});
    assert.equal(guest.profile().balance,returned-amount);
  }
});

test("coin and bean recharges have independent limits and survive repeated confirmation",()=>{
  const f=setup(), p=f.player("Wallet");
  const start=p.profile();
  assert.equal(start.beans,0);
  for(const [op,minimum,maximum,field] of [["refill",100,100000,"balance"],["refillBeans",1,100,"beans"]]){
    for(const amount of [minimum-1,maximum+1,1.5]) assert.throws(()=>p.q(op,{amount}),/AMOUNT/);
    const base=p.profile()[field],id=randomBytes(12).toString("hex");
    p.q(op,{amount:minimum});
    p.q(op,{amount:maximum},id);p.q(op,{amount:maximum},id);
    assert.equal(p.profile()[field],base+minimum+maximum);
  }
  assert.equal(p.profile().balance,start.balance+100100);
});
