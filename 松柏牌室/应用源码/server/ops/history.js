const labels = {
  refillBeans:'充值金豆', historyRanks:'查看历史手牌', historyRunout:'补发公共牌',
  'bean-review':'查看手牌', 'bean-refill':'金豆到账', 'bean-peek':'同意局后看牌', 'bean-ai-advice':'牌桌 AI 建议', 'bean-ai-room':'房间 AI 陪练', 'bean-deal-room':'房间出牌设置',
  'bean-runout':'补发公共牌', 'bean-extend':'行动加时', 'bean-prop':'使用道具',
  register:'注册', login:'登录', recover:'找回账号', logout:'退出登录', activate:'开通会员', avatar:'更换头像',
  create:'创建房间', join:'加入房间', watch:'进入观战', joinRequest:'申请加入房间', leave:'离开房间',
  ready:'切换准备状态', sit:'入座', stand:'起身', seat:'更换座位', queue:'调整排队状态',
  preselect:'设置预选动作', showCard:'展示手牌', backAtTable:'返回牌桌', extend:'延长行动时间',
  deal:'开始发牌', autoDeal:'调整自动发牌', startCount:'调整开局人数', addBot:'添加陪练',
  pause:'暂停牌桌', resume:'恢复牌桌', close:'关闭房间', remove:'移除玩家', settings:'更新房间设置',
  admin:'调整管理员', invite:'邀请玩家', approve:'同意入桌', reject:'拒绝入桌',
  reviewTable:'查看牌局回顾', playerInteract:'桌内互动', topup:'补充桌上筹码', refill:'充值金币',
  gift:'赠送金币', acceptGift:'接收赠送', declineGift:'拒收赠送', recoveryCode:'生成恢复码',
  report:'提交举报', resolveReport:'处理举报',
  holeCards:'发到手牌', small:'小盲', big:'大盲', fold:'弃牌', check:'过牌', call:'跟注', raise:'加注至',
  welcome:'注册赠币', buyin:'买入筹码', 'practice-credit':'补充金币', 'ops-credit':'后台充值',
  'ops-debit':'后台扣减', 'ops-set':'后台设置余额',
  'review-cards':'查牌扣费', 'gift-held':'赠币扣除', 'gift-return':'退回赠币', 'gift-in':'收到赠币',
};
const sources = {player:'本人', preselect:'预选', timeout:'超时自动', bot:'机器人', system:'系统'};
const categories = {account:'账号与房间', hand:'牌桌动作', wallet:'钱包流水'};
const timestamp = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', year:'numeric',
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false});

export function setupHistory({$, esc, fmt, table, streets, cardsHtml}) {
  const input = $('history-query'), matches = $('history-matches'), status = $('history-status');
  const detail = $('history-detail'), category = $('history-category'), events = $('history-events');
  const more = $('history-more'), pageStatus = $('history-page-status');
  let version = 0, selected, cursor, firstPage;
  async function get(path, params) {
    const response = await fetch('/ops/api/' + path + '?' + new URLSearchParams(params), {cache:'no-store'});
    const body = await response.json();
    if (!response.ok) throw Error(body.error || '读取失败');
    return body;
  }
  function clear() {
    version++;
    selected = null;
    matches.replaceChildren();
    status.textContent = '';
    detail.hidden = true;
  }
  function eventRow(e) {
    const label = e.category === 'wallet' && e.kind === 'leave' ? '桌上筹码退回' : labels[e.kind] ?? e.kind;
    const unit = e.category === 'wallet' ? (e.kind.startsWith('bean-') ? ' 金豆' : ' 金币') : '';
    const amount = e.amount == null || (e.category === 'hand' && !e.amount) ? '—' :
      (e.category === 'wallet' && e.amount > 0 ? '+' : '') + fmt(e.amount) + unit;
    const context = [e.room, e.hand ? '第 ' + fmt(e.hand) + ' 手' : '', streets[e.street]].filter(Boolean);
    const time = e.at ? timestamp.format(e.at) + (e.settlementTime ? '（结算时间）' : '') : '时间未知';
    return [esc(time),esc(categories[e.category]),esc(label) + (e.allIn ? ' · 全下' : '') + (e.cards ? ' ' + cardsHtml(e.cards) : ''),
      esc(context.join(' · ') || '—'),amount,e.balance == null ? '—' : fmt(e.balance) + unit,esc(sources[e.source] || '—')];
  }
  async function load(reset) {
    const current = ++version;
    if (reset) { cursor = null; firstPage = true; events.replaceChildren(); }
    more.hidden = true;
    pageStatus.textContent = '正在读取记录…';
    try {
      const params = {player:selected.id, category:category.value};
      if (cursor) params.before = cursor;
      const page = await get('player-history', params);
      if (current !== version) return;
      const rows = page.events.map(eventRow);
      if (firstPage) events.innerHTML = table(['北京时间','类别','操作','房间 / 手牌','数量','钱包余额','动作来源'],
        rows, '暂无此类操作记录');
      else {
        const body = events.querySelector('tbody');
        for (const cells of rows) {
          const row = body.insertRow();
          for (const cell of cells) row.insertCell().innerHTML = cell;
        }
      }
      firstPage = false;
      cursor = page.next;
      more.textContent = '查看更多';
      more.hidden = !cursor;
      pageStatus.textContent = '';
    } catch (error) {
      if (current !== version) return;
      pageStatus.textContent = error.message || '记录读取失败';
      more.textContent = '重新读取';
      more.hidden = false;
    }
  }
  function select(user, btn) {
    selected = user;
    for (const item of matches.children) item.setAttribute('aria-pressed', String(item === btn));
    detail.hidden = false;
    $('history-name').textContent = user.name + '的操作记录';
    category.value = '';
    load(true);
  }
  $('history-search').onsubmit = async e => {
    e.preventDefault();
    clear();
    const q = input.value.trim(), current = version;
    if (!q) { status.textContent = '请输入昵称或编号'; return; }
    status.textContent = '正在搜索…';
    try {
      const {users} = await get('players', {q});
      if (current !== version) return;
      for (const user of users) {
        const btn = document.createElement('button');
        btn.className = 'account-option';
        btn.innerHTML = '<strong>' + esc(user.name) + '</strong><small>' + (user.bot ? '机器人' : '真人') +
          ' · ' + esc(user.id) + ' · 匿名 ' + esc(user.alias) + '</small>';
        btn.onclick = () => select(user, btn);
        matches.append(btn);
      }
      status.textContent = users.length === 30 ? '显示前 30 个匹配项，可输入完整编号精确查找。' :
        users.length ? '找到 ' + users.length + ' 位玩家' : '没有找到匹配的玩家';
      if (users.length === 1) select(users[0], matches.firstElementChild);
    } catch (error) { if (current === version) status.textContent = error.message || '搜索失败'; }
  };
  input.oninput = clear;
  category.onchange = () => load(true);
  more.onclick = () => load(false);
}
