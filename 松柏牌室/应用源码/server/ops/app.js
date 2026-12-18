import {setupCredits} from './credit.js';
import {setupHistory} from './history.js';
import {setupNotices} from './notices.js';
import {setupFeedback} from './feedback.js';
const $=id=>document.getElementById(id), esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('zh-CN'), clock=t=>t?new Date(t).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const day=t=>new Date(t+28800000).toISOString().slice(0,10), now=()=>Date.now()+offset;
const elapsed=(ms)=>{if(ms==null)return '—';const s=Math.max(0,Math.floor(ms/1000));return s>=3600?Math.floor(s/3600)+'时 '+Math.floor(s%3600/60)+'分':s>=60?Math.floor(s/60)+'分 '+s%60+'秒':s+'秒';};
const ago=t=>t?elapsed(now()-t):'—', phase={waiting:'等待开局',playing:'对局中',settling:'局间结算',paused:'暂停',closing:'收桌中'}, place={seat:'在座',watch:'观战',lobby:'大厅'}, streets={preflop:'翻牌前',flop:'翻牌',turn:'转牌',river:'河牌',done:'结算'};
let data,offset=0,view='overview',filter='',search='',selected=null,date=day(Date.now()),bot='human',rank=[],rankKey='',rankError=false,busy=false;
const rooms=()=>data?.rooms??[],players=()=>data?.people??[];
const playerLink = id => '<a href="#history?player=' + encodeURIComponent(id) + '">' + esc(id) + '</a>';
const btn=(id,label)=>'<button data-room="'+esc(id)+'">'+esc(label)+'</button>';
const table=(heads,rows,empty)=>rows.length?'<div class="scroll"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">'+esc(empty)+'</p>';
function controls(){
  const opts=view==='rooms'?{'':'全部房间',playing:'对局中',waiting:'等待开局',settling:'局间结算',withBots:'含机器人',bots:'纯机器人桌',human:'含真人座位',issue:'有异常'}:view==='players'?{'':'全部位置',...place}:{};
  $('title').textContent={rooms:'房间明细',players:'在线玩家',rank:'每日积分排名',alerts:'异常与测试'}[view];
  $('controls').innerHTML=view==='rank'?'<input aria-label="排名日期" id="date" type="date" value="'+esc(date)+'"><select aria-label="榜单" id="bot"><option value="human">真人榜</option><option value="bot">机器人榜</option></select>':Object.keys(opts).length?'<input id="search" placeholder="'+(view==='rooms'?'搜索房间名称或编号':'搜索匿名玩家编号')+'"><select aria-label="筛选" id="filter">'+Object.entries(opts).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>':'';
  if($('filter')){$('filter').value=filter;$('filter').onchange=e=>{filter=e.target.value;list();};$('search').value=search;$('search').oninput=e=>{search=e.target.value.trim().toLowerCase();list();};}
  if($('date')){$('date').onchange=e=>{date=e.target.value;refreshRank();};$('bot').value=bot;$('bot').onchange=e=>{bot=e.target.value;refreshRank();};}

}
const pages = {overview:'运营总览', rooms:'房间监控', players:'在线玩家', history:'玩家操作记录', rank:'每日积分榜', alerts:'异常与测试', credits:'余额调整', notices:'公告下发', feedback:'用户反馈'};
const usesLiveData = () => !['credits', 'history', 'notices', 'feedback'].includes(view);
let noticesApi, feedbackApi;
function navigate() {
  const [path, query] = location.hash.slice(1).split('?');
  view = Object.hasOwn(pages, path) ? path : 'overview';
  filter = new URLSearchParams(query).get('filter') || '';
  search = '';
  if ($('detail').open) $('detail').close();
  $('page-title').textContent = pages[view];
  document.title = pages[view] + ' · 好友桌运营工作台';
  $('overview').hidden = view !== 'overview';
  $('credits').hidden = view !== 'credits';
  $('history').hidden = view !== 'history';
  $('notices').hidden = view !== 'notices';
  $('feedback').hidden = view !== 'feedback';
  if (view === 'notices') noticesApi?.load();
  if (view === 'feedback') feedbackApi?.load();
  const player = new URLSearchParams(query).get('player');
  if (view === 'history' && player) {
    $('history-query').value = player;
    $('history-search').requestSubmit();
  }
  $('report').hidden = !usesLiveData() || view === 'overview';
  $('sync').hidden = !usesLiveData();
  for (const link of $('nav').children) {
    if (link.dataset.view === view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (!$('report').hidden) {
    controls();
    list();
    if (view === 'rank') refreshRank();
  } else if (view === 'overview' && data) render();
  if (usesLiveData() && (!data || now() - data.at >= 5000)) sync();
}
async function refreshRank(){const key=date+bot;if(rankKey!==key){rank=[];rankError=false;}rankKey=key;
  try{const r=await fetch('/ops/api/rank?day='+encodeURIComponent(date)+'&type='+bot);if(!r.ok)throw Error();const rows=await r.json();if(key!==rankKey)return;rank=rows;rankError=false;}catch{if(key===rankKey)rankError=true;}if(view==='rank')list();
}
function list(){
  if(view==='rank'){$('list').innerHTML='<p class="info">历史数据从留存牌谱回填，上线后逐手记录。按结算日统计净赢积分 · 含分池，初始买入与补充筹码不计入</p>'+table(['排名','匿名编号','净赢积分','参与手数','赢下手数'],rank.map((r,i)=>[i+1,playerLink(r.id),Number(r.net)>0?'+'+fmt(r.net):fmt(r.net),r.hands,r.wins]),rankError?'排名读取失败':'该日期暂无可用结算记录');return;}
  if(!data){$('list').innerHTML='<p class="empty">正在读取监控数据…</p>';return;}
  if(view==='players'){$('list').innerHTML=table(['匿名编号','位置','所在房间','最近连接活动'],players().filter(p=>(!filter||p.place===filter)&&p.id.includes(search)).map(p=>[playerLink(p.id),place[p.place],p.room?btn(p.room,rooms().find(r=>r.id===p.room)?.title):'—',clock(p.seen)]),'没有符合条件的在线真人');return;}
  if(view==='alerts'){const test=rooms().filter(r=>r.batch && r.initial===100 && r.capacity===8);
    $('list').innerHTML='<h3>待检查牌桌</h3>'+table(['房间','现象','本手时长'],rooms().filter(r=>r.issue).map(r=>[btn(r.id,r.title),esc(r.issue),ago(r.handStart)]),'当前没有检测到超时牌桌')+'<h3>八人机器人测试</h3><p class="info">当前 '+test.length+' / '+data.targetRooms+' 桌 · '+test.reduce((n,r)=>n+r.bots,0)+' / '+(data.targetRooms*8)+' 个在座机器人</p>'+table(['房间','机器人','初始买入核对','手数','最近结算'],test.map(r=>[btn(r.id,r.title),r.bots+'/8',r.bots===8&&r.seats.filter(s=>s.bot).every(s=>s.buyIn===100)?'每人 100':'人数或买入待核对',r.number,clock(r.completed)]),'当前没有符合测试配置的牌桌');return;}
  const rows=rooms().filter(r=>(r.title.toLowerCase().includes(search)||r.id.includes(search))&&(!filter||r.phase===filter||(filter==='withBots'&&r.bots>0)||(filter==='bots'&&r.bots>0&&r.bots===r.seats.length)||(filter==='human'&&r.bots<r.seats.length)||(filter==='issue'&&r.issue)));
  $('list').innerHTML=table(['房间','状态','座位','真人 / 机器人','在线观战','开房时长','当前手数','最近动作'],rows.map(r=>[btn(r.id,r.title),phase[r.phase],r.seats.length+'/'+r.capacity,(r.seats.length-r.bots)+' / '+r.bots,r.watchers,(r.estimated&&r.created?'约 ':'')+ago(r.created),r.number,clock(r.lastAction)]),'没有符合条件的房间');
}
const suits = {S:'♠', H:'♥', D:'♦', C:'♣'};
const faces = {11:'J', 12:'Q', 13:'K', 14:'A'};
function cardsHtml(cards) {
  return cards.map(c => '<span class="playing-card ' + (c.suit==='D'||c.suit==='H'?'red':'') +
    '">' + esc(faces[c.rank] ?? c.rank) + esc(suits[c.suit]) + '</span>').join('');
}
const seatLabel = s => s.n ? s.n + ' 号位' : '玩家 ' + esc(s.id);
function formatEvent(e) {
  if (e.kind === 'deal') return ['系统', '发放手牌', e.seats.map(seatLabel).join('、') + ' · 每人 2 张'];
  if (e.kind === 'board') return ['公共牌', streets[e.street], cardsHtml(e.cards)];
  const label = {small:'小盲', big:'大盲', raise:'加注至', call:'跟注', check:'过牌', fold:'弃牌'}[e.kind] || e.kind;
  return [seatLabel(e), esc(label) + (e.allIn?' · 全下':''), e.amount ? fmt(e.amount) : '—'];
}
let monitorRequest = null;
function stopMonitor() {
  monitorRequest?.abort();
  monitorRequest = null;
  selected = null;
}
async function refreshMonitor() {
  if (!selected || monitorRequest || document.hidden) return;
  const id = selected, controller = new AbortController();
  monitorRequest = controller;
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch('/ops/api/rooms/' + encodeURIComponent(id) + '/hand', {cache:'no-store', signal: controller.signal});
    if (id !== selected || controller !== monitorRequest) return;
    if (response.status === 404) {
      $('hand-feed').textContent = '该房间已关闭';
      $('monitor-status').textContent = '';
      return;
    }
    if (!response.ok) throw Error();
    const hand = await response.json();
    if (id !== selected || controller !== monitorRequest || hand.roomId !== id) return;
    $('monitor-status').textContent = clock(hand.at) + ' 更新';
    if (!hand.street) {$('hand-feed').textContent = '等待第一手发牌'; return;}
    $('hand-feed').innerHTML = '<div class="board"><b>第 ' + fmt(hand.number) + ' 手 · ' + esc(streets[hand.street]) +
      '</b><div>' + (hand.board.length ? cardsHtml(hand.board) : '公共牌尚未翻开') + '</div></div>' +
      table(['座位','玩家','底牌','状态'],hand.hands.map(s =>
        [seatLabel(s),esc(s.name) + ' · ' + playerLink(s.id),cardsHtml(s.cards),s.folded ? '已弃牌' : hand.street === 'done' ? '已结算' : '在局中']), '等待发牌') +
      table(['时间','轮次','座位','动作','数量 / 牌面'], [...hand.events].reverse().map(e =>
        [clock(e.at), esc(streets[e.street] ?? '—'), ...formatEvent(e)]), '等待发牌');
  } catch {
    if (id === selected && controller === monitorRequest) $('monitor-status').textContent = '连接中断，正在重试';
  } finally {
    clearTimeout(timer);
    if (controller === monitorRequest) monitorRequest = null;
  }
}
function detail() {
  if (!selected) return;
  const r = rooms().find(room => room.id === selected);
  if (!r) {$('body').textContent='该房间已关闭'; return;}
  const actor = r.seats.find(s => s.id === r.actor);
  const turn = r.actor ? '轮到 ' + (actor ? seatLabel(actor) : esc(r.actor)) + ' · ' +
    (r.call ? '需跟 ' + fmt(r.call) : '可过牌') + ' · 剩余 ' + elapsed(r.deadline ? r.deadline-now() : null) : '等待下一手';
  $('body').innerHTML = '<h2 id="room-title">' + esc(r.title) + '</h2><p class="muted">房间 ' + esc(r.id) +
    '</p><p class="info">' + esc(phase[r.phase]) + ' · 底池 ' + fmt(r.pot) + ' · ' + esc(r.reason ?? turn) +
    '</p><p>开房 ' + (r.estimated&&r.created?'约 ':'') + ago(r.created) + '　 本手 ' + ago(r.handStart) +
    '　 距上次动作 ' + ago(r.lastAction) + '</p><p>开局人数 ' + r.start + '　 到期 '+clock(r.expires)+'</p><h3>座位</h3>'+
    table(['座位','匿名玩家','筹码','状态'], [...r.seats].sort((a,b)=>a.n-b.n).map(s=>
      [s.n,playerLink(s.id)+' '+(s.bot?'机器人':'真人'),fmt(s.stack),esc([s.role,s.folded?'弃牌':s.idle?'挂机':s.rebuy?'待补注':''].filter(Boolean).join(' · ')||'在座')]),'空桌');
}
function plot(){const c=$('trend'),w=Math.max(c.clientWidth,1),h=132,dpr=devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;const x=c.getContext('2d');x.scale(dpr,dpr);const points=data.trend,left=data.at-86400000, max=Math.max(1,...points.flatMap(p=>[p.humans,p.bots,p.rooms]));x.font='11px sans-serif';for(let i=0;i<=2;i++){const y=8+i*56;x.strokeStyle='#dce4ed';x.beginPath();x.moveTo(30,y);x.lineTo(w,y);x.stroke();x.fillStyle='#566b80';x.fillText(Math.round(max*(2-i)/2),0,y+4);}
 for(const [key,col] of [['rooms','#396ec1'],['bots','#b87b21'],['humans','#258566']]){x.strokeStyle=x.fillStyle=col;x.lineWidth=2;x.beginPath();let prev=0;for(const p of points){const a=30+(p.t-left)/86400000*(w-35),b=120-p[key]/max*112;if(p.t-prev>90000){x.moveTo(a,b);x.fillRect(a-1,b-1,3,3);}else x.lineTo(a,b);prev=p.t;}x.stroke();}
}
function render(){
 if(view !== 'overview') {
   if (usesLiveData()) list();
   detail();
   return;
 }
 const n=players().length,rs=rooms(),playing=rs.filter(r=>r.phase==='playing').length,seat=players().filter(p=>p.place==='seat').length,watch=players().filter(p=>p.place==='watch').length;
 $('cards').innerHTML=[['在线真人',n,'大厅 '+(n-seat-watch)+' · 在座 '+seat+' · 观战 '+watch,'players',''],['在座机器人',data.bots,'分布在 '+rs.filter(r=>r.bots).length+' 张桌','rooms','withBots'],['当前房间',rs.length,'等待开局 '+rs.filter(r=>r.phase==='waiting').length+' · 结算 '+rs.filter(r=>r.phase==='settling').length,'rooms',''],['正在对局',playing,'查看进行中的牌桌','rooms','playing']].map(([k,v,sub,link,f])=>'<button class="card" data-view="'+link+'" data-filter="'+f+'">'+k+'<strong>'+fmt(v)+'</strong><small>'+sub+'</small></button>').join('');
 $('daily').innerHTML='今日累计真人 <b>'+fmt(data.visitors)+'</b> 在线峰值 <b>'+data.peak.n+' · '+clock(data.peak.at_ms)+'</b> 今日新开房间 <b>'+data.opened+'</b> 今日已完成 <b>'+fmt(data.hands)+' 手</b>';plot();}
async function sync() {
  if (busy || !usesLiveData()) return;
  busy = true;
  try {
    const response = await fetch('/ops/api/live');
    if (response.status === 202) {
      $('sync').textContent = '等待首个数据样本' + (data ? ' · 上次成功 ' + clock(data.at) : '');
    } else {
      if (!response.ok) throw Error();
      data = await response.json();
      const serverTime = Date.parse(response.headers.get('Date'));
      offset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0;
      render();
      $('sync').textContent = (now()-data.at>15000?'数据延迟':'● 实时同步')+' · 最近更新 '+clock(data.at)+' · 每 5 秒刷新';
    }
  } catch {
    $('sync').textContent = '连接中断 · ' + (data ? '上次成功 ' + clock(data.at) : '等待首个样本');
  } finally {
    busy = false;
  }
  if (view === 'rank') refreshRank();
}
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (button?.dataset.view) {
    const filter = button.dataset.filter;
    location.hash = button.dataset.view + (filter ? '?filter=' + encodeURIComponent(filter) : '');
  }
  if (button?.dataset.room) {
    stopMonitor();
    selected = button.dataset.room;
    $('hand-feed').textContent = '正在读取本手记录…';
    $('monitor-status').textContent = '';
    detail();
    if (!$('detail').open) $('detail').showModal();
    refreshMonitor();
  }
});
$('close').onclick = () => $('detail').close();
$('detail').onclose = stopMonitor;
$('detail').onclick = e => {
  if (e.target === $('detail') && e.clientX < $('detail').getBoundingClientRect().left) $('detail').close();
};
setupCredits();
setupHistory({$, esc, fmt, table, streets, cardsHtml});
noticesApi = setupNotices({$, esc});
feedbackApi = setupFeedback({$, esc});
window.addEventListener('hashchange', navigate);
$('clock').textContent = clock(now());
navigate();
setInterval(sync, 5000);
setInterval(() => {
  $('clock').textContent = clock(now());
  if (selected) { detail(); refreshMonitor(); }
}, 1000);
window.addEventListener('resize', () => { if (data && view === 'overview') plot(); });
