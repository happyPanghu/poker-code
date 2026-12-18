import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerCardCache } from '../src/online/playerCardCache.ts';
import { raisePresetLayout } from '../src/online/raisePresetLayout.ts';
import { createLiveActivityQueue } from '../src/online/liveActivityQueue.ts';
import { installAppViewport } from '../src/online/viewportController.ts';

test('player prefetch deduplicates concurrent reads and repeated openings; interactions win over old responses', async () => {
  let calls = 0, complete;
  const cache = new PlayerCardCache(() => { calls++; return new Promise(r => complete = r); });
  const a = cache.load('one'), b = cache.load('one');
  const card = {note:'new'};
  cache.put('one', card);
  complete({note:'old'});
  await Promise.all([a,b]); await cache.load('one');
  assert.equal(calls,1); assert.equal(cache.read('one').card,card);
  const isolated = new PlayerCardCache(async () => ({note:''}));
  assert.equal(isolated.read('one').card,undefined);
  await isolated.load('one'); assert.equal(isolated.read('one').card.note,'');
});
test('failed prefetch permits explicit retry and keeps previous information during refresh', async () => {
  let fail=true;
  const cache = new PlayerCardCache(async () => { if(fail) throw Error('offline'); return {played:3}; });
  await cache.load('one'); assert(cache.read('one').failed);
  fail=false; await cache.load('one',true); assert.equal(cache.read('one').card.played,3);
  fail=true; await cache.load('one',true); assert.equal(cache.read('one').card.played,3);
});
test('exact large raise values fit button cells at narrow and wide sizes', () => {
  for(const width of [320,393,402,768]) for(const amounts of [[800,1333,2000,3000,4000],[10000000,100000000,1000000000,Number.MAX_SAFE_INTEGER]]) {
    const layout=raisePresetLayout(width,amounts);
    assert(layout.width<=width-32);
    amounts.forEach(n=>assert(String(n).length*layout.fontSize*.65+12<=layout.cellWidth));
    assert.equal(layout.rows,Math.ceil(amounts.length/layout.columns));
  }
});
test('leaving supersedes queued updates; failed updates can retry and end runs after in-flight update', async () => {
  const calls=[]; let release;
  const q=createLiveActivityQueue({end:async()=>{calls.push('end')},startOrUpdate:async p=>{calls.push(p); if(p==='slow')await new Promise(r=>release=r); return p!=='fail'}});
  const first=q.update('slow','slow'); await Promise.resolve();
  q.update('obsolete','old'); const ending=q.end(); release(); await first; await ending;
  assert.deepEqual(calls,['slow','end']);
  await q.update('fail','same'); await q.update('retry','same'); await q.update('retry','same');
  assert.deepEqual(calls,['slow','end','fail','retry']);
});
test('keyboard viewport never resizes board and restores scrolling after Done or input removal', async () => {
  const win=new EventTarget(), viewport=new EventTarget(); const vars=new Map(), classes=new Set();
  Object.assign(viewport,{height:852,offsetTop:0,scale:1});
  Object.assign(win,{innerWidth:393,innerHeight:852,visualViewport:viewport,scrollX:0,scrollY:0,
    requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout,
    scrollTo:()=>{win.scrollX=0;win.scrollY=0;viewport.offsetTop=0;}});
  const doc={activeElement:null,body:{scrollTop:0},documentElement:{clientWidth:393,scrollTop:0,style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)},classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k),remove:k=>classes.delete(k)}}};
  const cleanup=installAppViewport(win,doc), tick=()=>new Promise(r=>setTimeout(r,10));
  doc.activeElement={tagName:'INPUT',type:'text'}; viewport.height=440;viewport.offsetTop=44;win.innerHeight=440;win.scrollY=44;
  win.dispatchEvent(new Event('focusin'));viewport.dispatchEvent(new Event('resize'));await tick();
  assert.equal(vars.get('--app-height'),'852px'); assert.equal(vars.get('--app-width'),'393px');assert(classes.has('app-keyboard-open'));
  doc.activeElement=null;win.dispatchEvent(new Event('focusout'));await tick();
  assert.equal(vars.get('--app-height'),'852px');assert.equal(win.scrollY,0);
  win.innerHeight=852;viewport.height=852;viewport.dispatchEvent(new Event('resize'));await tick();
  assert.equal(vars.get('--kb-inset'),'0px');assert(!classes.has('app-keyboard-open'));
  viewport.scale=2;viewport.height=426;viewport.dispatchEvent(new Event('resize'));await tick();assert.equal(vars.get('--app-height'),'852px');
  viewport.scale=1;doc.documentElement.clientWidth=852;win.innerHeight=393;viewport.height=393;win.dispatchEvent(new Event('resize'));await tick();
  assert.equal(vars.get('--app-width'),'852px');assert.equal(vars.get('--app-height'),'393px');cleanup();assert.equal(vars.size,0);
});
