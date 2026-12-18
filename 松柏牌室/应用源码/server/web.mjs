import { request } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

import { authenticate, releaseRoute } from "./releases.mjs";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

export function webHandler(directory, restrictDownloads = false, opsWallet, opsSessionKey, publicNotices) {
  const root = directory && resolve(directory);
  return async (req, res) => {
    if (!root) {
      res.writeHead(404).end();
      return;
    }
    try {
      const url = new URL(req.url, "http://localhost");
      const path = decodeURIComponent(url.pathname);
      const remote = req.socket.remoteAddress;
      const loopback = remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
      const ops = path === "/ops" || path.startsWith("/ops/");
      const download = path === "/downloads/friends.apk" || path === "/downloads/friends.ipa";
      if (ops && !await authenticate(req, res, "ops", opsSessionKey)) return;
      if (ops && opsWallet && await opsWallet(req, res, url)) return;
      if (download && restrictDownloads && !loopback && !await authenticate(req, res)) return;
      if (process.env.OPS_ORIGIN && ops) {
        if(!["GET","HEAD"].includes(req.method)){res.writeHead(405).end();return;}
        if(path==="/ops"){res.writeHead(308,{Location:"/ops/"}).end();return;}
        let timedOut = false;
        const upstream = request(new URL(process.env.OPS_ORIGIN), {
          method: req.method,
          path: url.pathname + url.search,
          headers: { "accept-encoding": req.headers["accept-encoding"] ?? "identity" },
          timeout: 6000,
        }, response => {
          res.writeHead(response.statusCode, response.headers);
          response.on("error", () => res.destroy());
          response.pipe(res);
        });
        upstream.on("timeout", () => {
          timedOut = true;
          upstream.destroy();
        });
        upstream.on("error", () => {
          if (res.headersSent) res.destroy();
          else res.writeHead(timedOut ? 504 : 502, { "Cache-Control": "no-store" }).end();
        });
        res.on("close", () => upstream.destroy());
        upstream.end();
        return;
      }
      if (await releaseRoute(req,res,path,root)) return;
      if (path === "/api/notices") {
        if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405).end(); return; }
        const payload = JSON.stringify({ notices: publicNotices ? publicNotices() : [], at: Date.now() });
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        if (req.method === "HEAD") res.end();
        else res.end(payload);
        return;
      }
      if (!["GET","HEAD"].includes(req.method)) { res.writeHead(405).end(); return; }
      if (/^\/(ios|android|pc)\/?$/.test(path)) {
        res.writeHead(302, { Location: path.startsWith("/android") ? "/downloads/friends.apk" : "/play" + url.search, "Cache-Control": "no-cache" }).end();
        return;
      }
      const blankRoot = path === "/" && !url.searchParams.has("code");
      if (blankRoot) {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
        });
        if (req.method === "HEAD") res.end();
        else res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title></title></head><body></body></html>');
        return;
      }
      const homepage = path === "/index" || path === "/index/";
      const asset = /^\/(assets\/|_expo\/static\/|favicon\.ico$|apple-touch-icon\.png$)/.test(path);
      const route =
        /^\/(?:|index\/?|index\.html|play\/?|rooms|records|lobby|profile|table|language|practice|training|join\/[a-fA-F0-9]{8}\/?|flow\/[a-z]+)$/.test(
          path,
        );
      const file = resolve(root, homepage ? "assets/official/home.html" : asset ? "." + path : "index.html");
      if ((!route && !asset) || !file.startsWith(root + sep)) {
        res.writeHead(404).end();
        return;
      }
      let info;
      try {
        info = await stat(file);
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      }
      if (!info?.isFile()) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
        "Cache-Control": asset ? "public, max-age=3600" : "no-cache",
        "X-Content-Type-Options": "nosniff",
      });
      if (req.method === "HEAD") res.end();
      else
        createReadStream(file)
          .on("error", () => res.destroy())
          .pipe(res);
    } catch (error) {
      if (res.headersSent) res.destroy();
      else res.writeHead(error instanceof URIError || error.code === "ERR_INVALID_URL" ? 400 : 500).end();
    }
  };
}
