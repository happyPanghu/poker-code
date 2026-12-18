import { credit } from "./game.mjs";
import { alias, roomMonitor } from "./ops-data.mjs";

const activeHuman = user => user && !user.bot && Boolean(user.pw);
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const reject = (status, message) => { throw Object.assign(new Error(message), { status }); };

function usersMatching(state, query, history = false) {
  const needle = query?.trim().toLowerCase();
  if (!needle || needle.length > (history ? 32 : 20)) reject(400, "请输入有效的昵称或编号");
  const matches = [];
  for (const user of Object.values(state.users)) {
    if (!(activeHuman(user) || (history && user.bot))) continue;
    const name = user.name.toLowerCase();
    const byId = history && (user.id === needle || (/^[a-f0-9]{12}$/.test(needle) && alias(user.id) === needle));
    if (byId || name.includes(needle)) matches.push({user, exact:byId || name === needle});
  }
  matches.sort((a,b) => Number(b.exact) - Number(a.exact) || a.user.name.localeCompare(b.user.name));
  return matches.slice(0,30).map(({user:{id,name,bot,balance}}) =>
    history ? {id,name,bot:!!bot,alias:alias(id)} : {id,name,balance});
}

const adjustmentKinds = {credit:"ops-credit", debit:"ops-debit", set:"ops-set"};

function applyCredit(state, { userId, amount, requestId, mode }) {
  const user = Object.hasOwn(state.users, userId) && state.users[userId];
  if (!activeHuman(user)) reject(404, "未找到该玩家");
  const ref = "ops-credit:" + requestId;
  const kind = adjustmentKinds[mode];
  let entry;
  if (Object.hasOwn(state.receipts, ref)) {
    entry = user.ledger.findLast(row => row.kind === kind && row.ref === requestId);
    if (!entry || (mode === "set" ? entry.balance : Math.abs(entry.amount)) !== amount)
      reject(409, "该流水号已用于其他余额调整");
  } else {
    const delta = mode === "set" ? amount - user.balance : mode === "debit" ? -amount : amount;
    if (user.balance + delta < 0) reject(400, "余额不足，无法扣减");
    if (!Number.isSafeInteger(user.balance + delta)) reject(400, "调整后余额超出范围");
    credit(user, delta, kind, requestId);
    state.receipts[ref] = Date.now();
    entry = user.ledger.at(-1);
  }
  return { userId, name: user.name, balance:entry.balance, amount, requestId,
    ...(mode === "credit" ? {} : {mode, delta:entry.amount}) };
}

async function readCredit(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) reject(413, "请求内容过长");
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks)); } catch { reject(400, "请求格式错误"); }
  const mode = data?.mode === undefined ? "credit" : data.mode;
  if (!data || typeof data.userId !== "string" || typeof data.requestId !== "string" || !uuid.test(data.requestId)
      || typeof mode !== "string" || !Object.hasOwn(adjustmentKinds, mode) || !Number.isSafeInteger(data.amount)
      || data.amount < (mode === "set" ? 0 : 1)) reject(400, "请核对玩家、调整方式和练习币数量");
  return { ...data, mode, requestId: data.requestId.toLowerCase() };
}

async function readJsonBody(req, limit = 8192) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) reject(413, "请求内容过长");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    reject(400, "请求格式错误");
  }
}

function assertOpsOrigin(req, expectedAction) {
  const origin = (req.socket.encrypted ? "https://" : "http://") + req.headers.host;
  if (req.headers.origin !== origin || req.headers["x-ops-action"] !== expectedAction)
    reject(403, "请求来源不匹配");
}

function listFeedback(state, statusFilter) {
  const rows = [...(state.reports ?? [])].reverse().map((r) => {
    const user = state.users[r.uid];
    const room = r.room ? state.rooms[r.room] : null;
    return {
      id: r.id,
      uid: r.uid,
      userName: user?.name || "已注销用户",
      userAlias: alias(r.uid),
      room: r.room || "",
      roomTitle: room?.title || "",
      at: r.at,
      reason: r.reason,
      reply: r.reply || "",
      handledAt: r.handledAt || null,
      handledBy: r.handledBy || "",
    };
  });
  if (statusFilter === "pending") return rows.filter((x) => !x.reply);
  if (statusFilter === "replied") return rows.filter((x) => !!x.reply);
  return rows;
}

