import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { currentHandLabel, type Card } from "../poker/hand";
import Portrait from "./Portrait";
import HistoryCards from "./HistoryCards";
import { actionName, statusName } from "./ui";
import { storage } from "./client";
import { useSession } from "./Session";
import type { History } from "./types";
import RemainingBoard from "./RemainingBoard";
import { palette } from "./TableTheme";

const streets = ["preflop", "flop", "turn", "river"] as const;

function Key({
  title,
  label = title,
  press,
  disabled = false,
  active = false,
}: {
  title: string;
  label?: string;
  press: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.key,
        active && s.keyActive,
        { opacity: disabled ? 0.36 : pressed ? 0.72 : 1 },
      ]}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[s.keyText, active && s.keyTextActive]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/**
 * 对局历史侧滑抽屉内容：
 * - 顶部仅绘制 1 次公共牌与底池（彻底去重）
 * - 每行展示玩家手牌 + 完整换行关键行动摘要 + 本手净盈亏（红赢绿输）
 */
export default function HistoryDrawer({
  hands,
  initialHand,
}: {
  hands: History[];
  initialHand: string;
}) {
  const { me, run, busy } = useSession();
  const [selected, select] = useState(initialHand);
  const [favorites, saveFavorites] = useState<string[]>([]);
  const [onlyFavorites, filter] = useState(false);
  const [step, seek] = useState<number | null>(null);
  const [detail, details] = useState(false);
  const [reveals, setReveals] = useState<
    Record<string, { holes: Card[][]; ranks: (string | null)[] }>
  >({});
  const [runouts, setRunouts] = useState<Record<string, Card[]>>({});

  const storeKey = "hand-stars-" + me?.id;
  useEffect(() => {
    let live = true;
    void storage
      .get(storeKey)
      .then((v) => {
        if (live && v) saveFavorites(JSON.parse(v));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [storeKey]);

  const list = onlyFavorites
    ? hands.filter((h) => favorites.includes(h.id))
    : hands;
  const hand = list.find((h) => h.id === selected) ?? list[0];
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useLayoutEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [hand?.id]);

  const actions = hand?.actions;
  useEffect(() => {
    if (step === null || !actions) return;
    const timer = setTimeout(
      () => seek(step >= actions.length ? null : step + 1),
      1000,
    );
    return () => clearTimeout(timer);
  }, [step, actions?.length, hand?.id, actions]);

  const index = hand ? list.indexOf(hand) : -1;
  function go(i: number) {
    if (list[i]) {
      select(list[i].id);
      seek(null);
      details(false);
    }
  }

  const visible = hand?.actions.slice(0, step ?? undefined) ?? [];
  const liveRoom = me?.room;
  const current =
    !!hand &&
    liveRoom?.id + "-" + liveRoom?.number === hand.id &&
    liveRoom?.reviewAvailable;
  const personal = me?.history.find((h) => h.id === hand?.id);
  const revealed = hand && reveals[hand.id];
  const savedRanks =
    revealed?.ranks ?? personal?.viewedRanks ?? hand?.viewedRanks;
  const unlocked = !!(
    revealed ||
    personal?.holesUnlocked ||
    hand?.holesUnlocked ||
    (current && liveRoom?.reviewed)
  );

  async function revealHand() {
    if (!hand) return;
    seek(null);
    const result = await run("historyRanks", {
      room: hand.id.slice(0, hand.id.lastIndexOf("-")),
      hand: hand.id,
    });
    if (result?.holes && result.ranks) {
      setReveals((previous) => ({
        ...previous,
        [hand.id]: { holes: result.holes!, ranks: result.ranks! },
      }));
    }
  }

  const boardCount =
    step === null
      ? 5
      : ({ preflop: 0, flop: 3, turn: 4, river: 5, done: 5 }[
          visible.at(-1)?.street ?? "preflop"
        ]);
  const dealtBoard = hand?.board.slice(0, boardCount) ?? [];
  const runout =
    hand &&
    (runouts[hand.id] ??
      personal?.runoutCards ??
      hand.runoutCards ??
      (current ? liveRoom?.runoutCards : undefined));
  const board = step === null && runout ? dealtBoard.concat(runout) : dealtBoard;
  const potTotal =
    hand?.awards.reduce(
      (n, a) => n + (a.kind === "refund" ? 0 : a.amount),
      0,
    ) ?? 0;

  return (
    <View style={s.panel}>
      {hand ? (
        <>
          {/* 顶部公共牌区：整手仅绘制 1 次，不再在每位玩家行重复绘制 */}
          <View style={s.boardHeader}>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={s.metaRow}>
                <Text style={s.potText}>底池 {potTotal}</Text>
                {hand.endedAt && (
                  <Text style={s.timeText}>
                    {new Date(hand.endedAt).toLocaleString("zh-CN", {
                      month: "2-digit",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                )}
              </View>
              <View style={s.boardRow}>
                <HistoryCards cards={board} width={33} slots={5} gap={4} />
              </View>
            </View>
            <View style={{ alignItems: "flex-end", gap: 6 }}>
              <Key
                title={favorites.includes(hand.id) ? "★ 已藏" : "☆ 收藏"}
                label="收藏本手"
                active={favorites.includes(hand.id)}
                press={() => {
                  const next = favorites.includes(hand.id)
                    ? favorites.filter((id) => id !== hand.id)
                    : [...favorites, hand.id];
                  saveFavorites(next);
                  void storage.set(storeKey, JSON.stringify(next)).catch(() => {});
                }}
              />
              {hand.canRunout && step === null && (
                <RemainingBoard
                  key={hand.id}
                  handId={hand.id}
                  cards={runout}
                  onReveal={(cards) =>
                    setRunouts((previous) => ({ ...previous, [hand.id]: cards }))
                  }
                />
              )}
            </View>
          </View>

          <ScrollView
            ref={scroll}
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{ padding: 12, gap: 10 }}
          >
            <View style={s.colHead}>
              <Text style={s.colLabel}>玩家与手牌</Text>
              <Text style={s.colLabel}>本手净盈亏（红赢绿输）</Text>
            </View>

            <View style={s.listCard}>
              {hand.seats.map((seat, i) => {
                const hole =
                  revealed?.holes[i] ??
                  (current && liveRoom?.reviewed
                    ? liveRoom.hand?.seats[i]?.hole
                    : (personal ?? hand).holes[i]) ??
                  [];
                const own = visible.filter((a) => a.seat === i);
                const net =
                  seat.contributed === undefined
                    ? null
                    : hand.awards.reduce(
                        (n, a) =>
                          n +
                          a.shares
                            .filter((p) => p.seat === i)
                            .reduce((v, p) => v + p.amount, 0),
                        0,
                      ) - seat.contributed;
                const roleLabel =
                  i === hand.dealer
                    ? "D"
                    : i === hand.small
                      ? "小盲"
                      : i === hand.big
                        ? "大盲"
                        : "";
                const rankText =
                  hole.length === 2
                    ? currentHandLabel(hole, dealtBoard, "category")
                    : step === null && savedRanks
                      ? savedRanks[i] ?? ""
                      : "";
                const streetSummary = streets
                  .map((st) => {
                    const acts = own.filter((a) => (a.street ?? "preflop") === st);
                    if (!acts.length) return "";
                    const str = acts
                      .map(
                        (a) =>
                          (a.allIn ? "全下" : actionName(a.kind)) +
                          (a.amount || ""),
                      )
                      .join("/");
                    return `${statusName(st)}${str}`;
                  })
                  .filter(Boolean)
                  .join(" · ");
                const folded =
                  step === null
                    ? seat.folded
                    : visible.some((a) => a.seat === i && a.kind === "fold");

                return (
                  <View
                    key={seat.uid}
                    style={[s.playerRow, i > 0 && s.rowDivider]}
                  >
                    <View style={s.avatarCol}>
                      <Portrait
                        id={seat.uid}
                        size={34}
                        folded={folded}
                        choice={seat.avatar}
                      />
                    </View>
                    <HistoryCards cards={hole} width={28} slots={2} gap={2} />
                    <View style={s.infoCol}>
                      <View style={s.nameRow}>
                        <Text numberOfLines={1} style={s.playerName}>
                          {seat.name}
                        </Text>
                        {!!roleLabel && (
                          <Text
                            style={[
                              s.roleBadge,
                              roleLabel === "D" && s.roleDealer,
                            ]}
                          >
                            {roleLabel}
                          </Text>
                        )}
                        {!!rankText && (
                          <Text style={s.rankBadge}>{rankText}</Text>
                        )}
                      </View>
                      <Text style={s.actionSummary}>
                        {streetSummary || (folded ? "已弃牌" : "无主动行动")}
                      </Text>
                    </View>
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={[
                        s.netText,
                        {
                          color:
                            step !== null || net === null || net === 0
                              ? palette.inkMuted
                              : net > 0
                                ? palette.win
                                : palette.loss,
                        },
                      ]}
                    >
                      {step !== null || net === null
                        ? "—"
                        : net > 0
                          ? "+" + net
                          : String(net)}
                    </Text>
                  </View>
                );
              })}
            </View>

            {detail && (
              <View style={s.detailCard}>
                <Text style={s.detailTitle}>
                  逐街行动 · 牌局 ID {hand.id}
                </Text>
                {visible.map((a, i) => (
                  <Text key={i} style={s.detailLine}>
                    {statusName(a.street ?? "preflop")} ·{" "}
                    {hand.seats[a.seat]?.name} · {actionName(a.kind)}{" "}
                    {a.amount || ""}
                  </Text>
                ))}
              </View>
            )}
          </ScrollView>
        </>
      ) : (
        <View style={s.emptyWrap}>
          <Text style={s.emptyText}>
            {onlyFavorites ? "暂无收藏对局" : "本桌尚无已结算手牌"}
          </Text>
        </View>
      )}

      {/* 底部两层：复盘动作 + 翻页 */}
      <View style={s.bottomBar}>
        <View style={s.line}>
          <Key
            title={
              unlocked ? "已看牌型" : savedRanks ? "查看牌型" : "看牌型 · 1豆"
            }
            disabled={!hand || unlocked || busy}
            press={() => void revealHand()}
          />
          <Key
            title="行动详情"
            active={detail}
            press={() => details(!detail)}
            disabled={!hand}
          />
          <Key
            title={onlyFavorites ? "全部" : "精彩 ☆"}
            active={onlyFavorites}
            press={() => {
              filter(!onlyFavorites);
              seek(null);
            }}
          />
          <Key
            title={step === null ? "▷ 回放" : "■ 停止"}
            label="回放"
            active={step !== null}
            disabled={!hand}
            press={() => seek(step === null ? 0 : null)}
          />
        </View>
        <View style={s.line}>
          <Key
            title="|◀"
            label="最早一手"
            disabled={index < 0 || index === list.length - 1}
            press={() => go(list.length - 1)}
          />
          <Key
            title="◀"
            label="上一手"
            disabled={index < 0 || index === list.length - 1}
            press={() => go(index + 1)}
          />
          <Text style={s.pagerText}>
            第 {list.length - index - (index < 0 ? 1 : 0)} / {list.length} 手
          </Text>
          <Key
            title="▶"
            label="下一手"
            disabled={index <= 0}
            press={() => go(index - 1)}
          />
          <Key
            title="▶|"
            label="最近一手"
            disabled={index <= 0}
            press={() => go(0)}
          />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { flex: 1, backgroundColor: palette.canvas },
  boardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  potText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
  timeText: { fontSize: 11.5, color: palette.inkMuted },
  boardRow: { flexDirection: "row", alignItems: "center" },
  colHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  colLabel: { fontSize: 11, fontWeight: "600", color: palette.inkDim },
  listCard: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    overflow: "hidden",
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: palette.line },
  avatarCol: { alignItems: "center" },
  infoCol: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 },
  playerName: {
    fontSize: 13,
    fontWeight: "700",
    color: palette.ink,
    maxWidth: 96,
  },
  roleBadge: {
    fontSize: 10,
    fontWeight: "800",
    color: palette.brand,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: "hidden",
  },
  roleDealer: { color: "#8a5609", backgroundColor: palette.goldSoft },
  rankBadge: {
    fontSize: 10,
    fontWeight: "700",
    color: palette.gold,
  },
  actionSummary: {
    fontSize: 11.5,
    color: palette.inkMuted,
    lineHeight: 16,
  },
  netText: {
    minWidth: 42,
    textAlign: "right",
    fontSize: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  detailCard: {
    backgroundColor: palette.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 10,
    gap: 4,
  },
  detailTitle: {
    fontSize: 11.5,
    fontWeight: "700",
    color: palette.inkMuted,
    marginBottom: 2,
  },
  detailLine: { fontSize: 12.5, color: palette.ink, lineHeight: 18 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 14, color: palette.inkMuted },
  bottomBar: {
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  key: {
    backgroundColor: palette.subtle,
    borderRadius: 9,
    minHeight: 36,
    minWidth: 38,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  keyActive: {
    backgroundColor: palette.brandSoft,
    borderWidth: 1,
    borderColor: palette.brandBorder,
  },
  keyText: { color: palette.ink, fontSize: 12.5, fontWeight: "700" },
  keyTextActive: { color: palette.brand },
  pagerText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
});
