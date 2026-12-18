import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

const env = {...process.env};
const mysql = process.argv.includes("--mysql");
const lan = Object.values(networkInterfaces()).flat().find(ip => ip && !ip.internal && ip.family === "IPv4")?.address;
const host = env.POKER_HOST || lan;
const port = env.POKER_PORT || (mysql ? "8444" : "1234");
if (!host) throw Error("请设置 POKER_HOST 为局域网网卡地址。");
const origin = new URL(env.POKER_PUBLIC_ORIGIN || "https://" + host + ":" + port);
if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) {
  throw Error("POKER_PUBLIC_ORIGIN 需为 HTTPS 站点地址。");
}
const local = resolve(mysql ? ".local/mysql-h5" : ".local/friends-h5");
if (mysql) env.POKER_MYSQL_CONFIG ||= resolve(local,"connection.json");
Object.assign(env, {
  POKER_HOST:host, POKER_PORT:port, POKER_NO_ENV:"1",
  POKER_DATA: env.POKER_DATA || resolve(local,"data"),
  POKER_WEB_DIR: env.POKER_WEB_DIR || resolve(local,"dist"),
  POKER_TLS_CERT: env.POKER_TLS_CERT || resolve(local,"tls.pem"),
  POKER_TLS_KEY: env.POKER_TLS_KEY || resolve(local,"tls-key.pem"),
  EXPO_PUBLIC_POKER_URL:"wss://" + origin.host + "/table",
  EXPO_PUBLIC_INVITE_ORIGIN:origin.origin,
  EXPO_PUBLIC_FRIENDS_H5:origin.origin,
});
for (const file of [env.POKER_TLS_CERT,env.POKER_TLS_KEY]) readFileSync(file);
const key = spawnSync(process.execPath,["server/index.mjs","--public-key"],{env,encoding:"utf8"});
if (key.status !== 0) throw Error(key.stderr || "无法取得房间服务公钥");
env.EXPO_PUBLIC_POKER_KEY = key.stdout.trim();
const built = spawnSync(process.execPath,["node_modules/expo/bin/cli","export","--platform","web","--output-dir",env.POKER_WEB_DIR],{env,stdio:"inherit"});
if (built.status !== 0) process.exit(built.status ?? 1);
console.log("好友桌入口 " + origin.origin + "/play");
Object.assign(process.env,env);
await import("../server/index.mjs");
