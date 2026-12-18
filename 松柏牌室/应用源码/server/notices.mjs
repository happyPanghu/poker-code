import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const NOTICE_LEVELS = ["strong", "medium", "weak"];
export const NOTICE_FREQUENCIES = ["once", "daily", "session", "always"];

function cleanText(value, min, max) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function parseTimestamp(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) return undefined;
  return n;
}

/**
 * 公告持久化存储（基于数据目录内 notices.json 原子落盘，兼容 SQLite 与 MySQL 模式）
 */
export function createNoticeStore(dir) {
  const file = join(dir, "notices.json");
  let list = [];
  if (existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  function save() {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = file + ".tmp." + process.pid;
    writeFileSync(tmp, JSON.stringify(list, null, 2), { mode: 0o600 });
    renameSync(tmp, file);
  }

  function validateInput(data, state) {
    const title = cleanText(data?.title, 1, 60);
    if (!title) throw Object.assign(new Error("标题需为 1–60 字"), { status: 400 });
    const content = cleanText(data?.content, 1, 600);
    if (!content) throw Object.assign(new Error("正文需为 1–600 字"), { status: 400 });
    const level = data?.level;
    if (!NOTICE_LEVELS.includes(level))
      throw Object.assign(new Error("无效的提醒级别"), { status: 400 });
    const frequency = data?.frequency ?? (level === "weak" ? "once" : "daily");
    if (!NOTICE_FREQUENCIES.includes(frequency))
      throw Object.assign(new Error("无效的提醒频次"), { status: 400 });
    const target = data?.target === "user" ? "user" : "all";
    let targetUserId = "";
    let targetUserName = "";
    if (target === "user") {
      const uid = typeof data?.targetUserId === "string" ? data.targetUserId.trim() : "";
      const user = uid && Object.hasOwn(state.users, uid) ? state.users[uid] : null;
      if (!user || user.bot || !user.pw)
        throw Object.assign(new Error("指定的目标玩家不存在"), { status: 404 });
      targetUserId = user.id;
      targetUserName = user.name;
    }
    const startAt = parseTimestamp(data?.startAt);
    const endAt = parseTimestamp(data?.endAt);
    if (startAt === undefined || endAt === undefined)
      throw Object.assign(new Error("生效时间格式无效"), { status: 400 });
    if (startAt != null && endAt != null && endAt <= startAt)
      throw Object.assign(new Error("结束时间必须晚于开始时间"), { status: 400 });

    return {
      title,
      content,
      level,
      frequency,
      target,
      targetUserId,
      targetUserName,
      startAt,
      endAt,
      enabled: data?.enabled !== false,
      closable: data?.closable !== false,
    };
  }

  return {
    listAll() {
      return [...list].sort((a, b) => b.createdAt - a.createdAt);
    },
    activeFor(uid = null, now = Date.now()) {
      return list
        .filter((n) => {
          if (!n.enabled) return false;
          if (n.startAt != null && now < n.startAt) return false;
          if (n.endAt != null && now > n.endAt) return false;
          if (n.target === "user") return !!uid && n.targetUserId === uid;
          return true;
        })
        .sort((a, b) => {
          const rank = { strong: 0, medium: 1, weak: 2 };
          return rank[a.level] - rank[b.level] || b.updatedAt - a.updatedAt;
        })
        .map((n) => ({
          id: n.id,
          title: n.title,
          content: n.content,
          level: n.level,
          frequency: n.frequency,
          closable: n.closable,
          startAt: n.startAt,
          endAt: n.endAt,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
          personal: n.target === "user",
        }));
    },
    create(data, state, now = Date.now()) {
      const fields = validateInput(data, state);
      const item = {
        id: "ntc_" + randomBytes(6).toString("hex"),
        ...fields,
        createdAt: now,
        updatedAt: now,
      };
      list.unshift(item);
      if (list.length > 200) list = list.slice(0, 200);
      save();
      return item;
    },
    update(id, data, state, now = Date.now()) {
      const idx = list.findIndex((n) => n.id === id);
      if (idx < 0) throw Object.assign(new Error("公告不存在"), { status: 404 });
      const prev = list[idx];
      if (Object.keys(data || {}).length === 1 && typeof data.enabled === "boolean") {
        const next = { ...prev, enabled: data.enabled, updatedAt: now };
        list[idx] = next;
        save();
        return next;
      }
      const fields = validateInput({ ...prev, ...data }, state);
      const next = { ...prev, ...fields, updatedAt: now };
      list[idx] = next;
      save();
      return next;
    },
    remove(id) {
      const before = list.length;
      list = list.filter((n) => n.id !== id);
      if (list.length === before) throw Object.assign(new Error("公告不存在"), { status: 404 });
      save();
      return { removed: id };
    },
  };
}
