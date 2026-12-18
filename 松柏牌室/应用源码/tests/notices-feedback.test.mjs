import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNoticeStore } from "../server/notices.mjs";
import { opsWalletHandler } from "../server/ops-wallet.mjs";
import { webHandler } from "../server/web.mjs";
import { blank, execute } from "../server/game.mjs";

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + server.address().port;
}

test("notices store enforces scheduling, targeting, levels, and persistence", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "poker-notices-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const state = blank();
  const alice = execute(state, { op: "register", id: "a1", args: { name: "Alice", password: "password123" } }, 1000).me;
  const bob = execute(state, { op: "register", id: "b1", args: { name: "Bob", password: "password123" } }, 1000).me;

  const store = createNoticeStore(dir);
  const now = 10_000;

  const nWeak = store.create(
    { title: "金币到账", content: "已为你补发 5000 金币", level: "weak", frequency: "once", target: "user", targetUserId: alice.id },
    state,
    now,
  );
  const nStrong = store.create(
    { title: "服务器升级", content: "今晚维护", level: "strong", frequency: "always", target: "all", startAt: 5_000, endAt: 20_000 },
    state,
    now + 1,
  );
  const nFuture = store.create(
    { title: "下周活动", content: "敬请期待", level: "medium", frequency: "daily", target: "all", startAt: 50_000 },
    state,
    now + 2,
  );

  // Public sees only active global notices
  const pub = store.activeFor(null, now + 5);
  assert.deepEqual(pub.map((x) => x.id), [nStrong.id]);

  // Alice sees strong global + weak personal (sorted strong -> weak)
  const forAlice = store.activeFor(alice.id, now + 5);
  assert.deepEqual(forAlice.map((x) => x.id), [nStrong.id, nWeak.id]);
  assert.equal(forAlice[1].personal, true);

  // Bob does not see Alice's personal notice or future notice
  assert.deepEqual(store.activeFor(bob.id, now + 5).map((x) => x.id), [nStrong.id]);
  assert.equal(store.activeFor(bob.id, 60_000).some((x) => x.id === nFuture.id), true);

  // Toggle disabled and verify reload from disk
  store.update(nStrong.id, { enabled: false }, state, now + 10);
  const reloaded = createNoticeStore(dir);
  assert.deepEqual(reloaded.activeFor(null, now + 20), []);
  reloaded.remove(nWeak.id);
  assert.equal(reloaded.listAll().length, 2);
});

test("ops notice API, public /api/notices, and feedback reply end-to-end", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "poker-ops-notices-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const previousData = process.env.POKER_DATA;
  process.env.POKER_DATA = dir;
  t.after(() => {
    if (previousData === undefined) delete process.env.POKER_DATA;
    else process.env.POKER_DATA = previousData;
  });

  const root = join(dir, "web");
  const releases = join(dir, "releases");
  await mkdir(root, { recursive: true });
  await mkdir(releases, { recursive: true });
  await writeFile(join(releases, "ops.sha256"), createHash("sha256").update("ops:secret").digest());

  const state = blank();
  const reg = execute(state, { op: "register", id: "r1", args: { name: "测试玩家", password: "password123" } }, 1000);
  execute(state, { op: "report", id: "r2", token: reg.token, args: { reason: "[功能建议] 希望增加更多头像" } }, 2000);

  let notified = 0;
  const noticeStore = createNoticeStore(dir);
  const opsHandler = opsWalletHandler(
    () => state,
    async (apply) => apply(state),
    async () => ({ items: [] }),
    noticeStore,
    () => { notified++; },
  );
  const app = createServer(webHandler(root, false, opsHandler, undefined, () => noticeStore.activeFor(null)));
  const origin = await listen(app);
  t.after(() => app[Symbol.asyncDispose]());

  const authHeader = { Authorization: "Basic " + Buffer.from("test1234:test1234").toString("base64") };

  // Unauthenticated ops request blocked
  assert.equal((await fetch(origin + "/ops/api/notices")).status, 401);
  assert.equal((await fetch(origin + "/ops/api/feedback")).status, 401);

  // Create medium notice via ops
  const createRes = await fetch(origin + "/ops/api/notices", {
    method: "POST",
    headers: { ...authHeader, "Content-Type": "application/json", Origin: origin, "X-Ops-Action": "notice" },
    body: JSON.stringify({ title: "系统滚动提示", content: "文明游戏，严禁赌博", level: "medium", frequency: "daily", target: "all" }),
  });
  assert.equal(createRes.status, 200);
  const created = (await createRes.json()).notice;
  assert.equal(notified, 1);

  // Public /api/notices returns it immediately
  const pubRes = await fetch(origin + "/api/notices");
  assert.equal(pubRes.status, 200);
  const pubData = await pubRes.json();
  assert.equal(pubData.notices.length, 1);
  assert.equal(pubData.notices[0].id, created.id);

  // Ops reads pending feedback and replies
  const fbRes = await fetch(origin + "/ops/api/feedback?status=pending", { headers: authHeader });
  assert.equal(fbRes.status, 200);
  const fbItems = (await fbRes.json()).items;
  assert.equal(fbItems.length, 1);
  assert.equal(fbItems[0].userName, "测试玩家");

  const replyRes = await fetch(origin + "/ops/api/feedback/reply", {
    method: "POST",
    headers: { ...authHeader, "Content-Type": "application/json", Origin: origin, "X-Ops-Action": "feedback" },
    body: JSON.stringify({ ticketId: fbItems[0].id, reply: "收到，头像库正在扩充中！" }),
  });
  assert.equal(replyRes.status, 200);
  const fbPendingAfter = await (await fetch(origin + "/ops/api/feedback?status=pending", { headers: authHeader })).json();
  assert.equal(fbPendingAfter.items.length, 0);
  assert.equal(state.reports[0].reply, "收到，头像库正在扩充中！");
});
