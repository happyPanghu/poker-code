import nacl from "tweetnacl";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytesAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createRoomSocket, type RoomConnection } from "./roomSocket";
import type { Result } from "./types";

export const storage = {
  get: (key: string) =>
    Platform.OS === "web"
      ? Promise.resolve(sessionStorage.getItem(key))
      : SecureStore.getItemAsync(key),
  set: (key: string, value: string) =>
    Platform.OS === "web"
      ? Promise.resolve(sessionStorage.setItem(key, value))
      : SecureStore.setItemAsync(key, value),
  remove: (key: string) =>
    Platform.OS === "web"
      ? Promise.resolve(sessionStorage.removeItem(key))
      : SecureStore.deleteItemAsync(key),
};
export const loginKey = "poker-token";
function readWebLogin() {
  const legacy = sessionStorage.getItem(loginKey);
  try {
    const saved = localStorage.getItem(loginKey);
    if (!saved && legacy) localStorage.setItem(loginKey,legacy);
    if (legacy) sessionStorage.removeItem(loginKey);
    return saved ?? legacy;
  } catch { return legacy; }
}
export const loginStorage = {
  async read() {
    return Platform.OS === "web" ? readWebLogin() : storage.get(loginKey);
  },
  async save(value: string) {
    if (Platform.OS !== "web") return storage.set(loginKey,value);
    try {
      localStorage.setItem(loginKey,value);
      sessionStorage.removeItem(loginKey);
    } catch { sessionStorage.setItem(loginKey,value); }
  },
  async forget(expected: string) {
    // Another tab may already have logged in while this request was in flight.
    if (Platform.OS === "web") {
      const saved = readWebLogin();
      if (saved !== expected) return saved;
      try { localStorage.removeItem(loginKey); } catch { /* Session-only browser. */ }
      sessionStorage.removeItem(loginKey);
    } else {
      await storage.remove(loginKey);
    }
    return null;
  },
};
type Channel = { ws: RoomConnection; keys: nacl.BoxKeyPair; remote: Uint8Array };
let serverClockOffset = 0;
export const serverNow = () => Date.now() + serverClockOffset;
type Pending = {
  measureClock: boolean;
  sentAt: number;
  resolve: (v: Result) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  socket: RoomConnection;
};
let opening: Promise<Channel> | null = null;
const waiting = new Map<string, Pending>();
export const events = new Set<() => void>();
export const disconnects = new Set<() => void>();
let generation = 0;
const configured = process.env.EXPO_PUBLIC_POKER_URL;
export const officialServer = configured === "wss://47.102.46.194/table";
export async function setEndpoint(url: string) {
  if (officialServer) throw Error("CONFIG");
  if (url) {
    const endpoint = new URL(url);
    if (
      endpoint.protocol !== "wss:" ||
      !endpoint.hostname ||
      endpoint.username ||
      endpoint.password ||
      endpoint.hash ||
      endpoint.search
    )
      throw Error("CONFIG");
    await storage.set("poker-endpoint", url);
  } else await storage.remove("poker-endpoint");
  generation++;
  const old = opening;
  opening = null;
  if (old) void old.then((c) => c.ws.close()).catch(() => {});
}
async function open(): Promise<Channel> {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false) throw Error("NETWORK");
  const current = ++generation;
  const url = officialServer ? configured : (await storage.get("poker-endpoint")) || configured;
  const pin = process.env.EXPO_PUBLIC_POKER_KEY;
  if (
    !url ||
    !pin ||
    !(/^wss:\/\//.test(url) || /^ws:\/\/127\.0\.0\.1:\d+\/table$/.test(url))
  )
    throw Error("CONFIG");
  const keys = nacl.box.keyPair.fromSecretKey(await getRandomBytesAsync(32));
  const remote = toByteArray(pin);
  return new Promise((resolve, reject) => {
    const ws = createRoomSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(Error("NETWORK"));
    }, 8000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve({ ws, keys, remote });
    };
    ws.onerror = () => {
      clearTimeout(timer);
      ws.close();
      reject(Error("NETWORK"));
    };
    ws.onclose = () => {
      clearTimeout(timer);
      if (generation === current) {
        opening = null;
        for (const listener of disconnects) listener();
      }
      reject(Error("NETWORK"));
      for (const [k, item] of waiting)
        if (item.socket === ws) {
          clearTimeout(item.timer);
          waiting.delete(k);
          item.reject(Error("NETWORK"));
        }
    };
    ws.onmessage = (event) => {
      try {
        const [nonce, body] = JSON.parse(String(event.data));
        const bytes = nacl.box.open(
          toByteArray(body),
          toByteArray(nonce),
          remote,
          keys.secretKey,
        );
        if (!bytes) throw Error();
        const msg = JSON.parse(new TextDecoder().decode(bytes));
        if (msg.side !== "server") throw Error();
        if (msg.change) {
          for (const listener of events) listener();
          return;
        }
        const p = waiting.get(msg.id);
        if (!p || p.socket !== ws) return;
        const received = Date.now();
        if (p.measureClock && Number.isFinite(msg.serverTime))
          serverClockOffset = msg.serverTime - (p.sentAt + received) / 2;
        waiting.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(Error(msg.error));
        else p.resolve(msg.result);
      } catch {
        ws.close();
      }
    };
  });
}
export async function request(
  op: string,
  args: Record<string, unknown>,
  token: string,
): Promise<Result> {
  const attempt = opening ??= open();
  let channel: Channel;
  try {
    channel = await attempt;
  } catch (error) {
    if (opening === attempt) opening = null;
    throw error;
  }
  const { ws, keys, remote } = channel;
  const nonce = await getRandomBytesAsync(24);
  const id = (op === "refill" || op === "refillBeans") && typeof args.rechargeId === "string" && /^[0-9a-f]{24}$/.test(args.rechargeId)
    ? args.rechargeId : Array.from(nonce.slice(0, 12), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const bytes = new TextEncoder().encode(
    JSON.stringify({ side: "client", op, args, id, at: serverNow(), token }),
  );
  const body = nacl.box(bytes, nonce, remote, keys.secretKey);
  const adviceRequest=op==="tableAdvice" || op==="warmAdvice";
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      if (!adviceRequest) {
        if (opening === attempt) opening = null;
        ws.close();
      }
      reject(Error("NETWORK"));
    }, 10000);
    waiting.set(id, { resolve, reject, timer, socket: ws, sentAt: Date.now(), measureClock:!adviceRequest });
    try {
      ws.send(
        JSON.stringify([
          fromByteArray(keys.publicKey),
          fromByteArray(nonce),
          fromByteArray(body),
        ]),
      );
    } catch {
      clearTimeout(timer);
      waiting.delete(id);
      if (opening === attempt) opening = null;
      ws.close();
      reject(Error("NETWORK"));
    }
  });
}
