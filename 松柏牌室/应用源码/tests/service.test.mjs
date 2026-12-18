import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, readFile, writeFile, copyFile } from "node:fs/promises";
import { get as getHttps } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { connect, WebSocket } from "./wire.mjs";

async function boot(dir, tls) {
  const child = spawn(process.execPath, ["server/index.mjs"], {
    env: {
      ...process.env,
      POKER_PORT: "0",
      POKER_HOST: "127.0.0.1",
      POKER_TLS_KEY: tls?.key || "",
      POKER_TLS_CERT: tls?.cert || "",
      POKER_DATA: dir,
      POKER_WEB_DIR: dir,
      POKER_NO_ENV: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const config = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("server startup timeout"));
    }, 12000);
    child.once("exit", () => {
      clearTimeout(timer);
      reject(Error("server stopped"));
    });
    child.stdout.on("data", (data) => {
      const m = String(data).match(/127\.0\.0\.1:(\d+) \| public key (\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve({
          url: (tls ? "wss" : "ws") + "://127.0.0.1:" + m[1] + "/table",
          pk: m[2],
        });
      }
    });
  });
  return {
    ...config,
    async stop() {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    },
  };
}
test("opaque transport, plaintext rejection, persistent encrypted account and room recovery", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pine-room-test-"));
  let service, alice;
  try {
    service = await boot(dir);
    const ws = new WebSocket(service.url);
    await once(ws, "open");
    ws.send(JSON.stringify({ op: "sync" }));
    assert.equal((await once(ws, "close"))[0], 1008);
    alice = await connect(service.url, service.pk);
    const credentials = {
      name: "PersistentPlayer",
      password: "MyTestFixture01",
    };
    const user = await alice.call("register", credentials);
    const adviceStyle={preset:"eltonTsang",looseness:2,aggression:2,bluff:1,sizing:2};
    await alice.call("adviceStyle",{style:adviceStyle});
    await alice.call("activate");
    const room = (
      await alice.call("create", {
        title: "PersistentTable",
        capacity: 6,
        seconds: 20,
        hours: 1,
        buy: 450,
      })
    ).me.room;
    await alice.call("ready", { room: room.id });
    alice.close();
    await service.stop();
    service = null;
    const bytes = await readFile(join(dir, "state.sqlite"));
    assert.equal(bytes.includes(Buffer.from(credentials.name)), false);
    assert.equal(bytes.includes(Buffer.from(credentials.password)), false);
    service = await boot(dir);
    alice = await connect(service.url, service.pk);
    const restored = (await alice.call("login", credentials)).me;
    assert.equal(restored.id, user.me.id);
    assert.deepEqual(restored.adviceStyle,adviceStyle);
    assert.deepEqual(restored.ledger.filter(row => row.kind === "welcome").map(row => row.amount), [10000]);
    assert.equal(restored.balance, 9550);
    assert.equal(restored.room.id, room.id);
    assert.equal(restored.room.members[0].ready, true);
  } finally {
    alice?.close();
    if (service) await service.stop();
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  }
});
test("WSS verifies the device trust chain before accepting encrypted game messages", async (t) => {
  const tools = [
    "openssl",
    ...(process.platform === "win32"
      ? ["C:/Program Files/Git/usr/bin/openssl.exe"]
      : []),
  ];
  const openssl = tools.find(
    (exe) => spawnSync(exe, ["version"], { stdio: "ignore" }).status === 0,
  );
  if (!openssl) {
    t.skip("OpenSSL required to issue temporary test certificate");
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), "pine-tls-test-"));
  let service, client;
  try {
    const key = join(dir, "key.pem"),
      cert = join(dir, "cert.pem");
    const generated = spawnSync(
      openssl,
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-keyout",
        key,
        "-out",
        cert,
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
      ],
      { stdio: "pipe" },
    );
    assert.equal(generated.status, 0, generated.stderr.toString());
    // The domain migration redirected IP requests only when a sibling SNI certificate existed.
    await copyFile(cert, join(dir, "legacy.example.pem"));
    await copyFile(key, join(dir, "legacy.example.key"));
    await writeFile(join(dir, "index.html"), "IP room page");
    service = await boot(dir, { key, cert });
    const ca = await readFile(cert);
    for (const path of ["/play", "/play/", "/rooms", "/join/1234abcd?entry=ip"]) {
      const url = new URL(path, service.url.replace("wss:", "https:"));
      const result = await new Promise((resolve, reject) => {
        getHttps(url, { ca, headers: { Host: "47.102.46.194" } }, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", chunk => { body += chunk; });
          res.on("error", reject);
          res.on("end", () => resolve({ status: res.statusCode, location: res.headers.location, body }));
        }).on("error", reject);
      });
      assert.deepEqual(result, { status: 200, location: undefined, body: "IP room page" });
    }
    await assert.rejects(connect(service.url, service.pk), /certificate/i);
    client = await connect(service.url, service.pk, {
      ca: await readFile(cert),
    });
    const res = await client.call("register", {
      name: "SecurePlayer",
      password: "Example901",
    });
    assert.equal(res.me.balance, 10000);
  } finally {
    client?.close();
    if (service) await service.stop();
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  }
});

