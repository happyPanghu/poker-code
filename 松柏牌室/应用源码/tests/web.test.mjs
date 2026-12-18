import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webHandler } from "../server/web.mjs";

async function listen(server) {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + server.address().port;
}

test("external game routes serve their files with the legacy marker and keep private routes protected", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "poker-web-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const previousData = process.env.POKER_DATA;
  const previousOrigin = process.env.OPS_ORIGIN;
  process.env.POKER_DATA = dir;
  t.after(() => {
    if (previousData === undefined) delete process.env.POKER_DATA; else process.env.POKER_DATA = previousData;
    if (previousOrigin === undefined) delete process.env.OPS_ORIGIN; else process.env.OPS_ORIGIN = previousOrigin;
  });

  const root = join(dir, "web");
  const releases = join(dir, "releases");
  await mkdir(join(root, "_expo/static/js"), { recursive: true });
  await mkdir(join(root, "assets/official"), { recursive: true });
  await mkdir(releases);
  await writeFile(join(dir, "web-maintenance"), "");
  await writeFile(join(root, "index.html"), "game");
  await writeFile(join(root, "_expo/static/js/entry.js"), "game script");
  await writeFile(join(root, "assets/official/home.html"), "homepage");
  await writeFile(join(releases, "admin.auth"), "admin:fixture");
  await writeFile(join(releases, "ops.sha256"), createHash("sha256").update("ops:fixture").digest());
  await writeFile(join(releases, "ios.json"), JSON.stringify({ sha256: "test-package" }));
  await writeFile(join(releases, "test-package.ipa"), "signed build");

  const app = createServer(webHandler(root, true));
  // Listen only on localhost while exercising the same branch as an external client.
  app.on("connection", socket => Object.defineProperty(socket, "remoteAddress", { value: "192.0.2.1" }));
  const origin = await listen(app);
  t.after(() => app[Symbol.asyncDispose]());
  const call = (path, options) => fetch(origin + path, options);
  const auth = name => ({ Authorization: "Basic " + Buffer.from(name === "ops" ? "test1234:test1234" : name + ":fixture").toString("base64") });

  await t.test("page, script, homepage and normal route errors", async () => {
    for (const [path, body] of [["/play", "game"], ["/play/?entry=ip", "game"],
      ["/_expo/static/js/entry.js", "game script"], ["/index", "homepage"], ["/index/", "homepage"]]) {
      const response = await call(path, { redirect: "manual" });
      assert.equal(response.status, 200, path);
      assert.equal(await response.text(), body, path);
    }
    const rootRes = await call("/", { redirect: "manual" });
    assert.equal(rootRes.status, 200);
    assert.match(await rootRes.text(), /<body><\/body>/);
    assert.equal((await call("/assets/missing.js")).status, 404);
    assert.equal((await call("/missing")).status, 404);
    assert.equal((await call("/play", { method: "POST" })).status, 405);
  });

  await t.test("authenticated downloads and ops access", async () => {
    for (const path of ["/ops/api/live", "/release/state", "/downloads/friends.ipa"]) {
      assert.equal((await call(path)).status, 401, path);
    }
    assert.equal((await call("/ops/api/live", { headers: { Authorization: "Basic " + Buffer.from("ops:fixture").toString("base64") } })).status, 401);
    assert.equal((await call("/downloads/friends.ipa", { headers: auth("ops") })).status, 401);
    const response = await call("/downloads/friends.ipa", { headers: auth("admin") });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "signed build");
  });

  await t.test("proxy preserves upstream responses and reports a broken connection as 502", async () => {
    const upstream = createServer((req, res) => {
      res.writeHead(503, { "Retry-After": "3" }).end(req.url);
    });
    process.env.OPS_ORIGIN = await listen(upstream);
    const path = "/ops/api/live?sample=123";
    const options = { headers: auth("ops") };
    try {
      const response = await call(path, options);
      assert.equal(response.status, 503); // Sent by the upstream, with its original headers and body.
      assert.equal(response.headers.get("Retry-After"), "3");
      assert.equal(await response.text(), path);
    } finally {
      await upstream[Symbol.asyncDispose]();
    }
    assert.equal((await call(path, options)).status, 502);
  });
});
