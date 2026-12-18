import { useSession } from "./Session";
import React, { useState } from "react";
import { router } from "expo-router";
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "./HapticPressable";
import * as Haptics from "expo-haptics";
import Svg, { Path } from "react-native-svg";
import { Button, Choice, type Run } from "./ui";
import type { Profile, Room } from "./types";
import { serverNow } from "./client";
import {
  advicePresets,
  presetStyle,
  type AdvicePreset,
} from "../poker/adviceStyle";
import { CompactOptions, StepperOption } from "./RoomOptions";
import { TableTheme, palette } from "./TableTheme";

const SHORT_STYLE_NAMES: Record<string, string> = {
  balanced: "进退灵活",
  tightAggressive: "挑牌进攻",
  looseAggressive: "多打进攻",
  tightPassive: "挑牌谨慎",
  loosePassive: "多打跟注",
};

const DEAL_STRENGTH_OPTIONS = [
  { id: "light", name: "轻度", desc: "少出垃圾牌 · 贴近自然牌感" },
  { id: "medium", name: "中度", desc: "多出同花连张与高牌 · 不拉高 AA/KK" },
  { id: "strong", name: "强", desc: "大幅削减垃圾牌 · 翻后博弈更密" },
] as const;

const BUY_PRESETS = [1000, 2000, 5000, 10000] as const;

function pulseHaptic(medium = false) {
  if (Platform.OS === "web") {
    try {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.vibrate === "function"
      ) {
        navigator.vibrate(medium ? 20 : 10);
      }
    } catch {
      // Ignore unsupported browsers.
    }
    return;
  }
  void Haptics.impactAsync(
    medium
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light,
  ).catch(() => {});
}

