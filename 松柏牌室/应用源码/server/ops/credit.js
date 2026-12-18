const byId = id => document.getElementById(id);
const number = n => Number(n).toLocaleString('zh-CN');
const key = 'ops.pendingCredit.v1';

export function setupCredits() {
  const lookup = byId('lookup');
  const input = byId('nickname');
  const form = byId('credit-form');
  const amount = byId('amount');
  const mode = byId('adjust-mode');
  const labels = {credit:'充值', debit:'扣减', set:'设置余额'};
  const submit = byId('credit-submit');
  const status = byId('credit-status');
  const matches = byId('matches');
  let selected = null;
  let pending = null;
  let sending = false;
  let lookupVersion = 0;

  function render() {
    form.hidden = !selected;
    if (selected) byId('account-summary').textContent =
      selected.name + ' · ' + selected.id + ' · 当前余额 ' + number(selected.balance) + ' 练习币';
    mode.disabled = !!pending;
    byId('amount-label').textContent = mode.value === 'set' ? '目标余额（可为 0）' : labels[mode.value] + '数量';
    amount.readOnly = !!pending;
    input.disabled = !!pending;
    lookup.querySelector('button').disabled = !!pending;
    submit.disabled = sending;
    submit.textContent = sending ? '正在提交…' : pending ? '重试同一笔调整' : '确认' + labels[mode.value];
    for (const button of matches.querySelectorAll('button')) button.disabled = !!pending;
  }

  function showMatches(users) {
    matches.replaceChildren();
    for (const user of users) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'account-option';
      const name = document.createElement('strong');
      name.textContent = user.name;
      const detail = document.createElement('small');
      detail.textContent = user.id + ' · 余额 ' + number(user.balance);
      button.append(name, detail);
      button.onclick = () => {
        if (pending) return;
        selected = user;
        for (const other of matches.children) other.setAttribute('aria-pressed', String(other === button));
        status.textContent = '';
        amount.value = '';
        mode.value = 'credit';
        render();
        amount.focus();
      };
      matches.append(button);
    }
  }

  function clearResults() {
    lookupVersion++;
    matches.replaceChildren();
    byId('lookup-status').textContent = '';
    selected = null;
    status.textContent = '';
    render();
  }
  input.addEventListener('input', clearResults);
  lookup.addEventListener('submit', async e => {
    e.preventDefault();
    if (pending) return;
    clearResults();
    const q = input.value.trim();
    if (!q) { byId('lookup-status').textContent = '请输入用户昵称'; return; }
    const version = lookupVersion;
    byId('lookup-status').textContent = '正在搜索…';
    try {
      const response = await fetch('/ops/api/users?q=' + encodeURIComponent(q), {cache: 'no-store'});
      const data = await response.json();
      if (!response.ok) throw Error(data.error || '用户查询失败');
      if (version !== lookupVersion) return;
      showMatches(data.users);
      byId('lookup-status').textContent = data.users.length ? '找到 ' + data.users.length + ' 个账号，请选择。' : '没有找到匹配的用户';
    } catch (e) {
      if (version === lookupVersion) byId('lookup-status').textContent = e.message || '用户查询失败';
    }
  });

  mode.addEventListener('change', () => {
    amount.value = '';
    status.textContent = '';
    render();
    amount.focus();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!selected || sending) return;
    const count = Number(amount.value);
    if (!pending && (!/^\d+$/.test(amount.value) || !Number.isSafeInteger(count) || count < (mode.value === 'set' ? 0 : 1))) {
      status.textContent = mode.value === 'set' ? '请输入零或正整数余额' : '请输入正整数数量';
      return;
    }
    if (!pending) {
      const id = crypto.randomUUID();
      pending = {requestId: id, userId: selected.id, amount: count, mode: mode.value};
      try { sessionStorage.setItem(key, JSON.stringify({pending, selected})); } catch { /* Still retryable in this page. */ }
    }
    sending = true;
    render();
    status.textContent = '正在核对调整结果…';
    try {
      const response = await fetch('/ops/api/credits', {
        method: 'POST', headers: {'Content-Type': 'application/json', 'X-Ops-Action': 'credit'},
        body: JSON.stringify(pending), signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({}));
      if ([400, 403, 404, 409].includes(response.status)) {
        pending = null;
        status.textContent = data.error || '本次调整被拒绝，请核对账号和数量';
      } else {
        if (!response.ok || data.userId !== pending.userId || data.requestId !== pending.requestId ||
            (data.mode ?? 'credit') !== (pending.mode ?? 'credit') || data.amount !== pending.amount || !Number.isSafeInteger(data.balance)) throw Error();
        selected = {...selected, balance: data.balance};
        showMatches([selected]);
        matches.firstElementChild.setAttribute('aria-pressed', 'true');
        byId('lookup-status').textContent = '已选账号';
        amount.value = '';
        status.textContent = data.name + ' · ' + labels[mode.value] + '成功，变动 ' + (data.delta ?? data.amount).toLocaleString('zh-CN', {signDisplay:'exceptZero'}) + '，调整后余额 ' + number(data.balance) + '。';
        pending = null;
      }
      try { sessionStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
    } catch {
      status.textContent = '充值结果待核对，请重试同一笔调整。';
    } finally {
      sending = false;
      render();
    }
  });

  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.selected?.id === saved?.pending?.userId && saved?.pending?.requestId && Number.isSafeInteger(saved.pending.amount)) {
      selected = saved.selected;
      input.value = selected.name;
      pending = saved.pending;
      mode.value = pending.mode ?? 'credit';
      amount.value = String(pending.amount);
      status.textContent = '上次调整结果待核对，请重试同一笔调整。';
    }
  } catch { /* No restorable operation. */ }
  render();
}
