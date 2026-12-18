import test from 'node:test';
import assert from 'node:assert/strict';
import {dayOf,outcomes,snapshot} from '../server/ops-data.mjs';
test('Beijing settlement day, split awards and unmatched refund',()=>{
  const time=Date.parse('2026-11-28T16:00:00Z');
  assert.equal(dayOf(time-1),'2026-11-28');
  const rows=outcomes({id:'h',endedAt:time,seats:[{uid:'a',contributed:80},{uid:'b',contributed:30},{uid:'c',contributed:30}],awards:[{kind:'pot',shares:[{seat:1,amount:45},{seat:2,amount:45}]},{kind:'refund',shares:[{seat:0,amount:50}]}]}, {c:{bot:true}});
  assert.deepEqual(rows.map(r=>[r[1],r[3],r[4],r[5]]),[['2026-11-29',false,-30,false],['2026-11-29',false,15,true],['2026-11-29',true,15,true]]);
});
test('spectator and seated bot have distinct counts and private room data stays out',()=>{
 const state={users:{a:{ledger:[]},b:{bot:true,ledger:[]}},rooms:{x:{id:'x',title:'hidden',code:'invite',listed:false,status:'waiting',order:[],members:[{id:'a',watching:true},{id:'b',stack:500}],capacity:8}}};
 const s=snapshot(state,new Set(['a','b']),100);assert.equal(s.people.length,1);assert.equal(s.people[0].place,'watch');assert.equal(s.rooms[0].bots,1);assert.equal(s.rooms[0].watchers,1);assert.doesNotMatch(JSON.stringify(s),/hidden|invite/);
});
import {blank,seedHundredPointRoom,tick} from '../server/game.mjs';
test('100 rooms have 800 distinct bot seats with 100 points, retry-safe and self playing',()=>{
 const s=blank(),now=Date.now();
 for(let i=1;i<=100;i++)assert.ok(seedHundredPointRoom(s,'batch',i,now));
 assert.equal(seedHundredPointRoom(s,'batch',1,now),false);
 const rooms=Object.values(s.rooms),users=Object.values(s.users);
 assert.equal(rooms.length,100); assert.equal(users.length,800);
 assert.ok(rooms.every(r=>r.members.length===8 && r.members.every(m=>!m.watching&&m.stack===100)));
 assert.ok(users.every(p=>p.bot && p.ledger[0].amount===-100));
 tick(s,now+1000);assert.ok(rooms.every(r=>r.status==='playing' && r.number===1));
});
import {compactHand,readHand} from '../server/room-report.mjs';
test('compressed test hand round trips and grouped clock advances only selected rooms',()=>{
 const record={id:'r-1',endedAt:17,board:[{rank:10,suit:'S'}],awards:[],actions:[]};
 const stored=compactHand(record);
 assert.equal(stored.endedAt,17);
 assert.deepEqual(readHand(stored),record);
 assert.equal(readHand(record),record);
 const s=blank(),now=Date.now();
 seedHundredPointRoom(s,'grouped',1,now);
 seedHundredPointRoom(s,'grouped',2,now);
 const [first,second]=Object.values(s.rooms);
 tick(s,now+1000,0,[second.id]);
 assert.equal(first.number,0);
 assert.equal(second.number,1);
});

import {alias, roomMonitor} from '../server/ops-data.mjs';
import {startHand} from '../src/poker/table.ts';

test('monitor orders every public action, deal and revealed board without exposing hidden cards', () => {
  const order = ['player-a', 'player-b'];
  const hand = startHand(order.map(name => ({name, stack: 500})));
  const cards = [{rank: 2, suit: 'H'}, {rank: 3, suit: 'D'}, {rank: 4, suit: 'C'}, {rank: 5, suit: 'S'}];
  const room = {id: 'private', status: 'playing', capacity: 6, order, number: 1, handStart: 10, hand,
    members: order.map((id, i) => ({id, seatNo: i + 2})), actions: []};
  const state = {rooms: {private: room}};
  const feed = () => roomMonitor(state, alias(room.id), 80);
  const initial = feed();
  const privateFeed = roomMonitor({...state, users:{}}, alias(room.id), 80, {includeHoleCards:true});
  assert.deepEqual(privateFeed.hands.map(s => s.cards), hand.seats.map(s => s.hole));
  assert.equal(initial.hands, undefined);
  assert.deepEqual(initial.events.map(e => e.kind), ['deal','small','big']);
  assert.deepEqual(initial.events[0].seats.map(seat => seat.n), [3,4]);
  assert.deepEqual(initial.events.slice(1).map(e => e.amount), [10,20]);
  assert.deepEqual(initial.board, []);
  hand.street = 'turn';
  hand.board = cards;
  room.actions = [
    {kind:'raise',seat:0,amount:40,street:'preflop',at:20,allIn:false},
    {kind:'call',seat:1,amount:20,street:'preflop',at:30,allIn:false},
    ...Array.from({length:13}, (_,i)=>({kind:'check',seat:i%2,amount:0,street:'flop',at:40+i,allIn:false})),
    {kind:'fold',seat:0,amount:0,street:'turn',at:70,allIn:false},
  ];
  const live = feed();
  assert.equal(live.events.filter(e=>e.kind==='check').length, 13);
  const reveals = live.events.filter(e=>e.kind==='board');
  assert.deepEqual(reveals,[{kind:'board',street:'flop',cards:cards.slice(0,3),at:30},{kind:'board',street:'turn',cards:cards.slice(3),at:52}]);
  assert.deepEqual(live.events.slice(3,6).map(e=>e.kind), ['raise','call','board']);
  assert.equal(live.events[3].id, alias(order[0]));
  assert.doesNotMatch(JSON.stringify(live), /player-a|player-b|private|hole|deck|ranks|showMasks|peekRequests/);
  assert.equal(roomMonitor(state,'nonexistent',90),null);
  room.status='closed';
  assert.equal(feed(),null);
});

test('immediate runout only emits the five exposed community cards and next deal resets the timeline', () => {
  const room={id:'table',capacity:2,number:3,status:'waiting',members:[{id:'p'},{id:'q'}],order:['p','q'],handStart:10,actions:[]};
  const state={rooms:{table:room}}, read=()=>roomMonitor(state,alias(room.id),20);
  assert.deepEqual(read().events,[]);
  room.hand=startHand([{name:'p',stack:1},{name:'q',stack:1}]);
  assert.equal(room.hand.street,'done');
  assert.deepEqual(read().events.filter(e=>e.kind==='board').map(e=>e.cards.length),[3,1,1]);
  assert.deepEqual(read().events.slice(1,3).map(e=>e.amount),[1,1]);
  room.number++;
  room.hand=startHand([{name:'p',stack:100},{name:'q',stack:100}]);
  room.handStart=25;
  assert.deepEqual(read().events.map(e=>e.kind),['deal','small','big']);
  assert.equal(read().number,4);
});
