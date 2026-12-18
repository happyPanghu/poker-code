const INGREDIENTS = [
  "萝卜", "土豆", "番茄", "茄子", "冬瓜", "酸菜", "蒜蓉", "老坛",
  "脆皮", "葱油", "香辣", "椒盐", "红烧", "清蒸", "糖醋", "爆炒",
];
const COOK_VERBS = ["炖", "焖", "烤", "炒", "拌", "煮"];
const MEATS = [
  "牛腩", "排骨", "五花肉", "肥牛", "小龙虾", "大鹅", "鸡爪", "鱿鱼", "肥肠", "豆腐",
];

const ADJECTIVES = [
  "佛系", "暴躁", "冷静", "幸运", "摸鱼", "淡定", "神秘", "暴富", "悠闲", "机智", "稳健", "狂野",
];
const NOUNS = [
  "牌圣", "大厨", "掌柜", "钓手", "老铁", "财神", "侠客", "仙人", "少年", "船长", "锦鲤", "玩家",
];

const PHRASES = [
  "你不如他", "河牌奇迹", "全下不眨眼", "偷鸡小能手", "听牌必中",
  "底池收割机", "大盲守护神", "翻牌看命", "永远跟注", "慢打艺术家",
  "天选同花", "顺子爱好者", "筹码搬运工", "不服就全下", "微笑跟注",
  "今天手气旺", "牌桌气氛组", "盖牌如飞",
];

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/** 随机自由拼接一个趣味昵称（绝不使用登录账号名） */
export function generateNickname(previous = ""): string {
  for (let i = 0; i < 8; i++) {
    const roll = Math.random();
    let candidate: string;
    if (roll < 0.4) {
      candidate = `${pick(INGREDIENTS)}${pick(COOK_VERBS)}${pick(MEATS)}`;
    } else if (roll < 0.72) {
      candidate = `${pick(ADJECTIVES)}${pick(NOUNS)}`;
    } else {
      candidate = pick(PHRASES);
    }
    if (candidate.length >= 2 && candidate.length <= 10 && candidate !== previous) {
      return candidate;
    }
  }
  return "萝卜炖牛腩";
}

/** 按视觉宽度截断昵称（中文算 2 单位，英文/数字算 1 单位），避免牌桌座位溢出 */
export function formatTableName(raw: string | undefined | null, maxUnits = 12): string {
  const value = (raw || "").trim();
  if (!value) return "牌友";
  let units = 0;
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const w = code > 0x7f ? 2 : 1;
    if (units + w > maxUnits) {
      return out + "…";
    }
    units += w;
    out += ch;
  }
  return out;
}
