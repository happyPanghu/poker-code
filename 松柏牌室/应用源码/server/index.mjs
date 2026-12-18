import { createServer as http } from "node:http";
import { createServer as https } from "node:https";
import { snapshot, roomMonitor, legacyRoomTimes, alias, dayOf } from "./ops-data.mjs";
import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { WebSocketServer } from "ws";
import nacl from "tweetnacl";
import { opsWalletHandler } from "./ops-wallet.mjs";
import { createNoticeStore } from "./notices.mjs";
import { createFeatureStore } from "./brawl/features.mjs";
import { createAdvisor, advisorKey } from "./advisor.mjs";
import { createAiBotScheduler } from "./ai-bots.mjs";
import { webHandler } from "./web.mjs";
import { execute, tick, profile, seedHundredPointRoom, needsSessionWrite } from "./game.mjs";

const defaultDir =
  process.platform === "win32" && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "PineTablePractice", "room-data")
    : ".local/practice";
const dir = resolve(process.env.POKER_DATA || defaultDir);
mkdirSync(dir, { recursive: true });
function secret(name) {
  const f = join(dir, name);
  if (!existsSync(f))
    writeFileSync(f, randomBytes(32), { flag: "wx", mode: 0o600 });
  return readFileSync(f);
}
const keys = nacl.box.keyPair.fromSecretKey(secret("transport.key"));
const storeKey = secret("database.key");
const pub = Buffer.from(keys.publicKey).toString("base64");
if (process.argv.includes("--public-key")) {
  console.log(pub);
  process.exit(0);
}
const tls = process.env.POKER_TLS_CERT && process.env.POKER_TLS_KEY;
const host = process.env.POKER_HOST || "127.0.0.1",
  port = Number(process.env.POKER_PORT || 4731);
if (!tls && !["127.0.0.1", "::1"].includes(host))
  throw Error("TLS required for LAN");
const store = process.env.POKER_MYSQL_CONFIG
  ? await (await import("./mysql-store.mjs")).openMysql(process.env.POKER_MYSQL_CONFIG,storeKey)
  : (await import("./sqlite-store.mjs")).openSqlite(dir,storeKey);
let state = store.initial;
const deepseekKey = advisorKey();
const advisor = createAdvisor(store.styleRows, deepseekKey);
const legacyTimes=legacyRoomTimes(state);
let pending = Promise.resolve();
function enqueue(task) {
  const result = pending.then(task);
  pending = result.catch(error => console.error("Room service:", error.code || error.message));
  return result;
}
const aiBots = createAiBotScheduler({
  getState: () => state,
  suggest: (context,end) => deepseekKey ? advisor.suggest(context,end) : Promise.reject(Error("AI_CONFIG")),
  commit: apply => enqueue(async () => {
    const result = await store.change(state,apply);
    state = result.state;
    if (result.answer) notify();
  }),
  onError: error => console.error("AI room action:",error.code || error.message),
});
let targetRooms=100, lastSlice=-1, bucket=0;
async function advance(now) {
  let selected;
  if(targetRooms>=500){
    const slot=Math.floor(now/1000), connected=onlineIds();
    selected=Object.values(state.rooms).filter(r=>r.status!=="closed" && (!r.testBatch ||
      (slot!==lastSlice && r.testOrdinal%5===bucket) || r.members.some(m=>connected.has(m.id)))).map(r=>r.id);
    if(slot!==lastSlice) bucket=(bucket+1)%5;
    lastSlice=slot;
  }
  const result = await store.change(state, s => tick(s,now,transferAfter,selected),true);
  state = result.state;
  if (result.answer) notify();
  aiBots.pump();
}
const transferAfter = Date.now() + 30000;
const clients = new Map(),
  used = new Map(),
  rates = new Map();
