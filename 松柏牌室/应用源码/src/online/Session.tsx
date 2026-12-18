import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, Platform } from "react-native";
import { request, events, disconnects, loginKey, loginStorage } from "./client";
import type { Profile } from "./types";
import type { Run } from "./ui";
import RechargeDialog, {type Currency} from "./RechargeDialog";
type Session = {
  recharge: (currency:Currency, minimum?:number)=>void;
  setActiveRoom: (roomId?: string) => void;
  me: Profile | null;
  run: Run;
  notice: (s: string) => void;
  message: string;
  offline: boolean;
  busy: boolean;
  restored: boolean;
  synced: boolean;
  restoringLabel: string;
  token: string;
};
const PROFILE_CACHE_KEY = "poker-profile-cache-v1";
function readWebTokenSync(): string {
  if (Platform.OS !== "web" || typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(loginKey) || window.sessionStorage.getItem(loginKey) || "";
  } catch {
    try {
      return window.sessionStorage.getItem(loginKey) || "";
    } catch {
      return "";
    }
  }
}
function readCachedProfileFor(tok: string): Profile | null {
  if (!tok || Platform.OS !== "web" || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; me?: Profile };
    if (parsed?.token === tok && parsed.me && typeof parsed.me === "object") {
      // 仅缓存个人信息/余额/生涯战绩，room 留空待实时 sync 确认，避免过期牌桌状态闪烁
      return { ...parsed.me, room: null };
    }
  } catch {
    // 忽略损坏缓存或隐身模式限制
  }
  return null;
}
function writeCachedProfile(tok: string, profile: Profile | null) {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  try {
    if (!tok || !profile) {
      window.localStorage.removeItem(PROFILE_CACHE_KEY);
    } else {
      window.localStorage.setItem(
        PROFILE_CACHE_KEY,
        JSON.stringify({ token: tok, me: { ...profile, room: null } }),
      );
    }
  } catch {
    // 忽略容量超限或隐身模式限制
  }
}
const Context = createContext<Session | null>(null);
export function useSession() {
  const v = useContext(Context);
  if (!v) throw Error("Missing session");
  return v;
}
const errors: Record<string, string> = {
  CONFIG: "请先启动房间服务，再启动客户端",
  NETWORK: "未连上房间服务，检查连接后重试",
  NAME_TAKEN: "账号已被使用",
  CREDENTIALS: "检查账号（2–20 字）与密码（8–80 位）",
  RECOVERY: "账号或一次性找回码不正确",
  LOGIN: "请重新登录",
  INPUT: "请检查输入",
  ROLE: "权限不足",
  STATE: "牌桌状态已改变",
  STALE: "行动已过期，正在同步",
  BALANCE: "金币余额不足",
  BEANS: "可用金豆不足",
  AI_CONFIG: "AI 陪练暂不可用，请选择免费程序陪练。本次未扣费。",
  MEMBERSHIP: "请先激活测试会员",
  ROOM: "你已离开此房间",
  BUYIN: "检查入桌金额及余额",
  NEED_TWO: "至少两位玩家准备后才能发牌",
  FULL: "座位已满",
  AMOUNT: "金额超出范围",
  RECIPIENT: "请检查玩家编号",
  LEAVE_FIRST: "先退出房间，再注销",
  RATE: "请求过于频繁",
  ALREADY_SEATED: "你已在其他房间",
  UNAVAILABLE: "房间或请求已失效",
  LIMIT: "已达次数上限",
  CONSENT: "请先确认房规",
  SERVICE: "请求未完成，请检查操作",
};
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState(() => {
    const tok = readWebTokenSync();
    return { token: tok, me: readCachedProfileFor(tok) };
  });
  const [token, setToken] = useState(initial.token),
    [me, setMe] = useState<Profile | null>(initial.me),
    [restored, setRestored] = useState(Platform.OS === "web"),
    [synced, setSynced] = useState(!initial.token),
    [message, setMessage] = useState(""),
    [offline, setOffline] = useState(false),
    [busy, setBusy] = useState(false);
  const [funding,setFunding] = useState<{currency:Currency; minimum:number} | null>(null);
  function recharge(currency:Currency, minimum=currency==="beans" ? 1 : 100) {
    setMessage("");
    setFunding({currency,minimum});
  }
  const lock = useRef(false),
    activeToken = useRef(initial.token),
    activeRoom = useRef<string | undefined>(undefined),
    epoch = useRef(0),
    applied = useRef(0),
    seq = useRef(0);
  const setActiveRoom = useCallback((roomId?: string) => {
    const next = roomId || undefined;
    if (activeRoom.current === next) return;
    activeRoom.current = next;
    if (activeToken.current) {
      for (const f of events) f();
    }
  }, []);
  const adoptToken = useCallback((next: string) => {
    if (activeToken.current === next) return;
    activeToken.current = next;
    epoch.current++;
    if (!next) {
      writeCachedProfile("", null);
      setMe(null);
      setSynced(true);
    } else {
      setMe(readCachedProfileFor(next));
      setSynced(false);
    }
    setFunding(null);
    setToken(next);
    setOffline(false);
  }, []);
  const forgetToken = useCallback(async (expected: string) => {
    if (activeToken.current !== expected) return;
    const replacement = await loginStorage.forget(expected);
    if (activeToken.current === expected) adoptToken(replacement || "");
  }, [adoptToken]);
  useEffect(() => {
    let live = true;
    const restore = () => loginStorage.read()
      .then((t) => {
        if (live) adoptToken(t || "");
      })
      .catch(() => {})
      .finally(() => {
        if (live) setRestored(true);
      });
    void restore();
    const changed = (event: StorageEvent) => {
      if (event.storageArea === window.localStorage && (event.key === loginKey || event.key === null)) void restore();
    };
    if (Platform.OS === "web") window.addEventListener("storage",changed);
    return () => {
      live = false;
      if (Platform.OS === "web") window.removeEventListener("storage",changed);
    };
  }, [adoptToken]);
  useEffect(() => {
    if (!token) return;
    let alive = true,
      pending = false,
      dirty = false;
    async function sync() {
      if (!alive || AppState.currentState === "background") return;
      if (pending) {
        dirty = true;
        return;
      }
      pending = true;
      const order = ++seq.current;
      try {
        const res = await request("sync", activeRoom.current ? { room: activeRoom.current } : {}, token);
        if (alive && activeToken.current === token && res.me && order >= applied.current) {
          applied.current = order;
          setMe(res.me);
          writeCachedProfile(token, res.me);
          setSynced(true);
          setOffline(false);
        }
      } catch (e) {
        if (alive && activeToken.current === token) {
          if ((e as Error).message === "LOGIN") {
            await forgetToken(token);
          } else {
            setOffline(true);
            setSynced(true);
          }
        }
      } finally {
        pending = false;
        if (dirty && alive) {
          dirty = false;
          void sync();
        }
      }
    }
    void sync();
    events.add(sync);
    const disconnected = () => setOffline(true);
    disconnects.add(disconnected);
    if (Platform.OS === "web") window.addEventListener("online",sync);
    const timer = setInterval(sync, 7000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void sync();
    });
    return () => {
      alive = false;
      events.delete(sync);
      disconnects.delete(disconnected);
      if (Platform.OS === "web") window.removeEventListener("online",sync);
      clearInterval(timer);
      sub.remove();
    };
  }, [token, forgetToken]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(""), 5500);
    return () => clearTimeout(id);
  }, [message]);
  async function run(op: string, args: Record<string, unknown> = {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    const current = epoch.current,
      order = ++seq.current;
    try {
      const v = await request(op, args, token);
      if (current !== epoch.current) return;
      if (v.token) {
        adoptToken(v.token);
        await loginStorage.save(v.token);
        if (activeToken.current !== v.token) return;
      }
      if (v.me && order >= applied.current) {
        applied.current = order;
        setMe(v.me);
        writeCachedProfile(activeToken.current, v.me);
        setSynced(true);
      }
      if (op === "logout" || op === "delete") {
        await forgetToken(token);
      }
      setOffline(false);
      return v;
    } catch (e) {
      if (current !== epoch.current) return;
      const code = (e as Error).message;
      if (code === "BEANS") {
        const roomCost = (args.botMode === "ai" && !me?.room?.aiBotsPaid ? 20 : 0)
          + (args.dealMode === "favored" && !me?.room?.dealPaid ? 50 : 0)
          + (args.autoRevealHoles && !me?.room?.autoRevealHolesPaid ? 10 : 0)
          + (args.autoRevealBoard && !me?.room?.autoRevealBoardPaid ? 10 : 0)
          + (args.gameMode === "brawl" ? 50 : 0);
        recharge("beans",["create","roomOptions"].includes(op) ? Math.max(1,roomCost-(me?.availableBeans ?? 0)) : 1);
      }
      if (code === "BALANCE" && op !== "approve") {
        const cost=Number(args.amount ?? args.buy ?? 100);
        recharge("coins",Math.max(100,cost-(me?.balance ?? 0)));
      }
      setMessage(code === "BALANCE" && op === "approve" ? "申请人的金币余额不足，请对方充值后再入座。" : errors[code] || errors.SERVICE);
      if (code === "LOGIN") {
        await forgetToken(token);
      }
      if (token) for (const f of events) f();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Context.Provider
      value={{
        me,
        run,
        recharge,
        setActiveRoom,
        notice: setMessage,
        message,
        offline,
        busy,
        restored,
        synced: !token || synced,
        restoringLabel: !restored || (token && !me) ? (offline ? "等待连接，恢复登录" : "正在恢复登录…") : "",
        token,
      }}
    >
      {children}
      {funding && me && <RechargeDialog key={me.id+funding.currency} currency={funding.currency}
        coinsBalance={me.balance} beansBalance={me.availableBeans ?? me.beans ?? 0} initial={funding.minimum}
        busy={busy} offline={offline} message={message} run={run} close={()=>{setFunding(null);setMessage("")}}
        done={(amount, targetCurrency)=>{setFunding(null);setMessage("已到账 "+amount+(targetCurrency==="beans"?" 金豆":" 金币"))}}/>}
    </Context.Provider>
  );
}