export function opsWalletHandler(getState, change, readHistory, noticeStore, onNoticesChanged, featureStore) {
  return async (req, res, url) => {
    const hand = /^\/ops\/api\/rooms\/([0-9a-f]{12})\/hand$/.exec(url.pathname);
    const noticeMatch = /^\/ops\/api\/notices\/(ntc_[0-9a-f]{12})$/.exec(url.pathname);
    const known = [
      "/ops/api/users",
      "/ops/api/credits",
      "/ops/api/players",
      "/ops/api/player-history",
      "/ops/api/notices",
      "/ops/api/feedback",
      "/ops/api/feedback/reply",
      "/ops/api/features",
    ];
    if (!hand && !noticeMatch && !known.includes(url.pathname)) return false;
    const json = (status, value) => res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    }).end(JSON.stringify(value));
    try {
      if (hand) {
        if (req.method !== "GET") reject(405, "仅支持查询");
        const monitor = roomMonitor(getState(), hand[1], Date.now(), {includeHoleCards:true});
        if (!monitor) reject(404, "房间已关闭");
        json(200, monitor);
      } else if (url.pathname === "/ops/api/features") {
        if (!featureStore) reject(503, "玩法开关服务未初始化");
        if (req.method === "GET") {
          json(200, { features: featureStore.snapshot() });
        } else if (req.method === "POST") {
          const origin = (req.socket.encrypted ? "https://" : "http://") + req.headers.host;
          if (req.headers.origin !== origin || req.headers["x-ops-action"] !== "features") reject(403, "请求来源不匹配");
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") reject(415, "请求格式错误");
          const data = await readJsonBody(req, 1024);
          if (typeof data?.brawl !== "boolean") reject(400, "请传入布尔值 brawl");
          const updated = featureStore.set("brawl", data.brawl);
          onNoticesChanged?.();
          json(200, { features: updated });
        } else {
          reject(405, "不支持的请求方式");
        }
      } else if (url.pathname === "/ops/api/notices") {
        if (!noticeStore) reject(503, "公告服务未初始化");
        if (req.method === "GET") {
          json(200, { notices: noticeStore.listAll(), now: Date.now() });
        } else if (req.method === "POST") {
          assertOpsOrigin(req, "notice");
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
            reject(415, "请求格式错误");
          const data = await readJsonBody(req, 8192);
          const created = noticeStore.create(data, getState(), Date.now());
          onNoticesChanged?.();
          json(200, { notice: created });
        } else {
          reject(405, "不支持的请求方法");
        }
      } else if (noticeMatch) {
        if (!noticeStore) reject(503, "公告服务未初始化");
        if (req.method === "PATCH") {
          assertOpsOrigin(req, "notice");
          if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
            reject(415, "请求格式错误");
          const data = await readJsonBody(req, 8192);
          const updated = noticeStore.update(noticeMatch[1], data, getState(), Date.now());
          onNoticesChanged?.();
          json(200, { notice: updated });
        } else if (req.method === "DELETE") {
          assertOpsOrigin(req, "notice");
          const removed = noticeStore.remove(noticeMatch[1]);
          onNoticesChanged?.();
          json(200, removed);
        } else {
          reject(405, "不支持的请求方法");
        }
      } else if (url.pathname === "/ops/api/feedback") {
        if (req.method !== "GET") reject(405, "仅支持查询");
        const statusFilter = url.searchParams.get("status") || "";
        json(200, { items: listFeedback(getState(), statusFilter) });
      } else if (url.pathname === "/ops/api/feedback/reply") {
        if (req.method !== "POST") reject(405, "仅支持提交回复");
        assertOpsOrigin(req, "feedback");
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
          reject(415, "请求格式错误");
        const data = await readJsonBody(req, 4096);
        const ticketId = typeof data?.ticketId === "string" ? data.ticketId.trim() : "";
        const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
        if (!ticketId || reply.length < 2 || reply.length > 200)
          reject(400, "回复内容需为 2–200 字");
        const answered = await change((state) => {
          const ticket = state.reports.find((x) => x.id === ticketId);
          if (!ticket) reject(404, "未找到该条反馈");
          ticket.reply = reply;
          ticket.handledBy = "ops";
          ticket.handledAt = Date.now();
          return {
            id: ticket.id,
            reply: ticket.reply,
            handledAt: ticket.handledAt,
          };
        });
        json(200, answered);
      } else if (url.pathname === "/ops/api/player-history") {
        if (req.method !== "GET") reject(405, "仅支持查询");
        const uid = url.searchParams.get("player"), category = url.searchParams.get("category") || "";
        const cursor = url.searchParams.get("before");
        if (!["","account","hand","wallet"].includes(category)) reject(400, "无效的操作类别");
        if (cursor !== null && !/^\d{1,15}\.\d{1,15}$/.test(cursor)) reject(400, "无效的分页位置");
        const user = Object.hasOwn(getState().users, uid) && getState().users[uid];
        if (!(activeHuman(user) || user?.bot)) reject(404, "未找到该玩家");
        json(200, await readHistory(uid, category, cursor && cursor.split(".").map(Number)));
      } else if (url.pathname !== "/ops/api/credits") {
        if (req.method !== "GET") reject(405, "仅支持查询");
        json(200, { users: usersMatching(getState(), url.searchParams.get("q"), url.pathname === "/ops/api/players") });
      } else {
        if (req.method !== "POST") reject(405, "请使用充值表单");
        const origin = (req.socket.encrypted ? "https://" : "http://") + req.headers.host;
        if (req.headers.origin !== origin || req.headers["x-ops-action"] !== "credit") reject(403, "请求来源不匹配");
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") reject(415, "请求格式错误");
        const data = await readCredit(req);
        json(200, await change(state => applyCredit(state, data)));
      }
    } catch (error) {
      json(error.status || 500, { error: error.status ? error.message : "服务暂不可用，请重试" });
    }
    return true;
  };
}