const onlineIds = () => new Set([...clients.values()].filter(c=>state.sessions[c.session]?.until>Date.now()).map(c=>c.uid));
let daily = {day:null, users:new Set(), peak:0, peakAt:null};
function observe(now) {
  const ids=onlineIds(), day=dayOf(now);
  if(day!==daily.day) daily={day,users:new Set(),peak:0,peakAt:now};
  for(const uid of ids) daily.users.add(alias(uid));
  if(ids.size>daily.peak){daily.peak=ids.size;daily.peakAt=now;}
  return ids;
}
if(process.env.OPS_FEED_PORT) http((req,res)=>{
  if(req.method!=="GET"){res.writeHead(405).end();return;}
  try{
    const match = /^\/rooms\/([0-9a-f]{12})$/.exec(req.url);
    if (match) {
      const monitor = roomMonitor(state, match[1], Date.now());
      res.writeHead(monitor ? 200 : 404, {"content-type": "application/json"}).end(JSON.stringify(monitor));
      return;
    }
    if (req.url !== "/snapshot") { res.writeHead(404).end(); return; }
    const now=Date.now(), data=snapshot(state,observe(now),now,legacyTimes);
    res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({...data,targetRooms,activity:{day:daily.day,users:[...daily.users],peak:daily.peak,peakAt:daily.peakAt}}));
  }catch{res.writeHead(500).end();}
}).listen(Number(process.env.OPS_FEED_PORT),"0.0.0.0");
const notices = createNoticeStore(dir);
const features = createFeatureStore(dir);
const opsWallet = opsWalletHandler(
  () => state,
  apply => enqueue(async () => {
    const result = await store.change(state, apply);
    state = result.state;
    notify();
    return result.answer;
  }),
  (...args) => enqueue(() => store.history(...args)),
  notices,
  () => notify(),
  features,
);
// Existing installations use this flag to restrict public downloads of signed builds.
const restrictDownloads = existsSync(join(dir, "web-maintenance"));
const handler = webHandler(
  process.env.POKER_WEB_DIR,
  restrictDownloads,
  opsWallet,
  secret("ops-session.key"),
  () => notices.activeFor(null),
);
const server = tls
  ? https(
      {
        cert: readFileSync(process.env.POKER_TLS_CERT),
        key: readFileSync(process.env.POKER_TLS_KEY),
      },
      handler,
    )
  : http(handler);
