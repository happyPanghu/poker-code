import { randomBytes } from "node:crypto";
import {createRequire} from "node:module";
const serverRequire=createRequire(new URL("../server/package.json",import.meta.url));
export const WebSocket=serverRequire("ws");
const nacl=serverRequire("tweetnacl");

export async function connect(url, pin, tlsOptions) {
  const ws = new WebSocket(url, tlsOptions),
    keys = nacl.box.keyPair(),
    pk = Buffer.from(pin, "base64");
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const waiting = new Map();
  ws.on("close", () => {
    for (const p of waiting.values()) {
      clearTimeout(p.timer);
      p.reject(Error("disconnected"));
    }
    waiting.clear();
  });
  ws.on("message", (raw) => {
    const [n, c] = JSON.parse(raw);
    const clear = nacl.box.open(
      Buffer.from(c, "base64"),
      Buffer.from(n, "base64"),
      pk,
      keys.secretKey,
    );
    if (!clear) throw Error("unverified reply");
    const msg = JSON.parse(Buffer.from(clear).toString());
    const p = waiting.get(msg.id);
    if (msg.side !== "server" || !p) return;
    waiting.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(Error(msg.error));
    else p.resolve(msg.result);
  });
  let token = "";
  return {
    close: () => ws.close(),
    async call(op, args = {}, id = randomBytes(12).toString("hex")) {
      const nonce = randomBytes(24),
        msg = { side: "client", op, args, token, id, at: Date.now() };
      const frame = [
        keys.publicKey,
        nonce,
        nacl.box(Buffer.from(JSON.stringify(msg)), nonce, pk, keys.secretKey),
      ].map((b) => Buffer.from(b).toString("base64"));
      const answer = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(Error("timeout"));
        }, 6000);
        waiting.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify(frame));
      });
      if (answer.token) token = answer.token;
      return answer;
    },
  };
}