function LeaveIcon({ color }: { color: string }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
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

function CheckIcon({ color }: { color: string }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 13l4 4L19 7"
        stroke={color}
        strokeWidth={2.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function PauseIcon({ color, paused }: { color: string; paused: boolean }) {
  return paused ? (
    <Svg width={15} height={15} viewBox="0 0 24 24" fill={color}>
      <Path d="M7 5l13 7-13 7V5z" />
    </Svg>
  ) : (
    <Svg width={15} height={15} viewBox="0 0 24 24" fill={color}>
      <Path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
    </Svg>
  );
}

function BeanIcon({ size = 13 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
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
  );
}

function BeanTag({ text }: { text: string }) {
  return (
    <View style={s.beanBadge}>
      <BeanIcon size={12} />
      <Text style={s.beanBadgeText}>{text}</Text>
    </View>
  );
}

function formatRemaining(expires: number): string {
  const mins = Math.max(0, Math.round((expires - serverNow()) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `剩 ${h}h ${m}m` : `剩 ${m}m`;
}

export default function RoomEditor({
  me,
  run,
  room,
  initialGameMode = "classic",
  onSaved,
  onCancel,
  onTogglePause,
  onLeaveRoom,
  leaveDisabled,
  leaveLabel,
  onCloseRoom,
  closeRoomLabel,
  onDissolveRoom,
  dissolveRoomLabel,
}: {
  me: Profile;
  run: Run;
  room?: Room;
  initialGameMode?: "classic" | "brawl";
  onSaved?: () => void;
  onCancel?: () => void;
  onTogglePause?: () => void;
  onLeaveRoom?: () => void;
  leaveDisabled?: boolean;
  leaveLabel?: string;
  onCloseRoom?: () => void;
  closeRoomLabel?: string;
  onDissolveRoom?: () => void;
  dissolveRoomLabel?: string;
}) {
  const initial = room?.pendingRoomOptions ?? room?.options;
  const title = room ? initial?.title ?? room.title : me.nextRoomTitle ?? "0001";
  const [editingBuy, setEditingBuy] = useState(false);

  const [buy, setBuy] = useState(String(initial?.botBuyIn ?? 10000));
  const [cap, setCap] = useState(initial?.capacity ?? room?.capacity ?? 9);
  const [seconds, setSeconds] = useState(
    initial?.seconds ?? room?.seconds ?? 15,
  );
  const [hours, setHours] = useState(initial?.hours ?? 2);
  const [hoursTouched, setHoursTouched] = useState(false);
  const [listed, setListed] = useState(initial?.listed ?? room?.listed ?? true);
  const [searchable, setSearchable] = useState(
    initial?.searchable ?? room?.searchable ?? true,
  );
  const [approval, setApproval] = useState(
    initial?.approval ?? room?.approval ?? false,
  );
  const [peek, setPeek] = useState(initial?.peek ?? room?.peek ?? false);
  const [bots, setBots] = useState(
    initial?.bots ?? room?.members.filter((m) => m.bot).length ?? 0,
  );
  const [watch, setWatch] = useState(false);
  const [startCount, setStartCount] = useState(
    initial?.startCount ?? room?.startCount ?? 2,
  );

  // 建房页折叠项
  const [robotOpen, setRobotOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [dealOpen, setDealOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // 桌内设置「更多规则」单行折叠（默认收起，保持首屏极简）
  const [moreOpen, setMoreOpen] = useState(false);

  const [botMode, setBotMode] = useState<"program" | "ai">(
    initial?.botMode ?? room?.botMode ?? "program",
  );
  const [botPreset, setBotPreset] = useState<AdvicePreset>(
    initial?.botStyle?.preset ?? room?.botStyle?.preset ?? "balanced",
  );
  const [dealMode, setDealMode] = useState<"standard" | "favored">(
    initial?.dealMode ?? room?.dealMode ?? "standard",
  );
  const [dealStrength, setDealStrength] = useState<
    "light" | "medium" | "strong"
  >(initial?.dealStrength ?? room?.dealStrength ?? "medium");
  const [autoRevealHoles, setAutoRevealHoles] = useState(
    initial?.autoRevealHoles ?? room?.autoRevealHoles ?? false,
  );
  const [autoRevealBoard, setAutoRevealBoard] = useState(
    initial?.autoRevealBoard ?? room?.autoRevealBoard ?? false,
  );

  const brawlEnabled = me.features?.brawl !== false;
  const [gameMode, setGameMode] = useState<"classic" | "brawl">(
    !room && brawlEnabled && initialGameMode === "brawl" ? "brawl" : "classic",
  );
  const effectiveGameMode: "classic" | "brawl" =
    room ? (room.gameMode ?? "classic") : brawlEnabled ? gameMode : "classic";

  const { busy, offline, recharge, setActiveRoom } = useSession();
  const amount = Number(buy);
  const aiCost = bots > 0 && botMode === "ai" && !room?.aiBotsPaid ? 20 : 0;
  const dealCost = dealMode === "favored" && !room?.dealPaid ? 50 : 0;
  const holesCost = autoRevealHoles && !room?.autoRevealHolesPaid ? 10 : 0;
  const boardCost = autoRevealBoard && !room?.autoRevealBoardPaid ? 10 : 0;
  const brawlCost = !room && effectiveGameMode === "brawl" ? 50 : 0;
  const cost = aiCost + dealCost + holesCost + boardCost + brawlCost;
  const validAmount =
    /^\d+$/.test(buy) &&
    Number.isSafeInteger(amount) &&
    amount >= 400 &&
    amount <= 10000;
  const availBeans = me.availableBeans ?? me.beans ?? 0;
  const missingBeans = Math.max(0, cost - availBeans);
  const missingCoins = room || watch ? 0 : Math.max(0, amount - me.balance);
  const humanSeats = room
    ? room.members.filter((m) => !m.bot && !m.watching).length
    : watch
      ? 0
      : 1;
  const maxBots = Math.max(0, cap - humanSeats);
  const invalid =
    !validAmount || bots > maxBots || (!room && watch && bots === 1);

  function changeCapacity(value: number) {
    pulseHaptic();
    setCap(value);
    setStartCount(Math.min(startCount, value));
    setBots(Math.min(bots, Math.max(0, value - humanSeats)));
  }

  const presetLabel =
    advicePresets.find((p) => p.id === botPreset)?.name ?? "均衡";
  const robotSummary = bots
    ? `${bots} 位 · ${botMode === "ai" ? `AI（${presetLabel}）` : "程序免费"}`
    : "未添加";
  const visibilitySummary =
    listed && searchable
      ? "公开可搜"
      : listed
        ? "大厅可见"
        : searchable
          ? "仅可搜索"
          : "仅邀请";
  const rulesSummary = `${cap === 9 ? "最多 9 人" : `${cap} 座`} · ${visibilitySummary}`;
  const dealSummary =
    dealMode === "favored"
      ? `优质起手牌 · ${
          { light: "轻度", medium: "中度", strong: "强" }[dealStrength]
        }`
      : "正常随机 · 免费";
  const moreSummary = `带入 ${validAmount ? amount.toLocaleString("zh-CN") : "—"} · ${visibilitySummary}`;
  const advancedSummary =
    autoRevealHoles && autoRevealBoard
      ? "全亮手牌 + 剩余公牌"
      : autoRevealHoles
        ? "局末全亮手牌"
        : autoRevealBoard
          ? "局末亮剩余公牌"
          : "未开启";

  const feeParts = [
    brawlCost ? "大乱斗 50" : "",
    aiCost ? "AI 20" : "",
    dealCost ? "出牌 50" : "",
    holesCost ? "亮手牌 10" : "",
    boardCost ? "亮公牌 10" : "",
  ].filter(Boolean);

  function submit() {
    if (missingBeans) {
      recharge("beans", missingBeans);
      return;
    }
    if (missingCoins) {
      recharge("coins", missingCoins);
      return;
    }
    pulseHaptic(true);
    const payload: Record<string, unknown> = {
      ...(room
        ? { room: room.id }
        : { autoTitle: true, buy: amount, watch, gameMode: effectiveGameMode }),
      title,
      botBuyIn: amount,
      capacity: cap,
      bots,
      botMode: bots ? botMode : "program",
      botStyle:
        botPreset === (initial?.botStyle ?? room?.botStyle)?.preset
          ? initial?.botStyle ?? room?.botStyle ?? presetStyle(botPreset)
          : presetStyle(botPreset),
      startCount,
      seconds,
      searchable,
      listed,
      approval,
      peek,
      dealMode,
      dealStrength,
      autoRevealHoles,
      autoRevealBoard,
    };
    if (!room || hoursTouched) payload.hours = hours;
    void run(room ? "roomOptions" : "create", payload).then((result) => {
      if (!result) return;
      if (!room) {
        const createdId = result.me?.room?.id;
        if (createdId) setActiveRoom(createdId);
        router.replace({
          pathname: "/table",
          params: createdId ? { tableId: createdId } : undefined,
        });
      }
      onSaved?.();
    });
  }

  const saveLabel = busy
    ? "正在保存…"
    : missingBeans
      ? `补充 ${missingBeans} 金豆`
      : "保存设置" + (cost ? ` · ${cost} 豆` : "");

  const createLabel = busy
    ? "正在创建…"
    : missingBeans
      ? `补充 ${missingBeans} 金豆`
      : missingCoins
        ? `补充 ${missingCoins.toLocaleString("zh-CN")} 金币`
        : "创建房间" + (cost ? ` · ${cost} 金豆` : "");

  // 共用：AI 风格选择区块
  const aiPresetBlock = (
    <>
      <Text style={s.subTitle}>常规风格（本房全部 AI 共用）</Text>
      <View style={s.presets}>
        {advicePresets
          .filter((p) => !p.player)
          .map((p) => {
            const active = botPreset === p.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                accessibilityLabel={"机器人风格：" + p.name}
                accessibilityState={{ checked: active }}
                onPress={() => {
                  pulseHaptic();
                  setBotPreset(p.id);
                }}
                style={[s.preset, active && s.choiceSelected]}
              >
                <Text style={s.presetName}>{p.name}</Text>
                <Text style={s.presetDesc}>
                  {SHORT_STYLE_NAMES[p.id] ?? p.short}
                </Text>
              </Pressable>
            );
          })}
      </View>
      <Text style={[s.subTitle, { color: palette.gold }]}>
        牌手参考（仅作风格参考）
      </Text>
      <View style={s.presets}>
        {advicePresets
          .filter((p) => p.player)
          .map((p) => {
            const active = botPreset === p.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                accessibilityLabel={"机器人风格：" + p.name}
                accessibilityState={{ checked: active }}
                onPress={() => {
                  pulseHaptic();
                  setBotPreset(p.id);
                }}
                style={[s.preset, active && s.choiceSelected]}
              >
                <Text style={s.presetName}>{p.name}</Text>
                <Text style={s.presetDesc}>{p.short}</Text>
              </Pressable>
            );
          })}
      </View>
      <Text style={s.hint}>
        每房间仅收一次 20 金豆；AI 暂时不可用时自动由程序兜底。
      </Text>
    </>
  );

  // =========================================================================
  // 方案 A+：桌内房主控台（左图极简首屏 + 1 行折叠收拢全量功能 + 固定双主底栏）
  // =========================================================================
  if (room) {
    const canPause = room.status === "playing" || room.status === "paused";
    const isPaused = room.status === "paused";
    return (
      <TableTheme.Provider value={false}>
        <View style={{ flex: 1 }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={s.liveScroll}
          >
            <View style={s.form}>
              {/* 1. 最上方：最少几人开局（默认 2 人） */}
              <View style={s.card}>
                <StepperOption
                  label="最少开局人数"
                  value={startCount}
                  min={2}
                  max={cap}
                  format={(n) => `${n} 人`}
                  change={(n) => {
                    pulseHaptic();
                    setStartCount(n);
                  }}
                />
              </View>

              {/* 2. 同等重要：行动时间 & 房间续期 */}
              <View style={s.card}>
                <CompactOptions
                  label="行动时间"
                  value={seconds}
                  values={[15, 20, 30]}
                  format={(n) => n + "s"}
                  change={(v) => {
                    pulseHaptic();
                    setSeconds(v);
                  }}
                />
                <View style={s.divider} />
                <CompactOptions
                  label={`房间续期（${formatRemaining(room.expires)}）`}
                  value={hoursTouched ? hours : -1}
                  values={[1, 2, 4]}
                  format={(n) => `+${n}h`}
                  change={(v) => {
                    pulseHaptic();
                    setHours(v);
                    setHoursTouched(true);
                  }}
                />
              </View>

              {/* 增值服务 1（同级独立）：添加机器人 */}
              <View style={[s.card, robotOpen && s.cardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="添加机器人"
                  accessibilityState={{ expanded: robotOpen }}
                  onPress={() => setRobotOpen(!robotOpen)}
                  style={s.disclosure}
                >
                  <View style={s.headingGroup}>
                    <Text style={s.heading}>添加机器人</Text>
                    <BeanTag text={room.aiBotsPaid ? "AI 已解锁" : "AI 20豆"} />
                  </View>
                  <Text numberOfLines={1} style={s.summary}>
                    {robotSummary} {robotOpen ? "▴" : "▾"}
                  </Text>
                </Pressable>
                {robotOpen && (
                  <View style={s.details}>
                    <View style={s.twoChoice}>
                      {(["program", "ai"] as const).map((kind) => {
                        const active = botMode === kind;
                        return (
                          <Pressable
                            key={kind}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                            onPress={() => {
                              pulseHaptic();
                              setBotMode(kind);
                              if (!bots && maxBots) setBots(1);
                            }}
                            style={[s.choiceBox, active && s.choiceSelected]}
                          >
                            <Text style={s.choiceTitle}>
                              {kind === "ai" ? "AI 陪练" : "程序陪练"}
                            </Text>
                            <View style={s.costRow}>
                              {kind === "ai" && <BeanIcon size={12} />}
                              <Text style={kind === "ai" ? s.bean : s.free}>
                                {kind === "ai"
                                  ? room.aiBotsPaid
                                    ? "已解锁 · 免费"
                                    : "20 金豆 / 房"
                                  : "免费"}
                              </Text>
                            </View>
                            <Text style={s.hint}>
                              {kind === "ai" ? "含全房 AI · 可选风格" : "规则自动打牌"}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <StepperOption
                      label="机器人数量"
                      value={bots}
                      min={0}
                      max={maxBots}
                      format={(n) => `${n} 位`}
                      change={(n) => {
                        pulseHaptic();
                        setBots(n);
                      }}
                    />
                    {botMode === "ai" && aiPresetBlock}
                  </View>
                )}
              </View>

              {/* 增值服务 2（同级独立）：发牌偏好 */}
              <View style={[s.card, dealOpen && s.cardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="发牌偏好"
                  accessibilityState={{ expanded: dealOpen }}
                  onPress={() => setDealOpen(!dealOpen)}
                  style={s.disclosure}
                >
                  <View style={s.headingGroup}>
                    <Text style={s.heading}>发牌偏好</Text>
                    <BeanTag text={room.dealPaid ? "已解锁" : "50豆"} />
                  </View>
                  <Text numberOfLines={1} style={s.summary}>
                    {dealSummary} {dealOpen ? "▴" : "▾"}
                  </Text>
                </Pressable>
                {dealOpen && (
                  <View style={s.details}>
                    <View style={s.twoChoice}>
                      {(["standard", "favored"] as const).map((kind) => {
                        const active = dealMode === kind;
                        return (
                          <Pressable
                            key={kind}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                            onPress={() => {
                              pulseHaptic();
                              setDealMode(kind);
                            }}
                            style={[s.choiceBox, active && s.choiceSelected]}
                          >
                            <Text style={s.choiceTitle}>
                              {kind === "standard" ? "正常随机" : "优质起手牌"}
                            </Text>
                            <View style={s.costRow}>
                              {kind === "favored" && <BeanIcon size={12} />}
                              <Text style={kind === "standard" ? s.free : s.bean}>
                                {kind === "standard"
                                  ? "免费"
                                  : room.dealPaid
                                    ? "已解锁 · 免费"
                                    : "50 金豆 / 房"}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                    {dealMode === "favored" && (
                      <>
                        <Text style={s.hint}>
                          提升全桌拿到对子、大牌与同花连张的概率，节奏更刺激（全桌同概率，2–4 人局生效，5 人起自动标准随机）。
                        </Text>
                        <Text style={s.subTitle}>偏好强度（点击选择）</Text>
                        <View style={s.strengthGrid}>
                          {DEAL_STRENGTH_OPTIONS.map((opt) => {
                            const active = dealStrength === opt.id;
                            return (
                              <Pressable
                                key={opt.id}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: active }}
                                onPress={() => {
                                  pulseHaptic();
                                  setDealStrength(opt.id);
                                }}
                                style={[
                                  s.strengthBox,
                                  active && s.choiceSelected,
                                ]}
                              >
                                <Text
                                  style={[
                                    s.strengthName,
                                    active && { color: palette.brand },
                                  ]}
                                >
                                  {opt.name}
                                </Text>
                                <Text style={s.strengthDesc}>{opt.desc}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <Text style={s.hint}>
                          每房首次开启收 50 金豆，之后可免费调整，不保证单人胜率。
                        </Text>
                      </>
                    )}
                  </View>
                )}
              </View>

              {/* 增值服务 3（同级独立）：局末高级开关（2 个独立 50 豆开关） */}
              <View style={[s.card, advancedOpen && s.cardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="局末亮牌高级开关"
                  accessibilityState={{ expanded: advancedOpen }}
                  onPress={() => setAdvancedOpen(!advancedOpen)}
                  style={s.disclosure}
                >
                  <View style={s.headingGroup}>
                    <Text style={s.heading}>局末亮牌开关</Text>
                    <BeanTag
                      text={
                        room.autoRevealHolesPaid && room.autoRevealBoardPaid
                          ? "已解锁"
                          : "10豆/项"
                      }
                    />
                  </View>
                  <Text numberOfLines={1} style={s.summary}>
                    {advancedSummary} {advancedOpen ? "▴" : "▾"}
                  </Text>
                </Pressable>
                {advancedOpen && (
                  <View style={s.details}>
                    <Choice
                      value={autoRevealHoles}
                      label={`局末默认看所有人牌 · ${room.autoRevealHolesPaid ? "已解锁免费" : "10 金豆/房"}`}
                      change={() => {
                        pulseHaptic();
                        setAutoRevealHoles(!autoRevealHoles);
                      }}
                    />
                    <Text style={s.hint}>
                      开启后，每局结束自动为全桌公开所有参局玩家底牌，所有人免豆查看。
                    </Text>
                    <View style={s.divider} />
                    <Choice
                      value={autoRevealBoard}
                      label={`局末默认看剩余公牌 · ${room.autoRevealBoardPaid ? "已解锁免费" : "10 金豆/房"}`}
                      change={() => {
                        pulseHaptic();
                        setAutoRevealBoard(!autoRevealBoard);
                      }}
                    />
                    <Text style={s.hint}>
                      开启后，每局未打到河牌结束时自动亮出剩余未发公共牌，所有人免豆查看。
                    </Text>
                  </View>
                )}
              </View>

              {/* 同级独立：更多规则（低频基础配置） */}
              <View style={[s.card, moreOpen && s.cardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="更多规则"
                  accessibilityState={{ expanded: moreOpen }}
                  onPress={() => setMoreOpen(!moreOpen)}
                  style={s.disclosure}
                >
                  <Text style={s.heading}>更多规则</Text>
                  <Text numberOfLines={1} style={s.summary}>
                    {moreSummary} {moreOpen ? "▴" : "▾"}
                  </Text>
                </Pressable>
                {moreOpen && (
                  <View style={s.details}>
                    <View style={s.line}>
                      <Text style={s.subTitle}>最低入桌筹码（400–10,000）</Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setEditingBuy(!editingBuy)}
                      >
                        <Text style={s.free}>
                          {editingBuy ? "收起输入" : "自定义"}
                        </Text>
                      </Pressable>
                    </View>
                    {editingBuy ? (
                      <View style={s.inlineEditBox}>
                        <TextInput
                          accessibilityLabel="最低入桌筹码（400–10000）"
                          value={buy}
                          onChangeText={setBuy}
                          onBlur={() => setEditingBuy(false)}
                          onSubmitEditing={() => setEditingBuy(false)}
                          autoFocus
                          keyboardType="number-pad"
                          style={[s.inlineInput, { fontSize: 18, fontWeight: "800" }]}
                          placeholder="400–10000"
                          placeholderTextColor={palette.inkMuted}
                        />
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            pulseHaptic();
                            setEditingBuy(false);
                          }}
                          style={s.inlineDone}
                        >
                          <Text style={s.inlineDoneText}>确定</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={s.quickGrid}>
                        {BUY_PRESETS.map((val) => {
                          const active = validAmount && amount === val;
                          return (
                            <Pressable
                              key={val}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: active }}
                              onPress={() => {
                                pulseHaptic();
                                setBuy(String(val));
                              }}
                              style={[s.quickPill, active && s.quickPillActive]}
                            >
                              <Text
                                style={[
                                  s.quickPillText,
                                  active && s.quickPillTextActive,
                                ]}
                              >
                                {val.toLocaleString("zh-CN")}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                    {!validAmount && (
                      <Text style={s.heroError}>请输入 400–10000 的整数筹码。</Text>
                    )}

                    <View style={s.divider} />

                    <StepperOption
                      label="座位上限"
                      value={cap}
                      min={Math.max(2, humanSeats)}
                      max={9}
                      format={(n) => (n === 9 ? "不限(9)" : `${n} 座`)}
                      change={changeCapacity}
                    />
                    <View style={s.divider} />
                    <Choice
                      value={listed}
                      label="展示在大厅"
                      change={() => {
                        pulseHaptic();
                        setListed(!listed);
                      }}
                    />
                    <Choice
                      value={searchable}
                      label="允许按房名搜索"
                      change={() => {
                        pulseHaptic();
                        setSearchable(!searchable);
                      }}
                    />
                    <Choice
                      value={approval}
                      label="加入须审批"
                      change={() => {
                        pulseHaptic();
                        setApproval(!approval);
                      }}
                    />
                    <Choice
                      value={peek}
                      label="允许局后征求亮牌 · 1 金豆/次"
                      change={() => {
                        pulseHaptic();
                        setPeek(!peek);
                      }}
                    />
                  </View>
                )}
              </View>

              {/* 只读房号与盲注摘要条 */}
              <View style={s.metaStrip}>
                <Text style={s.metaStripText}>房间 {title} · 盲注 10/20</Text>
                <Text style={s.metaStripText}>
                  最低带入 {validAmount ? amount.toLocaleString("zh-CN") : "—"}
                </Text>
              </View>

              {/* 房主结束控制：区分「关闭房间（打完结算）」与「解散房间（立即清空）」 */}
              {(onCloseRoom || onDissolveRoom) && (
                <View style={s.hostEndCard}>
                  {onCloseRoom && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        pulseHaptic();
                        onCloseRoom();
                      }}
                      style={({ pressed }) => [
                        s.hostEndBtn,
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <Text style={s.hostCloseTitle}>
                        {closeRoomLabel || "关闭房间"}
                      </Text>
                      <Text style={s.hostEndSub}>
                        本局打完即结束，展示战绩后自由退出
                      </Text>
                    </Pressable>
                  )}
                  {onCloseRoom && onDissolveRoom && <View style={s.divider} />}
                  {onDissolveRoom && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        pulseHaptic(true);
                        onDissolveRoom();
                      }}
                      style={({ pressed }) => [
                        s.hostEndBtn,
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <Text style={s.hostDissolveTitle}>
                        {dissolveRoomLabel || "解散房间"}
                      </Text>
                      <Text style={s.hostEndSub}>
                        无需结算，立刻请出所有人并清空房间数据
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </ScrollView>

          {/* 固定底栏：最醒目的「离开房间」与「保存设置」 */}
          <View style={s.liveFooter}>
            {cost > 0 && (
              <Text style={s.liveFeeNote}>
                解锁功能需 {cost} 金豆（{feeParts.join(" + ")} · 可用{" "}
                {availBeans}）
              </Text>
            )}
            {offline && <Text style={s.error}>连接恢复后即可保存。</Text>}
            <View style={s.liveActionRow}>
              {onLeaveRoom && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || leaveDisabled}
                  onPress={() => {
                    pulseHaptic();
                    onLeaveRoom();
                  }}
                  style={({ pressed }) => [
                    s.leaveBtn,
                    (busy || leaveDisabled || pressed) && { opacity: 0.65 },
                  ]}
                >
                  <LeaveIcon color={palette.danger} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={s.leaveBtnText}
                  >
                    {leaveLabel || "离开房间"}
                  </Text>
                </Pressable>
              )}
              {canPause && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || offline}
                  onPress={() => {
                    pulseHaptic(true);
                    onTogglePause?.();
                  }}
                  style={({ pressed }) => [
                    s.pauseBtn,
                    isPaused && s.resumeBtn,
                    (busy || offline || pressed) && { opacity: 0.65 },
                  ]}
                >
                  <PauseIcon
                    color={isPaused ? palette.brand : palette.gold}
                    paused={isPaused}
                  />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      s.pauseBtnText,
                      isPaused && { color: palette.brand },
                    ]}
                  >
                    {isPaused ? "恢复牌局" : "暂停牌局"}
                  </Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={busy || offline || invalid}
                onPress={submit}
                style={({ pressed }) => [
                  s.saveBtn,
                  (busy || offline || invalid) && { opacity: 0.45 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <CheckIcon color="#ffffff" />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={s.saveBtnText}
                >
                  {saveLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </TableTheme.Provider>
    );
  }

  // =========================================================================
  // 建房页（/flow/create）：保持轻盈纯白首卡 + 完整建房配置
  // =========================================================================
  return (
    <TableTheme.Provider value={false}>
      <View style={s.form}>
        {brawlEnabled && (
          <View style={[s.card, effectiveGameMode === "brawl" && s.brawlCard]}>
            <View style={{ paddingVertical: 8, gap: 8 }}>
              <View style={s.twoChoice}>
                {(
                  [
                    ["classic", "经典德州", "免费 · 基础房"],
                    ["brawl", "⚡ 海克斯大乱斗", "50 金豆 / 房"],
                  ] as const
                ).map(([modeKey, modeTitle, modeSub]) => {
                  const active = effectiveGameMode === modeKey;
                  return (
                    <Pressable
                      key={modeKey}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => {
                        pulseHaptic();
                        setGameMode(modeKey);
                      }}
                      style={[
                        s.choiceBox,
                        active && (modeKey === "brawl" ? s.brawlSelected : s.choiceSelected),
                      ]}
                    >
                      <Text style={[s.choiceTitle, active && modeKey === "brawl" && { color: "#6d28d9" }]}>
                        {modeTitle}
                      </Text>
                      <Text style={modeKey === "brawl" ? s.bean : s.free}>{modeSub}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {effectiveGameMode === "brawl" && (
                <Text style={s.hint}>
                  独立大乱斗房（与经典房完全隔离）：逢 5–10 局全员 4 选 1 技能卡（限 2–3 局，过期或下波刷出即废），含定时炸弹/玻璃桥及连续 5 局未胜鱿鱼惩罚。
                </Text>
              )}
            </View>
          </View>
        )}
        <View style={s.heroCard}>
          <View style={s.line}>
            <View style={s.roomNamePill}>
              <Text numberOfLines={1} style={s.roomNameText}>
                房间 {title}
              </Text>
            </View>
            <Text style={s.heroMeta}>盲注 10 / 20</Text>
          </View>

          <View style={s.amountRow}>
            {editingBuy ? (
              <View style={s.inlineEditBox}>
                <TextInput
                  accessibilityLabel="初始筹码（400–10000）"
                  value={buy}
                  onChangeText={setBuy}
                  onBlur={() => setEditingBuy(false)}
                  onSubmitEditing={() => setEditingBuy(false)}
                  autoFocus
                  keyboardType="number-pad"
                  style={[s.inlineInput, { fontSize: 20, fontWeight: "800" }]}
                  placeholder="400–10000"
                  placeholderTextColor={palette.inkMuted}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    pulseHaptic();
                    setEditingBuy(false);
                  }}
                  style={s.inlineDone}
                >
                  <Text style={s.inlineDoneText}>确定</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="修改初始筹码"
                  onPress={() => setEditingBuy(true)}
                  style={s.amountLine}
                >
                  <Text style={s.amount}>
                    {validAmount ? amount.toLocaleString("zh-CN") : "—"}
                  </Text>
                  <Text style={s.unit}>初始筹码（最低带入）</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditingBuy(true)}
                  style={s.customBtn}
                >
                  <Text style={s.customBtnText}>自定义</Text>
                </Pressable>
              </>
            )}
          </View>

          {!validAmount && (
            <Text style={s.heroError}>请输入 400–10000 的整数筹码。</Text>
          )}

          <View style={s.quickGrid}>
            {BUY_PRESETS.map((val) => {
              const active = validAmount && amount === val;
              return (
                <Pressable
                  key={val}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => {
                    pulseHaptic();
                    setBuy(String(val));
                    setEditingBuy(false);
                  }}
                  style={[s.quickPill, active && s.quickPillActive]}
                >
                  <Text
                    style={[
                      s.quickPillText,
                      active && s.quickPillTextActive,
                    ]}
                  >
                    {val.toLocaleString("zh-CN")}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {missingCoins > 0 ? (
            <View style={s.shortageBar}>
              <Text style={s.shortageText}>
                钱包 {me.balance.toLocaleString("zh-CN")} 金币，还差{" "}
                {missingCoins.toLocaleString("zh-CN")} 金币；需充值后入桌（离桌退回）。
              </Text>
            </View>
          ) : null}
          <Text style={s.heroHint}>
            {watch
              ? "你先观战不扣金币；后续每人入座最低需带入此筹码，不足需充值。"
              : `钱包 ${me.balance.toLocaleString("zh-CN")} 金币 · 后续每人入座最低需带入此筹码，不足需充值。`}
          </Text>
        </View>

        {/* 最少开局人数（默认 2 人） */}
        <View style={s.card}>
          <StepperOption
            label="最少开局人数"
            value={startCount}
            min={2}
            max={cap}
            format={(n) => `${n} 人`}
            change={(n) => {
              pulseHaptic();
              setStartCount(n);
            }}
          />
        </View>

        {/* 同等重要：行动时间 & 房间有效期 */}
        <View style={s.card}>
          <CompactOptions
            label="行动时间"
            value={seconds}
            values={[15, 20, 30]}
            format={(n) => n + "s"}
            change={(v) => {
              pulseHaptic();
              setSeconds(v);
            }}
          />
          <View style={s.divider} />
          <CompactOptions
            label="房间有效期"
            value={hours}
            values={[1, 2, 4]}
            format={(n) => `${n} 小时`}
            change={(v) => {
              pulseHaptic();
              setHours(v);
            }}
          />
        </View>

        <View style={[s.card, robotOpen && s.cardExpanded]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="添加机器人"
            accessibilityState={{ expanded: robotOpen }}
            onPress={() => setRobotOpen(!robotOpen)}
            style={s.disclosure}
          >
            <View style={s.headingGroup}>
              <Text style={s.heading}>添加机器人</Text>
              <BeanTag text="AI 20豆" />
            </View>
            <Text style={s.summary}>
              {robotSummary} {robotOpen ? "▴" : "▾"}
            </Text>
          </Pressable>
          {robotOpen && (
            <View style={s.details}>
              <View style={s.twoChoice}>
                {(["program", "ai"] as const).map((kind) => {
                  const active = botMode === kind;
                  return (
                    <Pressable
                      key={kind}
                      accessibilityRole="radio"
                      accessibilityLabel={
                        kind === "ai" ? "AI 陪练，20 金豆每房间" : "程序陪练，免费"
                      }
                      accessibilityState={{ checked: active }}
                      onPress={() => {
                        pulseHaptic();
                        setBotMode(kind);
                        if (!bots && maxBots) {
                          setBots(Math.min(maxBots, watch ? 2 : 1));
                        }
                      }}
                      style={[s.choiceBox, active && s.choiceSelected]}
                    >
                      <Text style={s.choiceTitle}>
                        {kind === "ai" ? "AI 陪练" : "程序陪练"}
                      </Text>
                      <Text style={kind === "ai" ? s.bean : s.free}>
                        {kind === "ai" ? "20 金豆 / 房" : "免费"}
                      </Text>
                      <Text style={s.hint}>
                        {kind === "ai" ? "含全房 AI · 可选风格" : "规则自动打牌"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <StepperOption
                label="机器人数量"
                value={bots}
                min={0}
                max={maxBots}
                format={(n) => `${n} 位`}
                change={(n) => {
                  pulseHaptic();
                  setBots(n);
                }}
              />

              {botMode === "ai" && aiPresetBlock}

              <Choice
                label="我先观战（不扣带入金币）"
                value={watch}
                change={() => {
                  pulseHaptic();
                  setWatch(!watch);
                  if (watch) setBots(Math.min(bots, cap - 1));
                  else if (bots === 1) setBots(2);
                }}
              />
              {watch && bots === 1 && (
                <Text style={s.error}>观战机器人对打需至少 2 位机器人。</Text>
              )}
            </View>
          )}
        </View>

        <View style={[s.card, dealOpen && s.cardExpanded]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发牌偏好"
            accessibilityState={{ expanded: dealOpen }}
            onPress={() => setDealOpen(!dealOpen)}
            style={s.disclosure}
          >
            <View style={s.headingGroup}>
              <Text style={s.heading}>发牌偏好</Text>
              <BeanTag text="50豆" />
            </View>
            <Text style={s.summary}>
              {dealSummary} {dealOpen ? "▴" : "▾"}
            </Text>
          </Pressable>
          {dealOpen && (
            <View style={s.details}>
              <View style={s.twoChoice}>
                {(["standard", "favored"] as const).map((kind) => {
                  const active = dealMode === kind;
                  return (
                    <Pressable
                      key={kind}
                      accessibilityRole="radio"
                      accessibilityLabel={
                        kind === "standard" ? "正常随机发牌" : "优质起手牌偏好"
                      }
                      accessibilityState={{ checked: active }}
                      onPress={() => {
                        pulseHaptic();
                        setDealMode(kind);
                      }}
                      style={[s.choiceBox, active && s.choiceSelected]}
                    >
                      <Text style={s.choiceTitle}>
                        {kind === "standard" ? "正常随机" : "优质起手牌"}
                      </Text>
                      <Text style={kind === "standard" ? s.free : s.bean}>
                        {kind === "standard" ? "免费" : "50 金豆 / 房"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {dealMode === "favored" && (
                <>
                  <Text style={s.hint}>
                    提升全桌拿到对子、大牌与同花连张的概率，节奏更刺激（全桌同概率，2–4 人局生效，5 人起自动标准随机）。
                  </Text>
                  <Text style={s.subTitle}>偏好强度（点击选择）</Text>
                  <View style={s.strengthGrid}>
                    {DEAL_STRENGTH_OPTIONS.map((opt) => {
                      const active = dealStrength === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          onPress={() => {
                            pulseHaptic();
                            setDealStrength(opt.id);
                          }}
                          style={[s.strengthBox, active && s.choiceSelected]}
                        >
                          <Text
                            style={[
                              s.strengthName,
                              active && { color: palette.brand },
                            ]}
                          >
                            {opt.name}
                          </Text>
                          <Text style={s.strengthDesc}>{opt.desc}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={s.hint}>
                    每房首次开启收 50 金豆，之后可免费调整，不保证单人胜率。
                  </Text>
                </>
              )}
            </View>
          )}
        </View>

        <View style={[s.card, advancedOpen && s.cardExpanded]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="局末亮牌高级开关"
            accessibilityState={{ expanded: advancedOpen }}
            onPress={() => setAdvancedOpen(!advancedOpen)}
            style={s.disclosure}
          >
            <View style={s.headingGroup}>
              <Text style={s.heading}>局末亮牌开关</Text>
              <BeanTag text="10豆/项" />
            </View>
            <Text style={s.summary}>
              {advancedSummary} {advancedOpen ? "▴" : "▾"}
            </Text>
          </Pressable>
          {advancedOpen && (
            <View style={s.details}>
              <Choice
                value={autoRevealHoles}
                label="局末默认看所有人牌 · 10 金豆/房"
                change={() => {
                  pulseHaptic();
                  setAutoRevealHoles(!autoRevealHoles);
                }}
              />
              <Text style={s.hint}>
                每局结束时默认所有人相当于点击「看全桌手牌」，自动亮出全部底牌（每房仅收一次）。
              </Text>
              <View style={s.divider} />
              <Choice
                value={autoRevealBoard}
                label="局末默认看剩余公牌 · 10 金豆/房"
                change={() => {
                  pulseHaptic();
                  setAutoRevealBoard(!autoRevealBoard);
                }}
              />
              <Text style={s.hint}>
                每局提前结束时默认所有人相当于点击「看剩余公共牌」，自动发出未发公牌（每房仅收一次）。
              </Text>
            </View>
          )}
        </View>

        <View style={[s.card, rulesOpen && s.cardExpanded]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更多规则"
            accessibilityState={{ expanded: rulesOpen }}
            onPress={() => setRulesOpen(!rulesOpen)}
            style={s.disclosure}
          >
            <Text style={s.heading}>更多规则</Text>
            <Text style={s.summary}>
              {rulesSummary} {rulesOpen ? "▴" : "▾"}
            </Text>
          </Pressable>
          {rulesOpen && (
            <View style={s.details}>
              <StepperOption
                label="座位上限"
                value={cap}
                min={Math.max(2, humanSeats)}
                max={9}
                format={(n) => (n === 9 ? "不限(9)" : `${n} 座`)}
                change={changeCapacity}
              />
              <Choice
                value={listed}
                label="展示在大厅"
                change={() => {
                  pulseHaptic();
                  setListed(!listed);
                }}
              />
              <Choice
                value={searchable}
                label="允许按房名搜索"
                change={() => {
                  pulseHaptic();
                  setSearchable(!searchable);
                }}
              />
              <Choice
                value={approval}
                label="加入须审批"
                change={() => {
                  pulseHaptic();
                  setApproval(!approval);
                }}
              />
              <Choice
                value={peek}
                label="允许局后征求亮牌 · 1 金豆 / 次"
                change={() => {
                  pulseHaptic();
                  setPeek(!peek);
                }}
              />
              <Text style={s.hint}>
                加时 1 金豆/次 · 结算看全桌手牌 1 金豆/次（仅主动使用时扣费）。
              </Text>
            </View>
          )}
        </View>

        <View style={s.footer}>
          <View style={s.line}>
            <Text style={s.hint}>
              {watch
                ? "先观战（不扣带入金币）"
                : `带入：${validAmount ? amount.toLocaleString("zh-CN") : "—"} 筹码`}
            </Text>
            <Text style={missingCoins > 0 ? s.errorInline : s.free}>
              {watch
                ? "0 金币"
                : missingCoins > 0
                  ? `金币差 ${missingCoins.toLocaleString("zh-CN")}`
                  : "金币充足"}
            </Text>
          </View>
          <View style={s.line}>
            <Text style={s.hint}>
              {feeParts.length
                ? `功能费（${feeParts.join(" + ")}）`
                : "功能费"}
            </Text>
            <Text style={cost ? s.bean : s.free}>
              {cost ? `${cost} 金豆（可用 ${availBeans}）` : "0 金豆"}
            </Text>
          </View>

          <View style={s.ctaRow}>
            {onCancel && (
              <View style={{ flex: 1 }}>
                <Button title="取消" press={onCancel} />
              </View>
            )}
            <View style={{ flex: 1.8 }}>
              <Button
                primary
                disabled={busy || offline || invalid}
                title={createLabel}
                press={submit}
              />
            </View>
          </View>
          {offline && <Text style={s.error}>连接恢复后即可创建。</Text>}
        </View>
      </View>
    </TableTheme.Provider>
  );
}

const s = StyleSheet.create({
  form: { gap: 10 },
  liveScroll: { paddingHorizontal: 14, paddingVertical: 12, paddingBottom: 18 },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaStrip: {
    backgroundColor: palette.subtle,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  metaStripText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  /* 建房首卡与通用控件 */
  heroCard: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: palette.line,
  },
  roomNamePill: {
    backgroundColor: palette.brandSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: "65%",
  },
  roomNameText: { fontSize: 13, fontWeight: "700", color: palette.brand },
  heroMeta: {
    fontSize: 12,
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  inlineEditBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inlineInput: {
    flex: 1,
    minHeight: 36,
    backgroundColor: palette.canvas,
    borderWidth: 1,
    borderColor: palette.brand,
    borderRadius: 8,
    paddingHorizontal: 10,
    color: palette.ink,
    fontSize: 16,
    fontWeight: "700",
  },
  inlineDone: {
    backgroundColor: palette.brand,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineDoneText: { fontSize: 13, fontWeight: "700", color: "#ffffff" },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  amountLine: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  amount: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
  unit: { fontSize: 12.5, color: palette.inkMuted, fontWeight: "600" },
  customBtn: {
    paddingHorizontal: 11,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: palette.lineStrong,
    backgroundColor: palette.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  customBtnText: { fontSize: 12, fontWeight: "700", color: palette.inkMuted },
  quickGrid: { flexDirection: "row", gap: 6 },
  quickPill: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  quickPillActive: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brand,
  },
  quickPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  quickPillTextActive: { color: palette.brand, fontWeight: "800" },
  shortageBar: {
    backgroundColor: palette.dangerSoft,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  shortageText: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.danger,
    lineHeight: 17,
  },
  heroHint: { fontSize: 11.5, color: palette.inkMuted, lineHeight: 17 },
  heroError: { fontSize: 12, fontWeight: "700", color: palette.danger },

  card: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: palette.line,
    overflow: "hidden",
  },
  cardExpanded: {
    borderColor: palette.brandBorder,
  },
  brawlCard: {
    borderColor: "#c4b5fd",
    backgroundColor: "#faf5ff",
  },
  brawlSelected: {
    borderColor: "#7c3aed",
    backgroundColor: "#f3e8ff",
  },
  divider: { height: 1, backgroundColor: palette.line },
  disclosure: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  headingGroup: { flexDirection: "row", alignItems: "center", gap: 6 },
  beanBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#f0d394",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  beanBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: palette.gold,
    fontVariant: ["tabular-nums"],
  },
  costRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  heading: { fontSize: 14, fontWeight: "700", color: palette.ink },
  summary: { fontSize: 12, color: palette.inkMuted, flexShrink: 1 },
  details: {
    gap: 10,
    marginHorizontal: -14,
    marginBottom: -4,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#f3f7ff",
    borderTopWidth: 1,
    borderTopColor: "#dce6fa",
  },
  subTitle: {
    fontSize: 11.5,
    fontWeight: "700",
    color: palette.inkMuted,
  },
  hint: { fontSize: 11.5, lineHeight: 17, color: palette.inkMuted },
  bean: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.gold,
    fontVariant: ["tabular-nums"],
  },
  free: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.brand,
    fontVariant: ["tabular-nums"],
  },
  twoChoice: { flexDirection: "row", gap: 8 },
  strengthGrid: { flexDirection: "row", gap: 6 },
  strengthBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 9,
    alignItems: "center",
    gap: 3,
  },
  strengthName: { fontSize: 13, fontWeight: "800", color: palette.ink },
  strengthDesc: {
    fontSize: 10.5,
    lineHeight: 14,
    color: palette.inkMuted,
    textAlign: "center",
  },
  choiceBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  choiceSelected: {
    borderColor: palette.brand,
    backgroundColor: palette.brandSoft,
  },
  choiceTitle: { fontSize: 13.5, fontWeight: "700", color: palette.ink },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: {
    minWidth: 84,
    flexGrow: 1,
    flexBasis: "30%",
    padding: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    gap: 2,
    alignItems: "center",
  },
  presetName: { fontSize: 13, fontWeight: "700", color: palette.ink },
  presetDesc: { fontSize: 10.5, color: palette.inkMuted },
  error: { fontSize: 12, lineHeight: 18, color: palette.danger },
  errorInline: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.danger,
    fontVariant: ["tabular-nums"],
  },
  closeRoomLink: {
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  closeRoomText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: palette.inkDim,
  },
  hostEndCard: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  hostEndBtn: {
    paddingVertical: 11,
    gap: 2,
  },
  hostCloseTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: palette.ink,
  },
  hostDissolveTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: palette.danger,
  },
  hostEndSub: {
    fontSize: 11.5,
    color: palette.inkMuted,
  },
  liveFooter: {
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
  },
  liveFeeNote: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.gold,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  liveActionRow: { flexDirection: "row", gap: 8 },
  leaveBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: palette.dangerSoft,
    borderWidth: 1,
    borderColor: "#f5c6c4",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  leaveBtnText: { fontSize: 13, fontWeight: "700", color: palette.danger },
  pauseBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#f0d394",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  resumeBtn: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brandBorder,
  },
  pauseBtnText: { fontSize: 13, fontWeight: "700", color: palette.gold },
  saveBtn: {
    flex: 1.25,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: palette.brand,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
  },
  saveBtnText: { fontSize: 13.5, fontWeight: "800", color: "#ffffff" },
  footer: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 12,
    gap: 8,
  },
  ctaRow: { flexDirection: "row", gap: 8, marginTop: 2 },
});