const ws = new WebSocketServer({
  server,
  path: "/table",
  maxPayload: 24576,
  perMessageDeflate: false,
});
function send(socket, pk, payload) {
  if (socket.readyState !== 1) return;
  const n = randomBytes(24),
    body = nacl.box(
      Buffer.from(
        JSON.stringify({ side: "server", serverTime: Date.now(), ...payload }),
      ),
      n,
      pk,
      keys.secretKey,
    );
  socket.send(
    JSON.stringify([
      n.toString("base64"),
      Buffer.from(body).toString("base64"),
    ]),
  );
}
function withNotices(me, now = Date.now()) {
  return me ? { ...me, notices: notices.activeFor(me.id, now), features: features.snapshot() } : me;
}
function notify(except) {
  const now = Date.now();
  for (const [socket, watch] of clients) {
    if (socket === except || !watch.uid) continue;
    const snapshot = JSON.stringify(withNotices(profile(state, state.users[watch.uid], watch.focusRoom), now));
    if (snapshot !== watch.snapshot) {
      watch.snapshot = snapshot;
      send(socket, watch.pk, { change: true });
    }
  }
}
function allow(key, limit) {
  const now = Date.now(),
    entry = rates.get(key);
  if (!entry || entry.until <= now) {
    rates.set(key, { n: 1, until: now + 60000 });
    return true;
  }
  return ++entry.n <= limit;
}
ws.on("connection", (socket, req) => {
  socket.lastPong=Date.now();
  socket.on("pong",()=>{socket.lastPong=Date.now();});
  const address = req.socket.remoteAddress;
  socket.on("error", () => socket.terminate());
  socket.on("close", () => clients.delete(socket));
  socket.on("message", (raw) => {
    let pk, cmd;
    try {
      if (!allow(address, 1500)) throw Error();
      const [key, nonce, cipher] = JSON.parse(raw.toString());
      pk = Buffer.from(key, "base64");
      const n = Buffer.from(nonce, "base64");
      const bytes = nacl.box.open(
        Buffer.from(cipher, "base64"),
        n,
        pk,
        keys.secretKey,
      );
      if (!bytes || used.has(key + nonce)) throw Error();
      cmd = JSON.parse(Buffer.from(bytes).toString());
      if (
        cmd.side !== "client" ||
        !Number.isFinite(cmd.at) ||
        Math.abs(Date.now() - cmd.at) > 90000 ||
        !/^[a-f0-9]{24}$/.test(cmd.id)
      )
        throw Error();
      used.set(key + nonce, Date.now());
    } catch {
      socket.close(1008);
      return;
    }
    const adviceEnd = Date.now() + 4400;
    enqueue(async () => {
    try {
      if (
        ["login", "register", "recover", "recoveryCode"].includes(cmd.op) &&
        !allow("auth" + address, 30)
      )
        throw Error("RATE");
      const stamp = Date.now();
      await advance(stamp);
      const reading = ["sync", "search", "preview", "roomReport", "playerCard", "finalScores", "reportQueue", "warmAdvice", "historyReview"].includes(
        cmd.op,
      );
      let answer;
      if (cmd.op==="tableAdvice" && !deepseekKey) throw Error("AI_CONFIG");
      const caps = { aiAvailable: !!deepseekKey, brawlEnabled: features.isEnabled("brawl") };
      if (reading && !needsSessionWrite(state,cmd.token,stamp)) answer = execute(state,cmd,stamp,caps);
      else {
        const result = await store.change(state,s => execute(s,cmd,stamp,caps));
        state = result.state;
        answer = result.answer;
      }
      if (cmd.op === "historyReview" && answer.reviewContext) {
        const ctx = answer.reviewContext;
        void advisor
          .reviewHand(ctx, Date.now() + 7500)
          .then(({ review, source }) =>
            enqueue(async () => {
              const committed = await store.change(state, (s) =>
                execute(
                  s,
                  {
                    ...cmd,
                    args: {
                      ...cmd.args,
                      commitReview: review,
                      reviewSource: source,
                    },
                  },
                  Date.now(),
                  { aiAvailable: !!deepseekKey },
                ),
              );
              state = committed.state;
              const finalAns = committed.answer.me
                ? {
                    ...committed.answer,
                    me: withNotices(committed.answer.me, Date.now()),
                  }
                : committed.answer;
              if (finalAns.me && socket.readyState === 1) {
                const prevFocus = clients.get(socket)?.focusRoom;
                const nextFocus = typeof cmd.args?.room === "string"
                  ? cmd.args.room
                  : finalAns.me.room?.id ?? prevFocus;
                clients.set(socket, {
                  pk,
                  uid: finalAns.me.id,
                  focusRoom: nextFocus,
                  session: createHash("sha256")
                    .update(String(finalAns.token ?? cmd.token))
                    .digest("hex"),
                  snapshot: JSON.stringify(finalAns.me),
                });
              }
              send(socket, pk, { id: cmd.id, result: finalAns });
              notify(socket);
            }),
          )
          .catch((error) =>
            send(socket, pk, {
              id: cmd.id,
              error: /^[A-Z_]+$/.test(error.message)
                ? error.message
                : "SERVICE",
            }),
          );
        return;
      }
      if (cmd.op==="warmAdvice" || cmd.op==="tableAdvice") {
        const context=answer.context;
        if(!context) throw Error("STALE");
        // Model latency must never hold the shared game/clock transaction queue.
        const warm=cmd.op==="warmAdvice";
        const end=Math.min(adviceEnd,cmd.args?.expires ?? adviceEnd);
        const response=warm ? advisor.prepare(context).then(()=>({
          ok:true, preparedHand:context.number, preparedTurn:context.turn,
        })) : advisor.suggest(context,end);
        void response.then(result=>{
          const room=state.rooms[context.room];
          if(!warm && (!room || room.number!==context.number || room.hand?.revision!==context.turn ||
            !["playing","closing"].includes(room.status) || room.deadline<=Date.now())) throw Error("STALE");
          send(socket,pk,{id:cmd.id,result});
        }).catch(error=>send(socket,pk,{id:cmd.id,error:error.message==="STALE"?"STALE":"SERVICE"}));
        if(!warm) notify();
        return;
      }
      if (answer.me) answer = { ...answer, me: withNotices(answer.me, stamp) };
      if (answer.me && socket.readyState === 1) {
        const prevFocus = clients.get(socket)?.focusRoom;
        const nextFocus = typeof cmd.args?.room === "string"
          ? cmd.args.room
          : answer.me.room?.id ?? prevFocus;
        clients.set(socket, {
          pk,
          uid: answer.me.id,
          focusRoom: nextFocus,
          session:createHash("sha256").update(String(answer.token??cmd.token)).digest("hex"),
          snapshot: JSON.stringify(answer.me),
        });
      }
      if (cmd.op === "logout" || cmd.op === "delete") clients.delete(socket);
      if(answer.me && process.env.OPS_FEED_PORT) observe(stamp);
      send(socket, pk, { id: cmd.id, result: answer });
      if (!reading) notify(socket);
    } catch (e) {
      send(socket, pk, {
        id: cmd.id,
        error: /^[A-Z_]+$/.test(e.message) ? e.message : "SERVICE",
      });
    }
    });
  });
});
setInterval(()=>{
  for(const socket of ws.clients){
    if(Date.now()-socket.lastPong>45000) socket.terminate();
    else if(socket.readyState===1) socket.ping();
  }
},15000).unref();
const batchFile = join(dir,"bot-test-batch.json");
if (existsSync(batchFile)) {
  const {batch,count=100}=JSON.parse(readFileSync(batchFile,"utf8"));
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(batch)) throw Error("Invalid bot test batch");
  if(!Number.isInteger(count)||count<1||count>1000) throw Error("Invalid room target");
  targetRooms=count;
  const present=new Set(Object.values(state.rooms).filter(r=>r.testBatch===batch).map(r=>r.testOrdinal));
  const missing=Array.from({length:count},(_,i)=>i+1).filter(n=>!present.has(n));
  async function seedNext() {
    const n=missing[0];
    if(!n)return;
    enqueue(async()=>{
      try{
        const result=await store.change(state,s=>seedHundredPointRoom(s,batch,n,Date.now()));
        state=result.state;
        missing.shift();
      }finally{if(missing.length)setTimeout(seedNext,50);}
    });
  }
  seedNext();
}
let clockQueued = false;
setInterval(() => {
  const now = Date.now();
  for (const [k, ts] of used) if (now - ts > 180000) used.delete(k);
  for (const [k, v] of rates) if (v.until <= now) rates.delete(k);
  if (!clockQueued) {
    clockQueued = true;
    enqueue(async () => { try { await advance(Date.now()); } finally { clockQueued = false; } });
  }
}, 1000).unref();
server.listen(port, host, () => {
  console.log(
    "Practice room listening on " +
      host +
      ":" +
      server.address().port +
      " | public key " +
      pub,
  );
  if (!process.env.POKER_NO_ENV)
    writeFileSync(
      ".env.local",
      "EXPO_PUBLIC_POKER_URL=" +
        (process.env.POKER_CLIENT_URL ||
          (tls ? "wss" : "ws") + "://" + host + ":" + port + "/table") +
        "\nEXPO_PUBLIC_POKER_KEY=" +
        pub +
        "\n",
    );
});
