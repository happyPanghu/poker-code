import {createHash} from 'node:crypto';
import {seatNumbers} from './table-seats.mjs';
import {BIG_BLIND, SMALL_BLIND, options} from '../src/poker/table.ts';

export const dayOf = ms => new Date(ms+28800000).toISOString().slice(0,10);
export const alias = uid => createHash('sha256').update('table-ops-v1/'+uid).digest('hex').slice(0,12);
export function outcomes(hand, users) {
  const paid=hand.seats.map(()=>0), won=new Set();
  for(const pot of hand.awards) for(const share of pot.shares){
    paid[share.seat]+=share.amount;
    if(pot.kind==='pot' && share.amount>0) won.add(share.seat);
  }
  return hand.seats.map((s,i)=>[hand.id,dayOf(hand.endedAt),alias(s.uid),!!users[s.uid]?.bot,paid[i]-s.contributed,won.has(i)]);
}

export function legacyRoomTimes(state) {
  const first=new Map();
  for(const p of Object.values(state.users))for(const e of p.ledger)
    if(e.kind==='buyin' && !state.rooms[e.ref]?.createdAt && (!first.has(e.ref)||e.at<first.get(e.ref))) first.set(e.ref,e.at);
  return first;
}
export function snapshot(state, online, now, legacy=new Map()) {
  const people=new Map([...online].filter(id=>state.users[id]&&!state.users[id].bot).map(id=>[id,{id:alias(id),place:'lobby',seen:state.users[id].seen}]));
  const rooms=[],opened=[];
  for(const r of Object.values(state.rooms)){
    const created=r.createdAt??legacy.get(r.id);
    if(created) opened.push([alias(r.id),created]);
    if(r.status==='closed') continue;
    const h=r.hand, active=!!h && h.street!=='done', positions=seatNumbers(r);
    const roomId=alias(r.id), publicTitle=r.listed!==false && r.searchable!==false?r.title:'非公开牌桌';
    const seats=r.members.filter(m=>!m.watching).map(m=>{
      const i=r.order.indexOf(m.id), s=i>=0 && active?h.seats[i]:null;
      return {id:alias(m.id),buyIn:state.users[m.id]?.ledger.find(e=>e.kind==='buyin'&&e.ref===r.id)?.amount * -1 || 0,bot:!!state.users[m.id]?.bot,n:positions.get(m.id)+1,stack:s?.stack??m.stack,online:people.has(m.id),folded:!!s?.folded,
        idle:!!m.offlineUntil,rebuy:m.rebuyUntil??null,role:active?[i===h.dealer?'庄':null,i===h.small?'小盲':null,i===h.big?'大盲':null].filter(Boolean).join(' / '):''};
    });
    for(const m of r.members) if(people.has(m.id)) Object.assign(people.get(m.id),{place:m.watching?'watch':'seat',room:roomId});
    const watchers=r.members.filter(m=>m.watching && people.has(m.id)).length;
    const last=r.actions?.at(-1), phase=r.status==='waiting'&&r.nextDeal>now&&h?.street==='done'?'settling':r.status;
    const bots=seats.filter(s=>s.bot).length, eligible=r.members.filter(m=>!m.watching&&!m.offlineUntil&&!m.leaving&&m.stack>0).length;
    const audience=r.members.some(m=>!state.users[m.id]?.bot && now-state.users[m.id]?.seen<60000);
    const issue=active && r.deadline && now>r.deadline+5000?'行动超时':null;
    const reason=phase==='waiting'?(bots&&!audience&&!r.testBatch?'等待真人到场':eligible<(r.startCount??2)?'未达到开局人数':'等待发牌'):null;
    const legal=active && h.actor>=0?options(h):null;
    rooms.push({id:roomId,title:publicTitle,phase,estimated:!r.createdAt,created:created??null,expires:r.expires,handStart:active?r.handStart??null:null,lastAction:last?.at??r.handStart??null,deadline:r.deadline,
      number:r.number,capacity:r.capacity,start:r.startCount??2,bots,watchers,seats,issue:issue??(reason==='等待发牌'&&now-(r.nextDeal??now)>15000?'待检查开局':null),reason,
      actor:active&&r.order[h.actor]?alias(r.order[h.actor]):null,call:legal?.call??null,street:h?.street,board:h?.board??[],pot:active?h.seats.reduce((n,s)=>n+s.total,0):(h?.awards??[]).reduce((n,p)=>n+p.amount,0),
      actions:(r.actions??[]).slice(-12).map(a=>({id:alias(r.order[a.seat]),kind:a.kind,amount:a.amount,at:a.at??null,allIn:a.allIn})),
      batch:r.testBatch??null,completed:r.archive?.[0]?.endedAt??null,initial:r.botBuyIn??800});
  }
  return {at:now,rooms,people:[...people.values()],opened};
}

const streets = ['preflop', 'flop', 'turn', 'river'];
const boardEnd = [0, 3, 4, 5];

export function roomMonitor(state, roomId, now, {includeHoleCards = false} = {}) {
  const room = Object.values(state.rooms).find(r => r.status !== 'closed' && alias(r.id) === roomId);
  if (!room) return null;
  const hand = room.hand;
  const board = (hand?.board ?? []).map(({rank, suit}) => ({rank, suit}));
  const events = [];
  const result = {roomId, number: room.number, street: hand?.street ?? null, at: now, board, events};
  if (!hand) return result;

  const start = room.handStart ?? null;
  const positions = seatNumbers(room);
  const seats = room.order.map(id => ({
    id: alias(id),
    n: positions.has(id) ? positions.get(id) + 1 : null,
  }));
  if (includeHoleCards) result.hands = seats.map((seat, i) => ({
    ...seat, name:state.users[room.order[i]]?.name, folded:hand.seats[i].folded,
    cards:hand.seats[i].hole.map(({rank,suit}) => ({rank,suit})),
  }));
  events.push({kind: 'deal', seats, street: 'preflop', at: start});
  for (const [i, kind, limit] of [[hand.small, 'small', SMALL_BLIND], [hand.big, 'big', BIG_BLIND]]) {
    if (seats[i]) events.push({...seats[i], kind, street: 'preflop', amount: Math.min(limit, hand.seats[i].total), at: start});
  }

  let round = 0;
  function reveal(through, at) {
    while (round < through && board.length >= boardEnd[round + 1]) {
      const cards = board.slice(boardEnd[round], boardEnd[round + 1]);
      round++;
      events.push({kind: 'board', street: streets[round], cards, at});
    }
  }

  let lastAt = start;
  for (const action of room.actions ?? []) {
    reveal(streets.indexOf(action.street), lastAt);
    if (seats[action.seat] && ['fold', 'check', 'call', 'raise'].includes(action.kind)) {
      events.push({...seats[action.seat], kind: action.kind, street: action.street ?? null,
        amount: action.amount, allIn: !!action.allIn, at: action.at ?? null});
    }
    lastAt = action.at ?? null;
  }
  reveal(streets.length - 1, lastAt);
  return result;
}
