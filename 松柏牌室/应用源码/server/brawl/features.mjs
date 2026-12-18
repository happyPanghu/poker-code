import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** 运行时玩法开关存储：支持通过 OPS 随时一键上下线「海克斯大乱斗」，无需重启服务 */
export function createFeatureStore(dir) {
  const file = join(dir, "features.json");
  const envDefault = !["0", "false", "off"].includes(
    String(process.env.POKER_BRAWL_ENABLED ?? "true").toLowerCase(),
  );
  let flags = { brawl: envDefault };
  if (existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (typeof parsed?.brawl === "boolean") flags.brawl = parsed.brawl;
    } catch {
      // Ignore malformed file and keep defaults
    }
  }

  function save() {
    mkdirSync(dir, { recursive: true });
    const tmp = file + ".tmp";
    writeFileSync(tmp, JSON.stringify({ ...flags, updatedAt: Date.now() }, null, 2), { mode: 0o600 });
    renameSync(tmp, file);
  }

  return {
    snapshot() {
      return { ...flags };
    },
    isEnabled(key) {
      return Boolean(flags[key]);
    },
    set(key, value) {
      if (key !== "brawl" || typeof value !== "boolean") {
        throw new Error("INPUT");
      }
      flags = { ...flags, [key]: value };
      save();
      return { ...flags };
    },
  };
}