test("ops wallet posts exactly one durable credit and the player sees it through sync", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ops-wallet-test-"));
  const credentials = { name: "WalletPlayer", password: "WalletTest01" };
  const basic = "test1234:test1234";
  const headers = { Authorization: "Basic " + Buffer.from(basic).toString("base64") };
  let service, player;
  const origin = () => new URL(service.url.replace("ws:", "http:")).origin;
  const post = (body, extra = {}) => fetch(origin() + "/ops/api/credits", {
    method: "POST", headers: { ...headers, Origin: origin(), "X-Ops-Action": "credit", "Content-Type": "application/json", ...extra },
    body: JSON.stringify(body),
  });
  try {
    await mkdir(join(dir, "releases"));
    await writeFile(join(dir, "releases", "ops.sha256"), createHash("sha256").update(basic).digest());
    await writeFile(join(dir, "releases", "admin.auth"), "release:separate-test-account");
    await writeFile(join(dir, "web-maintenance"), "");
    service = await boot(dir);
    player = await connect(service.url, service.pk);
    const { me } = await player.call("register", credentials);
    const history = () => origin() + "/ops/api/player-history?player=" + me.id;
    assert.equal((await fetch(history())).status, 401);
    const found = await (await fetch(origin() + "/ops/api/players?q=" + me.id, {headers})).json();
    assert.equal(found.users[0].name, me.name);
    const byAlias = await (await fetch(origin() + "/ops/api/players?q=" + found.users[0].alias, {headers})).json();
    assert.deepEqual(byAlias, found);
    const search = origin() + "/ops/api/users?q=wallet";
    assert.equal((await fetch(search)).status, 401);
    const authenticated = await fetch(search,{headers});
    assert.deepEqual(await authenticated.json(), { users: [{ id: me.id, name: me.name, balance: me.balance }] });
    const issued = authenticated.headers.get("set-cookie");
    for (const flag of ["Path=/ops","HttpOnly","Secure","SameSite=Strict","Max-Age=604800"]) assert.ok(issued.includes(flag));
    const cookie = issued.split(";")[0];
    assert.equal((await fetch(search,{headers:{Cookie:cookie}})).status,200);
    assert.equal((await fetch(search,{headers:{Cookie:cookie+"xx"}})).status,401);
    assert.equal((await fetch(origin()+"/release/state",{headers:{Cookie:cookie}})).status,401);
    const request = { userId: me.id, amount: 1234, requestId: randomUUID() };
    assert.equal((await post(request, { Origin: "https://example.invalid" })).status, 403);
    assert.equal((await post(request, { Authorization: "" })).status, 401);
    assert.equal((await post({ ...request, amount: 0 })).status, 400);
    assert.equal((await post({ ...request, amount: Number.MAX_SAFE_INTEGER })).status, 400);
    const receipts = await Promise.all([post(request), post(request)]);
    for (const response of receipts) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ...request, name: me.name, balance: me.balance + request.amount });
    }
    assert.equal((await post({ ...request, amount: 5 })).status, 409);
    assert.equal((await player.call("sync")).me.balance, me.balance + request.amount);
    player.close();
    await service.stop();
    service = null;
    service = await boot(dir);
    assert.equal((await post(request)).status, 200);
    assert.equal((await fetch(history(),{headers:{Cookie:cookie}})).status,200);
    player = await connect(service.url, service.pk);
    const after = (await player.call("login", credentials)).me;
    assert.equal(after.balance, me.balance + request.amount);
    assert.equal(after.ledger.filter(row => row.kind === "ops-credit").length, 1);
    const wallet = await (await fetch(history() + "&category=wallet", {headers})).json();
    assert.deepEqual(wallet.events.map(row => [row.kind, row.amount]), [["ops-credit",1234],["welcome",10000]]);
    const adjust = (mode, amount) => ({...request, mode, amount, requestId:randomUUID()});
    const debit = adjust("debit", 34);
    assert.equal((await (await post(debit)).json()).balance, after.balance - 34);
    assert.equal((await post(adjust("debit", after.balance))).status, 400);
    const zero = adjust("set", 0);
    assert.equal((await (await post(zero)).json()).balance, 0);
    const set = adjust("set", 75);
    assert.equal((await (await post(set)).json()).delta, 75);
    assert.equal((await (await post(zero)).json()).balance, 0);
    assert.equal((await post({...debit, mode:"set"})).status, 409);
    assert.equal((await (await post(adjust("set",75))).json()).delta, 0);
    assert.equal((await player.call("sync")).me.balance, 75);
    const changes = await (await fetch(history() + "&category=wallet", {headers})).json();
    assert.deepEqual(changes.events.slice(0,4).map(e=>[e.kind,e.balance]),
      [["ops-set",75],["ops-set",75],["ops-set",0],["ops-debit",after.balance-34]]);
    const all = await (await fetch(history(), {headers})).json();
    assert.ok(all.events.some(row => row.kind === "login"));
    assert.doesNotMatch(JSON.stringify(all), /requestId|token|WalletTest01|salt|pw/);
    assert.equal((await fetch(history() + "&before=invalid", {headers})).status, 400);
    await player.call("delete");
    assert.equal((await fetch(history(), {headers})).status, 404);
    assert.equal((await fetch(history(), {headers:{Authorization:"Basic "+Buffer.from("ops:wrong").toString("base64")}})).status,401);
  } finally {
    player?.close();
    if (service) await service.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
