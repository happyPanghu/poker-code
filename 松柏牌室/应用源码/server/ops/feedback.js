function fmtDateTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}

export function setupFeedback({ $, esc }) {
  const filterSel = $('feedback-filter');
  const statusEl = $('feedback-status');
  const listEl = $('feedback-list');
  const refreshBtn = $('feedback-refresh');

  async function load() {
    statusEl.textContent = '正在读取用户反馈…';
    try {
      const q = filterSel.value ? '?status=' + encodeURIComponent(filterSel.value) : '';
      const r = await fetch('/ops/api/feedback' + q, { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '读取失败');
      const rows = data.items || [];
      statusEl.textContent = `共 ${rows.length} 条记录`;
      if (!rows.length) {
        listEl.innerHTML = '<p class="empty">当前筛选下没有用户反馈</p>';
        return;
      }
      listEl.innerHTML = rows.map(item => `
        <article class="ops-item" data-ticket="${esc(item.id)}">
          <div class="ops-item-top">
            <div class="ops-badges">
              <span class="tag ${item.reply ? 'tag-live' : 'tag-warn'}">${item.reply ? '已回复' : '待处理'}</span>
              <span class="tag tag-soft">${esc(item.userName)}（${esc(item.userAlias)}）</span>
              ${item.room ? `<span class="tag tag-soft">房间 ${esc(item.roomTitle || item.room)}</span>` : ''}
            </div>
            <span class="ops-meta">${esc(fmtDateTime(item.at))}</span>
          </div>
          <p class="ops-body">${esc(item.reason)}</p>
          ${item.reply
            ? `<div class="ops-reply-done"><strong>官方回复：</strong>${esc(item.reply)}<span class="ops-meta"> · ${esc(fmtDateTime(item.handledAt))}</span></div>`
            : `<form class="reply-form" data-reply-id="${esc(item.id)}">
                <input type="text" maxlength="200" required placeholder="输入回复内容（2–200 字），提交后实时推送给玩家">
                <button type="submit">回复玩家</button>
              </form>`
          }
        </article>
      `).join('');
    } catch (e) {
      statusEl.textContent = e.message || '读取失败';
    }
  }

  filterSel.onchange = load;
  refreshBtn.onclick = load;

  listEl.addEventListener('submit', async (e) => {
    const form = e.target.closest('form[data-reply-id]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input');
    const reply = input.value.trim();
    if (reply.length < 2) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const r = await fetch('/ops/api/feedback/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Ops-Action': 'feedback' },
        body: JSON.stringify({ ticketId: form.dataset.replyId, reply }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '回复失败');
      await load();
      statusEl.textContent = '已回复玩家并实时同步';
    } catch (err) {
      statusEl.textContent = err.message || '回复失败';
      btn.disabled = false;
    }
  });

  return { load };
}
