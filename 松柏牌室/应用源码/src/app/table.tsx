import { inviteLink } from "../online/invites";
import { dealRuleText } from "../online/dealRule";
import React, { useEffect, useState } from "react";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { AccessibilityInfo, Animated, AppState, useWindowDimensions, Platform, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { Pressable } from "../online/HapticPressable";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { useSession } from "../online/Session";
import { Icon } from "../online/Shell";
import { Button, Copy, Choice, statusName } from "../online/ui";
import RoomScreen from "../online/RoomScreen";
import { PlayKey } from "../online/ActionDock";
import Svg, { Circle, Path } from "react-native-svg";
import Felt from "../online/Felt";
import { useOpeningDeal } from "../online/useOpeningDeal";
import TableRail from "../online/TableRail";
import { setAudioPrefs, type VoicePack } from "../online/actionSounds";
import { palette } from "../online/TableTheme";
import { webGlass } from "../online/GlassSurface";
import TableReport from "../online/TableReport";
import { usePlayerCards } from "../online/usePlayerCards";
import TopUpPanel from "../online/TopUpPanel";
import BuyInPanel from "../online/BuyInPanel";
import PlayerCard from "../online/PlayerCard";
import BrandLoading, { useAppSplashVisible } from "../online/BrandLoading";
import { serverNow, storage } from "../online/client";
import type { Room, Profile } from "../online/types";
type PanelName =
  | ""
  | "menu"
  | "leave"
  | "scores"
  | "history"
  | "inviteSettings"
  | "settings"
  | "result"
  | "seat"
  | "person"
  | "chips"
  | "invite";

function MenuIcon({
  kind,
  color,
  size = 18,
}: {
  kind: "chips" | "scores" | "invite" | "history" | "lobby" | "stand" | "leave";
  color: string;
  size?: number;
}) {
  if (kind === "chips") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
        <Path
          d="M12 8v8M8 12h8"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (kind === "scores") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M5 19V11M12 19V5M19 19V14"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (kind === "invite") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M15 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Circle cx={8.5} cy={7.5} r={3.5} stroke={color} strokeWidth={2} />
        <Path
          d="M19 8v6M16 11h6"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (kind === "history") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3.5 12a8.5 8.5 0 1 0 2.5-6.05L3.5 8.5"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M3.5 4v4.5H8"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M12 7.5v4.5l3 1.8"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (kind === "lobby") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z"
          stroke={color}
          strokeWidth={1.9}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (kind === "stand") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"
          stroke={color}
          strokeWidth={1.9}
          strokeLinejoin="round"
        />
        <Circle cx={12} cy={12} r={2.8} stroke={color} strokeWidth={1.9} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
function Scene({ r, me, initial }: { r: Room; me: Profile; initial?: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [ready,setReady] = useState(false);
  const splashVisible = useAppSplashVisible();
  const [skipEnterSplash] = useState(splashVisible);
  const [enterMinDone, setEnterMinDone] = useState(skipEnterSplash);
  const [enterHidden, setEnterHidden] = useState(skipEnterSplash);
  const [enterFade] = useState(() => new Animated.Value(skipEnterSplash ? 0 : 1));
  useEffect(() => {
    if (enterMinDone) return;
    const t = setTimeout(() => setEnterMinDone(true), 1150);
    return () => clearTimeout(t);
  }, [enterMinDone]);
  useEffect(() => {
    if (!ready || !enterMinDone || enterHidden) return;
    const anim = Animated.timing(enterFade, {
      toValue: 0,
      duration: 220,
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start(({ finished }) => {
      if (finished) setEnterHidden(true);
    });
    return () => anim.stop();
  }, [ready, enterMinDone, enterHidden, enterFade]);
  const [statusHeight, setStatusHeight] = useState(0);
  const wideRail = Platform.OS === "web" && width >= 820 && (typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)")?.matches);
  const { run, recharge, notice, message, offline, busy, token } = useSession();
  const playerCards = usePlayerCards(r, token);
  const [connectionWarning, setConnectionWarning] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      setConnectionWarning(false);
      if (offline && AppState.currentState !== "background") timer = setTimeout(() => setConnectionWarning(true), 2000);
    };
    schedule();
    const listener = AppState.addEventListener("change", schedule);
    return () => { clearTimeout(timer); listener.remove(); };
  }, [offline]);
  const [requestedPanel, show] = useState<PanelName>(
      initial === "settings" ? "settings" : "",
    ),
    [seat, choose] = useState(0),
    [person, select] = useState(""),
    [sfxOn, setSfxOn] = useState(true),
    [voicePack, setVoicePack] = useState<VoicePack>("female"),
    [systemReduce, reduce] = useState(false);
  useEffect(() => {
    let live = true;
    void storage.get("table-sfx").then((v) => {
      if (live) {
        const enabled = v !== "off";
        setSfxOn(enabled);
        setAudioPrefs({ sfx: enabled });
      }
    });
    void storage.get("table-voice").then((v) => {
      if (live) {
        const next: VoicePack =
          v === "male" || v === "off" || v === "female" ? v : "female";
        setVoicePack(next);
        setAudioPrefs({ voice: next });
      }
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (live) reduce(v);
    });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      reduce,
    );
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  const opening = useOpeningDeal(r, ready && enterHidden && !splashVisible, !systemReduce);
  const t = r.hand,
    member = r.members.find((p) => p.id === me.id)!,
    host = r.owner === me.id,
    eligible = r.members.filter((m) => !m.watching && !m.leaving && !m.offlineUntil && m.stack > 0).length,
    turn = ready && opening.phase === "ready" && !!t?.legal && ["playing", "closing"].includes(r.status),
    waiting = r.status === "waiting",
    selected = r.members.find((m) => m.id === person);
  const panel = requestedPanel;
  const rebuyUntil = member.rebuyUntil;
  const [clock, setClock] = useState(serverNow);
  useEffect(() => {
    if (!rebuyUntil && !member.offlineUntil && !r.deadline) return;
    const timer = setInterval(() => setClock(serverNow()), 250);
    return () => clearInterval(timer);
  }, [rebuyUntil, member.offlineUntil, r.deadline]);
  const turnSeconds = r.deadline ? Math.max(0, Math.ceil((r.deadline - clock) / 1000)) : null;
  const secondsLeft = Math.min(60, Math.max(0, Math.ceil(((rebuyUntil ?? 0) - clock) / 1000)));
  const handSeat = t && t.pos >= 0 && t.street !== "done" ? t.seats[t.pos] : null;
  const currentStack = handSeat?.stack ?? member.stack;
  const pending = member.pendingTopup ?? 0;
  const cmd = (op: string, args: Record<string, unknown> = {}) =>
    run(op, { room: r.id, version: r.version, number: r.number, ...args });
  const seats = r.seated ?? r.members.length;
  const minBuy = Math.max(400, r.options?.botBuyIn ?? 400);
  const firstEmptySeat = () => {
    for (let n = 0; n < r.capacity; n++) {
      if (!r.members.some((m, i) => !m.watching && (m.seatNo ?? i) === n)) return n;
    }
    return 0;
  };
  const openSeatBuyIn = (seatNo?: number) => {
    setLauncher("seat");
    choose(seatNo ?? firstEmptySeat());
    show("seat");
  };
  const [launcher, setLauncher] = useState<PanelName>(initial === "settings" ? "settings" : "");
  const drawerSide = panel === "scores" || launcher === "menu" ? "left" : "right";
  const toggleDrawer = (name: PanelName) => {
    if (panel && launcher === name) {
      show("");
      return;
    }
    setLauncher(name);
    openPanel(name);
  };
  const openPanel = (name: PanelName) => {
    show(name);
  };
  const copy = async () => {
    let copied = false;
    try {
      copied = await Clipboard.setStringAsync(inviteLink(r.code));
    } catch {
      // The browser may deny clipboard access.
    }
    notice(copied ? "邀请链接已复制，发给好友即可入桌" : "未能复制链接，房间邀请码：" + r.code);
  };
  const titles: Record<Exclude<PanelName, "">, string> = {
    menu: "牌桌菜单",
    leave: "离开房间",
    scores: "盈亏排行",
    history: "对局历史",
    settings: host ? "设置" : "AI 打法设置",
    inviteSettings: "牌桌邀请",
    result: "盈亏排行",
    seat: member.watching ? "入座带入" : "更换座位",
    person: "玩家资料",
    chips: "增加筹码",
    invite: "邀请好友",
  };
  return (
    <View nativeID="poker-table" style={{ flex: 1, backgroundColor: palette.arenaBg }}>
      <StatusBar barStyle="light-content" />
      {!!panel && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => show("")} />}
      <View style={[s.topWrap, { paddingTop: insets.top }]}>
        <View
          style={[
            s.top,
            {
              alignSelf: "center",
              width: "100%",
              maxWidth: wideRail ? 1345 : 1040,
            },
          ]}
        >
          {!!panel && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => show("")} />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={titles.menu}
            onPress={() => toggleDrawer("menu")}
            style={s.round}
          >
            <View style={{ gap: 3 }}>
              {[15, 17, 12].map((n) => (
                <View
                  key={n}
                  style={{
                    height: 1.8,
                    width: n,
                    backgroundColor: "#f4f8ff",
                    borderRadius: 1,
                  }}
                />
              ))}
            </View>
          </Pressable>
          <Text pointerEvents="none" numberOfLines={1} style={s.roomNumber}>
            {`房间号：${/^\d+$/.test(r.title) ? r.title : r.code}${r.number ? `　第${r.number}手` : ""}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={titles.history}
            onPress={() => toggleDrawer("history")}
            style={s.round}
          >
            <MenuIcon kind="history" color="#e6f0ff" size={20} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={titles.settings}
            onPress={() => toggleDrawer("settings")}
            style={s.round}
          >
            <Icon name="settings" color="#e6f0ff" size={18} />
          </Pressable>
        </View>
        {(r.dealMode==="favored" || r.pendingRoomOptions) && (
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color: palette.goldBright,
              backgroundColor: palette.arenaBar,
              fontSize: 11,
              paddingHorizontal: 12,
              paddingVertical: 4,
              alignSelf: "center",
              width: "100%",
              maxWidth: wideRail ? 1345 : 1040,
            }}
          >
            {dealRuleText(r)}
          </Text>
        )}
      </View>
      <SafeAreaView
        edges={["left", "right", "bottom"]}
        pointerEvents="box-none"
        style={{
          flex: 1,
          alignSelf: "center",
          width: "100%",
          maxWidth: wideRail ? 1345 : 1040,
        }}
      >
        <View style={{ flex: 1, flexDirection: wideRail ? (drawerSide === "left" ? "row-reverse" : "row") : "column" }}>
        <View style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" }}
          onLayout={({nativeEvent:{layout}}) => {
            if (layout.width > 0 && layout.height > 0) setReady(true);
          }}>
          <View nativeID="poker-felt" style={StyleSheet.absoluteFill}>
          <Felt
            statusHeight={statusHeight}
            room={r}
            opening={opening}
            onInvite={waiting && eligible < (r.startCount ?? 2) ? copy : undefined}
            me={me}
            motion={!systemReduce}
            onSeat={(n) => {
              setLauncher("seat");
              choose(n);
              show("seat");
            }}
            onPerson={(id) => {
              setLauncher("person");
              select(id);
              show("person");
            }}
          />
          </View>
          {!enterHidden && (
            <Animated.View
              pointerEvents={ready && enterMinDone ? "none" : "auto"}
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: palette.arenaBg,
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 15,
                  opacity: enterFade,
                },
              ]}
            >
              <BrandLoading dark label="正在进入牌桌…" sub={`房间 ${r.title}`} />
            </Animated.View>
          )}
          <View pointerEvents="box-none" onLayout={e=>setStatusHeight(e.nativeEvent.layout.height)} style={{position:"absolute",top:0,left:0,right:0}}>
          {connectionWarning && <Text style={s.banner}>连接中断，正在同步…</Text>}
          </View>
          <View nativeID="table-seat-actions" pointerEvents="box-none" style={{position:"absolute",bottom:4,left:90,right:12,alignItems:"stretch"}}>
          {member.offlineUntil && r.status !== "closing" ? (
            <View style={s.wait}><Text style={s.watch}>离线 · {Math.max(0, Math.min(120, Math.ceil((member.offlineUntil-clock)/1000)))} 秒后自动离席</Text>
              <PlayKey title="我回来了" disabled={busy || !!offline} onPress={() => void cmd("backAtTable")} />
            </View>
          ) : rebuyUntil && r.status !== "closing" ? (
            <View style={s.wait}>
              <Text style={s.watch}>筹码已清零 · {secondsLeft} 秒后移出房间</Text>
              <PlayKey
                title={me.balance ? "补充筹码" : "充值金币"}
                disabled={!secondsLeft || busy || !!offline}
                onPress={() => me.balance ? show("chips") : recharge("coins")}
              />
            </View>
          ) : r.status === "paused" ? (
            <View style={s.wait}>
              <Text style={s.watch}>牌桌已暂停</Text>
              {host && (
                <PlayKey title="恢复比赛" onPress={() => void cmd("resume")} />
              )}
            </View>
          ) : turn ? null : waiting ? (
            member.watching && (
              <View style={s.wait}>
                <Text style={s.watch}>
                  {seats >= r.capacity ? "座位已满，正在旁观" : "点击桌面空位 ＋ 入座"}
                </Text>
                {seats < r.capacity && (
                  <PlayKey
                    title="入座"
                    disabled={busy}
                    onPress={() => openSeatBuyIn()}
                  />
                )}
              </View>
            )
          ) : r.status === "playing" && t?.pos === -1 ? (
            <View style={s.wait}>
              {member.watching ? (
                <>
                  <Text style={s.watch}>
                    {seats >= r.capacity ? "座位已满，正在旁观" : "点击桌面空位 ＋ 入座"}
                  </Text>
                  {seats < r.capacity && (
                    <PlayKey
                      title="入座下一手"
                      disabled={busy}
                      onPress={() => openSeatBuyIn()}
                    />
                  )}
                </>
              ) : <Text style={s.watch}>已入座，下一手自动参加</Text>}
            </View>
          ) : (!t || t.actor < 0) ? <Text style={s.watch}>{statusName(r.status)}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`金豆余额 ${me.beans ?? 0}，点此充值金豆`}
            onPress={() => recharge("beans")}
            style={({ pressed }) => [
              {
                position: "absolute",
                left: 10,
                bottom: 6,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: "rgba(17, 33, 63, 0.78)",
                borderWidth: 1,
                borderColor: "rgba(255, 214, 107, 0.32)",
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path fill="#f4c75c" d="M20.8 4.1c3.1 3.1 1.1 9.8-3.1 14.1-4.1 4.1-10.5 5.1-13.5 1.8-3-3.4-1.9-8.2 2.6-9.5 2.7-.8 3.3-2 4.3-4.4 1.7-4.1 6.7-5 9.7-2z"/>
              <Path d="M6 17c6 1 7-4 10-8" stroke="#956219" strokeWidth={1.6} fill="none" strokeLinecap="round"/>
            </Svg>
            <Text style={{color:"#f4c75c",fontSize:13.5,fontWeight:"800",fontVariant:["tabular-nums"]}}>{me.beans ?? 0}</Text>
            <Text style={{color:"#ffd66b",fontSize:12,fontWeight:"800",marginLeft:1}}>+</Text>
          </Pressable>
          {!!message && !panel && (
            <View pointerEvents="none" style={s.toast}>
              <Text style={{ color: "white", textAlign: "center" }}>
                {message}
              </Text>
            </View>
          )}
        </View>
        {panel !== "" && (
          <TableRail
            history={panel === "history"}
            noScroll={panel === "menu" || panel === "settings"}
            variant={
              ["leave", "seat", "invite", "chips", "person"].includes(panel)
                ? "modal"
                : "drawer"
            }
            side={drawerSide}
            key={
              ["leave", "seat", "invite", "chips", "person"].includes(panel)
                ? "modal-" + panel
                : "drawer-" + drawerSide
            }
            wide={wideRail}
            motion={!systemReduce}
            title={titles[panel]}
            close={() => show("")}
            foot={
              turn ? (
                <Button
                  primary
                  title={
                    turnSeconds != null
                      ? `轮到你行动（剩余 ${turnSeconds}s）· 返回牌桌`
                      : "轮到你 · 返回牌桌"
                  }
                  press={() => show("")}
                />
              ) : undefined
            }
          >
            {!!message && panel !== "menu" && panel !== "settings" && (
              <Copy>{message}</Copy>
            )}
            {panel === "menu" && (
              <View style={{ flex: 1 }}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={{ flex: 1 }}
                  contentContainerStyle={s.menuBody}
                >
                  {!!message && <Copy>{message}</Copy>}
                  {/* 顶部高频双入口：增加筹码（左）+ 充值金豆（右） */}
                  <View style={s.topFundRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        member.watching
                          ? "充值金币"
                          : me.balance
                            ? "增加筹码"
                            : "充值金币"
                      }
                      onPress={() => {
                        if (member.watching || !me.balance) {
                          recharge("coins");
                        } else {
                          openPanel("chips");
                        }
                      }}
                      style={({ pressed }) => [
                        s.chipsHero,
                        pressed && { opacity: 0.88 },
                      ]}
                    >
                      <View style={s.chipsHeroTop}>
                        <View style={s.chipsHeroIcon}>
                          <MenuIcon kind="chips" color="#ffffff" size={18} />
                        </View>
                        <Text style={s.chipsHeroTitle}>
                          {member.watching
                            ? "充值金币"
                            : me.balance
                              ? "增加筹码"
                              : "充值金币"}
                        </Text>
                      </View>
                      <Text numberOfLines={1} style={s.chipsHeroSub}>
                        {member.watching
                          ? `钱包 ${me.balance.toLocaleString("zh-CN")} 金币`
                          : `桌上 ${currentStack.toLocaleString("zh-CN")} · 钱包 ${me.balance.toLocaleString("zh-CN")}`}
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="充值金豆"
                      onPress={() => recharge("beans")}
                      style={({ pressed }) => [
                        s.beansHero,
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <View style={s.chipsHeroTop}>
                        <View style={s.beansHeroIcon}>
                          <Svg width={16} height={16} viewBox="0 0 24 24">
                            <Path
                              fill="#e5a01d"
                              d="M20.8 4.1c3.1 3.1 1.1 9.8-3.1 14.1-4.1 4.1-10.5 5.1-13.5 1.8-3-3.4-1.9-8.2 2.6-9.5 2.7-.8 3.3-2 4.3-4.4 1.7-4.1 6.7-5 9.7-2z"
                            />
                            <Path
                              d="M6 17c6 1 7-4 10-8"
                              stroke="#8f5908"
                              strokeWidth={1.8}
                              fill="none"
                              strokeLinecap="round"
                            />
                          </Svg>
                        </View>
                        <Text style={s.beansHeroTitle}>充值金豆</Text>
                      </View>
                      <Text numberOfLines={1} style={s.beansHeroSub}>
                        余额 {(me.availableBeans ?? me.beans ?? 0).toLocaleString("zh-CN")} 豆
                      </Text>
                    </Pressable>
                  </View>

                  {/* 常用快捷 3 宫格：盈亏排行 / 邀请好友 / 站起围观（已去掉对局历史） */}
                  <View style={s.quickRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="盈亏排行"
                      onPress={() => openPanel("scores")}
                      style={({ pressed }) => [
                        s.quickTile,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <View style={s.quickTileIcon}>
                        <MenuIcon
                          kind="scores"
                          color={palette.brand}
                          size={19}
                        />
                      </View>
                      <Text style={s.quickTileText}>盈亏排行</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="邀请好友"
                      onPress={() => openPanel("invite")}
                      style={({ pressed }) => [
                        s.quickTile,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <View style={s.quickTileIcon}>
                        <MenuIcon
                          kind="invite"
                          color={palette.brand}
                          size={19}
                        />
                      </View>
                      <Text style={s.quickTileText}>邀请好友</Text>
                    </Pressable>
                    {member.watching ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="重新入座"
                        disabled={busy || seats >= r.capacity}
                        onPress={() => openSeatBuyIn()}
                        style={({ pressed }) => [
                          s.quickTile,
                          (busy || seats >= r.capacity || pressed) && {
                            opacity: 0.55,
                          },
                        ]}
                      >
                        <View style={s.quickTileIcon}>
                          <MenuIcon
                            kind="chips"
                            color={palette.brand}
                            size={19}
                          />
                        </View>
                        <Text style={s.quickTileText}>
                          {seats >= r.capacity ? "座位已满" : "重新入座"}
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="站起围观"
                        disabled={
                          busy ||
                          member.leaving ||
                          member.standAfter ||
                          !(waiting || r.status === "playing")
                        }
                        onPress={() =>
                          void cmd("stand").then((v) => {
                            if (v) show("");
                          })
                        }
                        style={({ pressed }) => [
                          s.quickTile,
                          (busy ||
                            member.leaving ||
                            member.standAfter ||
                            !(waiting || r.status === "playing") ||
                            pressed) && { opacity: 0.5 },
                        ]}
                      >
                        <View style={s.quickTileIcon}>
                          <MenuIcon
                            kind="stand"
                            color={palette.brand}
                            size={19}
                          />
                        </View>
                        <Text style={s.quickTileText}>
                          {member.standAfter ? "下局围观" : "站起围观"}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {/* 低频偏好设置：精简一行一项 */}
                  <Text style={s.menuSectionLabel}>牌桌偏好</Text>
                  <View style={s.menuSwitchCard}>
                    <Choice
                      value={sfxOn}
                      label="物理音效"
                      change={() => {
                        const next = !sfxOn;
                        setSfxOn(next);
                        setAudioPrefs({ sfx: next });
                        void storage.set("table-sfx", next ? "on" : "off");
                      }}
                    />
                    <View style={s.voiceRow}>
                      <Text style={s.voiceLabel}>中文播报</Text>
                      <View style={s.voiceSeg}>
                        {(
                          [
                            ["female", "女声"],
                            ["male", "男声"],
                            ["off", "关"],
                          ] as const
                        ).map(([key, label]) => {
                          const active = voicePack === key;
                          return (
                            <Pressable
                              key={key}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: active }}
                              onPress={() => {
                                setVoicePack(key);
                                setAudioPrefs({ voice: key });
                                void storage.set("table-voice", key);
                              }}
                              style={[s.voiceBtn, active && s.voiceBtnActive]}
                            >
                              <Text
                                style={[
                                  s.voiceBtnText,
                                  active && {
                                    color: palette.brand,
                                    fontWeight: "800",
                                  },
                                ]}
                              >
                                {label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </ScrollView>

                {/* 底部固定 Icon + 短文字双主操作栏：返回大厅 / 离开房间 */}
                <View style={s.menuBottomBar}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="返回大厅"
                    onPress={() => {
                      show("");
                      router.replace("/play");
                    }}
                    style={({ pressed }) => [
                      s.bottomAction,
                      s.bottomActionBrand,
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <MenuIcon kind="lobby" color={palette.brand} size={18} />
                    <Text
                      style={[s.bottomActionText, { color: palette.brand }]}
                    >
                      返回大厅
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={titles.leave}
                    disabled={busy || member.leaving}
                    onPress={() => show("leave")}
                    style={({ pressed }) => [
                      s.bottomAction,
                      s.bottomActionDanger,
                      (busy || member.leaving || pressed) && { opacity: 0.55 },
                    ]}
                  >
                    <MenuIcon kind="leave" color={palette.danger} size={18} />
                    <Text
                      style={[s.bottomActionText, { color: palette.danger }]}
                    >
                      {member.leaving ? "下局离开" : "离开房间"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
            {panel === "leave" && (
              <>
                <Copy>
                  {t && t.street !== "done" && t.pos >= 0 && !t.seats[t.pos]?.folded
                    ? "当前手牌尚未弃牌，将在本手结束后离开房间，剩余筹码退回钱包。你现在也可以返回大厅加入或创建其他房间。"
                    : "离开房间后将退出座位，剩余筹码立即退回钱包，可随时自由加入或创建任何房间。"}
                </Copy>
                <Button primary title="留在牌桌" press={() => show("")} />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || member.leaving}
                  onPress={() =>
                    void cmd("leave").then((v) => {
                      if (v) router.replace("/play");
                    })
                  }
                  style={({ pressed }) => [
                    s.leaveConfirmBtn,
                    (busy || member.leaving || pressed) && { opacity: 0.55 },
                  ]}
                >
                  <Text style={s.leaveConfirmText}>
                    {t && t.street !== "done" && t.pos >= 0 && !t.seats[t.pos]?.folded
                      ? "本手结束后离开"
                      : "确认离开房间"}
                  </Text>
                </Pressable>
              </>
            )}
            {(panel === "scores" || panel === "history" || panel === "result") && (
              <TableReport
                room={r}
                mode={panel === "history" ? "history" : "scores"}
              />
            )}
            {(panel === "inviteSettings" || panel === "settings") && (
              <RoomScreen
                key={panel}
                r={r}
                me={me}
                settings
                startInvites={panel === "inviteSettings"}
                run={run}
                notice={notice}
                onClose={() => show("")}
                onLeaveRoom={() => show("leave")}
              />
            )}
            {panel === "seat" && (
              member.watching ? (
                <BuyInPanel
                  key={`buyin-${seat}-${minBuy}-${r.heldStack ?? 0}-${r.refundedStack ?? 0}`}
                  seatNo={seat}
                  minimum={minBuy}
                  balance={me.balance}
                  heldStack={r.heldStack}
                  refundedStack={r.refundedStack}
                  inProgress={r.status === "playing"}
                  disabled={busy || offline || (!waiting && r.status !== "playing")}
                  recharge={(missing) => recharge("coins", missing)}
                  confirm={(amount) =>
                    void cmd("sit", { buy: amount, seat }).then((v) => {
                      if (v) show("");
                    })
                  }
                />
              ) : (
                <>
                  <Copy>换到 {seat + 1} 号座位，下一手自动参加。</Copy>
                  <Button
                    primary
                    disabled={busy || !waiting}
                    title="确认换座"
                    press={() =>
                      void cmd("seat", { seat }).then((v) => {
                        if (v) show("");
                      })
                    }
                  />
                </>
              )
            )}
            {panel === "person" && selected && (
              <>
                <PlayerCard key={selected.id} room={r} player={selected} cache={playerCards} />
                {selected.id === me.id && waiting && !member.watching && !member.leaving && seats < r.capacity && (
                  <View style={{ gap: 6 }}>
                    <Copy>更换座位</Copy>
                    {Array.from({ length: r.capacity }, (_, n) =>
                      r.members.some((m, i) => !m.watching && (m.seatNo ?? i) === n) ? null : (
                        <Button key={n} title={`换到 ${n + 1} 号座`} press={() => {
                          choose(n);
                          show("seat");
                        }} />
                      )
                    )}
                  </View>
                )}
                <Button title={titles.scores} press={() => show("scores")} />
              </>
            )}
            {panel === "chips" && (
              <TopUpPanel minimum={minBuy} balance={me.balance} stack={currentStack} pending={pending} deferred={!!handSeat}
                disabled={!["playing", "paused", "waiting"].includes(r.status) || (!waiting && !r.allowPendingTopup) || member.watching || !!member.leaving || !!member.standAfter || busy || !!offline}
                recharge={missing => recharge("coins", Math.max(100, missing))}
                confirm={amount => void cmd("topup", { amount }).then(result => { if (result) show(""); })}
              />
            )}
            {panel === "invite" && (
              <>
                <Copy>房间邀请码</Copy>
                <Text
                  selectable
                  style={{
                    color: palette.ink,
                    fontWeight: "800",
                    letterSpacing: 3,
                    fontSize: 25,
                  }}
                >
                  {r.code}
                </Text>
                <Button primary title="复制邀请链接" press={copy} />
                {(host || member.admin) && (
                  <Button
                    title="定向邀请与审批"
                    press={() => show("inviteSettings")}
                  />
                )}
              </>
            )}
          </TableRail>
        )}
        </View>
      </SafeAreaView>
    </View>
  );
}
export default function Table() {
  const { section, tableId } = useLocalSearchParams<{ section?: string; tableId?: string }>();
  const { me, restored, synced, token, offline, setActiveRoom } = useSession();
  const activeId = me?.room?.id;
  useEffect(() => {
    if (tableId) setActiveRoom(tableId);
  }, [tableId, setActiveRoom]);
  useEffect(() => {
    if (!tableId && activeId) router.setParams({ tableId: activeId });
  }, [activeId, tableId]);

  if (!restored || (!synced && token)) {
    return (
      <View style={{flex:1, alignItems:"center", justifyContent:"center", backgroundColor:palette.arenaBg}}>
        <BrandLoading
          dark
          label={offline ? "连接恢复后将自动回到牌桌" : "正在进入牌桌…"}
          sub={offline ? "正在重连服务器" : "ai好友桌"}
        />
      </View>
    );
  }

  const inTargetRoom = tableId
    ? (me?.myRooms ?? []).some((x) => x.id === tableId) || me?.room?.id === tableId
    : !!me?.room;

  if (tableId && inTargetRoom && me?.room?.id !== tableId) {
    return (
      <View style={{flex:1, alignItems:"center", justifyContent:"center", backgroundColor:palette.arenaBg}}>
        <BrandLoading dark label="正在切换牌桌…" sub="ai好友桌" />
      </View>
    );
  }

  if (!me?.room || (tableId && !inTargetRoom)) {
    const finalRoom = tableId ? me?.closedTables?.find((room) => room.id === tableId) : undefined;
    if (finalRoom) return (
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.canvas }}>
        <View style={{ flex: 1, width: "100%", maxWidth: 680, alignSelf: "center", padding: 16, gap: 12 }}>
          <Text style={{ color: palette.brand, fontSize: 13, fontWeight: "700" }}>牌局已结束 · 最终战绩 · 共 {finalRoom.number} 手</Text>
          <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 22, fontWeight: "800" }}>{finalRoom.title}</Text>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 4, backgroundColor: palette.surface, borderRadius: 14, borderWidth: 1, borderColor: palette.line }}>
            <TableReport key={finalRoom.id} room={{ ...finalRoom, version: finalRoom.number }} mode="final" />
          </ScrollView>
          <Button primary title="退出并返回大厅" press={() => router.replace("/play")} />
        </View>
      </SafeAreaView>
    );
    return <Redirect href="/play" />;
  }
  return <Scene key={me.room.id} r={me.room} me={me} initial={section} />;
}
const s = StyleSheet.create({
  topWrap: {
    width: "100%",
    backgroundColor: palette.arenaBar,
    borderBottomWidth: 1,
    borderBottomColor: palette.arenaLine,
    ...webGlass(true, 22),
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    paddingVertical: 6,
  },
  roomNumber: { flex: 1, color: palette.arenaMuted, fontSize: 12, fontWeight: "600" },
  round: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(210, 230, 255, 0.24)",
    alignItems: "center",
    justifyContent: "center",
    ...webGlass(true, 16),
  },
  watch: { color: "#e5efff", fontSize: 12, fontWeight: "600" },
  wait: {
    minHeight: 46,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.arenaBar,
  },
  toast: {
    position: "absolute",
    alignSelf: "center",
    bottom: 110,
    backgroundColor: "rgba(17, 33, 63, 0.94)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  banner: {
    padding: 5,
    textAlign: "center",
    backgroundColor: "#473219",
    color: "#fff2ce",
  },
  menuBody: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  topFundRow: { flexDirection: "row", gap: 8 },
  chipsHero: {
    flex: 1.35,
    gap: 8,
    backgroundColor: palette.brand,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  chipsHeroTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  chipsHeroIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  chipsHeroTitle: { fontSize: 15, fontWeight: "800", color: "#ffffff" },
  chipsHeroSub: {
    fontSize: 11.5,
    color: "#d6e5ff",
    fontVariant: ["tabular-nums"],
  },
  beansHero: {
    flex: 1,
    gap: 8,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#f0d394",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  beansHeroIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: palette.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  beansHeroTitle: { fontSize: 14.5, fontWeight: "800", color: palette.gold },
  beansHeroSub: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#9a6612",
    fontVariant: ["tabular-nums"],
  },
  quickRow: { flexDirection: "row", gap: 8 },
  quickTile: {
    flex: 1,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderRadius: 13,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  quickTileIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: palette.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTileText: { fontSize: 12.5, fontWeight: "700", color: palette.ink },
  menuSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.inkMuted,
    marginTop: 2,
    paddingHorizontal: 2,
  },
  menuSwitchCard: {
    backgroundColor: palette.surface,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 13,
    paddingVertical: 4,
  },
  menuBottomBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  bottomAction: {
    flex: 1,
    minHeight: 54,
    borderRadius: 12,
    backgroundColor: palette.canvas,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 4,
  },
  bottomActionBrand: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brandBorder,
  },
  bottomActionDanger: {
    backgroundColor: palette.dangerSoft,
    borderColor: "#f5c6c4",
  },
  bottomActionText: { fontSize: 12, fontWeight: "700", color: palette.ink },
  leaveConfirmBtn: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: palette.dangerSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  leaveConfirmText: { fontSize: 14, fontWeight: "700", color: palette.danger },
  voiceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 42,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    paddingVertical: 4,
  },
  voiceLabel: { fontSize: 14, color: palette.inkMuted },
  voiceSeg: {
    flexDirection: "row",
    backgroundColor: palette.subtle,
    borderRadius: 9,
    padding: 2,
    gap: 2,
  },
  voiceBtn: {
    minWidth: 44,
    height: 28,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  voiceBtnActive: { backgroundColor: palette.surface },
  voiceBtnText: { fontSize: 12, fontWeight: "600", color: palette.inkMuted },
});
