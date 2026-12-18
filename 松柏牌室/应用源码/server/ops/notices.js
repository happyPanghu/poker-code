const LEVEL_LABELS = { strong: '强提醒（弹窗）', medium: '中等提醒（顶部滚动）', weak: '弱提醒（消息列表）' };
const FREQ_LABELS = { once: '仅一次', daily: '每日一次', session: '每次打开', always: '始终显示' };

function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms + 28800000);
  return d.toISOString().slice(0, 16);
}

function fromLocalInput(val) {
  if (!val) return null;
  const ms = Date.parse(val + '+08:00');
  return Number.isFinite(ms) ? ms : null;
}

function fmtDateTime(ms) {
  if (!ms) return '不限';
  return new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}

function statusOf(item, now) {
  if (!item.enabled) return { text: '已停用', cls: 'tag-muted' };
  if (item.startAt && now < item.startAt) return { text: '未开始', cls: 'tag-warn' };
  if (item.endAt && now > item.endAt) return { text: '已过期', cls: 'tag-muted' };
  return { text: '生效中', cls: 'tag-live' };
}

export function setupNotices({ $, esc }) {
  let items = [];
  let editingId = '';
  let pickedUser = null;

  const form = $('notice-form');
  const statusEl = $('notice-status');
  const listEl = $('notice-list');
  const targetSel = $('notice-target');
  const targetBox = $('notice-user-box');
  const userInput = $('notice-user-query');
  const userMatches = $('notice-user-matches');
  const userPicked = $('notice-user-picked');
  const submitBtn = $('notice-submit');
  const cancelBtn = $('notice-cancel');

  function updateTargetVisibility() {
    targetBox.hidden = targetSel.value !== 'user';
  }
  targetSel.onchange = updateTargetVisibility;

  function setPicked(user) {
    pickedUser = user;
    userPicked.textContent = user ? `已选择：${user.name}（${user.id}）` : '尚未选择定向玩家';
  }

  $('notice-user-search').onclick = async () => {
    const q = userInput.value.trim();
    if (!q) return;
    userMatches.textContent = '正在查找…';
    try {
      const r = await fetch('/ops/api/users?q=' + encodeURIComponent(q), { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '查询失败');
      if (!data.users.length) {
        userMatches.textContent = '未找到匹配的玩家';
        return;
      }
      userMatches.innerHTML = data.users.map(u =>
        `<button type="button" class="mini-pick" data-uid="${esc(u.id)}" data-uname="${esc(u.name)}">${esc(u.name)} · 余额 ${u.balance}</button>`
      ).join(' ');
    } catch (e) {
      userMatches.textContent = e.message || '查询失败';
    }
  };

  userMatches.addEventListener('click', e => {
    const b = e.target.closest('button[data-uid]');
    if (!b) return;
    setPicked({ id: b.dataset.uid, name: b.dataset.uname });
    userMatches.innerHTML = '';
  });

  function resetForm() {
    editingId = '';
    form.reset();
    $('notice-level').value = 'strong';
    $('notice-frequency').value = 'daily';
    $('notice-target').value = 'all';
    $('notice-closable').checked = true;
    $('notice-enabled').checked = true;
    setPicked(null);
    updateTargetVisibility();
    submitBtn.textContent = '发布公告';
    cancelBtn.hidden = true;
  }

  cancelBtn.onclick = () => {
    resetForm();
    statusEl.textContent = '';
  };

  function fillForm(item) {
    editingId = item.id;
    $('notice-title').value = item.title;
    $('notice-content').value = item.content;
    $('notice-level').value = item.level;
    $('notice-frequency').value = item.frequency;
    $('notice-target').value = item.target || 'all';
    $('notice-start').value = toLocalInput(item.startAt);
    $('notice-end').value = toLocalInput(item.endAt);
    $('notice-closable').checked = item.closable !== false;
    $('notice-enabled').checked = item.enabled !== false;
    setPicked(item.target === 'user' ? { id: item.targetUserId, name: item.targetUserName } : null);
    updateTargetVisibility();
    submitBtn.textContent = '保存修改';
    cancelBtn.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderList(now = Date.now()) {
    if (!items.length) {
      listEl.innerHTML = '<p class="empty">还没有配置任何公告</p>';
      return;
    }
    listEl.innerHTML = items.map(item => {
      const st = statusOf(item, now);
      const targetText = item.target === 'user'
        ? `定向：${esc(item.targetUserName || item.targetUserId)}`
        : '全员下发';
      return `<article class="ops-item">
        <div class="ops-item-top">
          <div class="ops-badges">
            <span class="tag ${st.cls}">${st.text}</span>
            <span class="tag tag-lvl-${esc(item.level)}">${esc(LEVEL_LABELS[item.level] || item.level)}</span>
            <span class="tag tag-soft">${esc(FREQ_LABELS[item.frequency] || item.frequency)}</span>
            <span class="tag tag-soft">${targetText}</span>
          </div>
          <div class="ops-actions">
            <button type="button" data-n-toggle="${esc(item.id)}">${item.enabled ? '停用' : '启用'}</button>
            <button type="button" data-n-edit="${esc(item.id)}">编辑</button>
            <button type="button" class="danger-btn" data-n-del="${esc(item.id)}">删除</button>
          </div>
        </div>
        <h3>${esc(item.title)}</h3>
        <p class="ops-body">${esc(item.content)}</p>
        <p class="ops-meta">生效窗口：${esc(fmtDateTime(item.startAt))} 至 ${esc(fmtDateTime(item.endAt))} · ${item.closable === false ? '不可关闭' : '可关闭'} · 更新于 ${esc(fmtDateTime(item.updatedAt))}</p>
      </article>`;
    }).join('');
  }

  async function load() {
    statusEl.textContent = '正在读取公告列表…';
    try {
      const r = await fetch('/ops/api/notices', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '读取失败');
      items = data.notices || [];
      renderList(data.now || Date.now());
      statusEl.textContent = `共 ${items.length} 条公告`;
    } catch (e) {
      statusEl.textContent = e.message || '读取失败';
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const target = targetSel.value;
    if (target === 'user' && !pickedUser) {
      statusEl.textContent = '请先搜索并选择目标玩家';
      return;
    }
    const body = {
      title: $('notice-title').value.trim(),
      content: $('notice-content').value.trim(),
      level: $('notice-level').value,
      frequency: $('notice-frequency').value,
      target,
      targetUserId: target === 'user' ? pickedUser.id : '',
      startAt: fromLocalInput($('notice-start').value),
      endAt: fromLocalInput($('notice-end').value),
      closable: $('notice-closable').checked,
      enabled: $('notice-enabled').checked,
    };
    statusEl.textContent = editingId ? '正在保存修改…' : '正在发布公告…';
    try {
      const url = editingId ? '/ops/api/notices/' + encodeURIComponent(editingId) : '/ops/api/notices';
      const r = await fetch(url, {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Ops-Action': 'notice' },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '保存失败');
      resetForm();
      await load();
      statusEl.textContent = '已保存并实时推送给在线玩家';
    } catch (err) {
      statusEl.textContent = err.message || '保存失败';
    }
  };

  listEl.addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('button[data-n-toggle]');
    if (toggleBtn) {
      const item = items.find(x => x.id === toggleBtn.dataset.nToggle);
      if (!item) return;
      try {
        const r = await fetch('/ops/api/notices/' + encodeURIComponent(item.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-Ops-Action': 'notice' },
          body: JSON.stringify({ enabled: !item.enabled }),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || '更新失败');
        await load();
      } catch (err) {
        statusEl.textContent = err.message || '更新失败';
      }
      return;
    }
    const editBtn = e.target.closest('button[data-n-edit]');
    if (editBtn) {
      const item = items.find(x => x.id === editBtn.dataset.nEdit);
      if (item) fillForm(item);
      return;
    }
    const delBtn = e.target.closest('button[data-n-del]');
    if (delBtn) {
      const id = delBtn.dataset.nDel;
      try {
        const r = await fetch('/ops/api/notices/' + encodeURIComponent(id), {
          method: 'DELETE',
          headers: { 'X-Ops-Action': 'notice' },
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || '删除失败');
        if (editingId === id) resetForm();
        await load();
        statusEl.textContent = '公告已删除';
      } catch (err) {
        statusEl.textContent = err.message || '删除失败';
      }
    }
  });

  resetForm();
  return { load };
}
