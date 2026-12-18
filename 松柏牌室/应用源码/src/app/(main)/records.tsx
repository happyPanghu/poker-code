import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "../../online/HapticPressable";
import TableReport from "../../online/TableReport";
import { useSession } from "../../online/Session";
import { Page, Group, Heading, Empty, Line } from "../../online/Shell";
import { cardShadow, palette } from "../../online/TableTheme";
import { webGlass } from "../../online/GlassSurface";
import { RecordsSkeleton } from "../../online/Skeleton";
import HandReceipt from "../../online/HandReceipt";
import RemainingBoard from "../../online/RemainingBoard";
import { actionName } from "../../online/ui";
import HistoryCards from "../../online/HistoryCards";
import { currentHandLabel, type Card } from "../../poker/hand";
import type { History } from "../../online/types";

const STREET_LABELS: Record<string, string> = {
  preflop: "翻牌前",
  flop: "翻牌",
  turn: "转牌",
  river: "河牌",
};

function groupActionsByStreet(actions: History["actions"]) {
  const order = ["preflop", "flop", "turn", "river"];
  const map = new Map<string, History["actions"]>();
  for (const a of actions) {
    const key = a.street || "preflop";
    const list = map.get(key) ?? [];
    list.push(a);
    map.set(key, list);
  }
  return order
    .filter((k) => map.has(k))
    .map((k) => ({ street: k, label: STREET_LABELS[k] || k, actions: map.get(k)! }));
}

function seatPosition(h: History, idx: number) {
  const tags: string[] = [];
  if (idx === h.dealer) tags.push("庄");
  if (idx === h.small) tags.push("小盲");
  if (idx === h.big) tags.push("大盲");
  return tags.join("·");
}

function seatNet(h: History, idx: number) {
  const won = h.awards.reduce(
    (sum, aw) => sum + (aw.shares.find((sh) => sh.seat === idx)?.amount || 0),
    0,
  );
  const contributed = h.seats[idx]?.contributed ?? 0;
  return won - contributed;
}

export default function Records() {
  const { me, run, busy, token } = useSession();
  const loadingCold = !!token && !me;
  const records = me?.history ?? [];
  const [final, setFinal] = useState("");
  const [opened, setOpened] = useState("");
  const [runouts, setRunouts] = useState<Record<string, Card[]>>({});
  const [reviews, setReviews] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState("");

  const pots = records.map((h) =>
    h.awards
      .filter((p) => p.kind !== "refund")
      .reduce((sum, p) => sum + p.amount, 0),
  );
  const wins = records.filter((h) =>
    h.awards.some(
      (p) =>
        p.kind !== "refund" &&
        p.shares.some((share) => h.seats[share.seat]?.uid === me?.id),
    ),
  ).length;

  async function requestAiReview(h: History) {
    if (reviewingId || busy) return;
    setReviewingId(h.id);
    try {
      const roomId = h.id.slice(0, h.id.lastIndexOf("-"));
      const res = await run("historyReview", { room: roomId, hand: h.id });
      if (res?.review) {
        setReviews((prev) => ({ ...prev, [h.id]: res.review! }));
      }
    } finally {
      setReviewingId("");
    }
  }

  return (
    <Page title="历史">
      {loadingCold ? (
        <RecordsSkeleton />
      ) : (
        <>
          <View style={s.summary}>
            {[
              ["已记录手数", records.length],
              ["赢得底池", wins],
              ["最大底池", Math.max(0, ...pots)],
            ].map(([title, num], i) => (
              <View key={title} style={[s.metric, i > 0 && s.separator]}>
                <Text style={s.metricLabel}>{title}</Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[s.metricValue, i === 1 && { color: palette.brand }]}
                >
                  {Number(num).toLocaleString("zh-CN")}
                </Text>
              </View>
            ))}
          </View>

          {!!me?.closedTables?.length && (
            <>
              <Heading title="散桌成绩" />
              <Group>
                {me.closedTables.map((room) => (
                  <View key={room.id}>
                    <Line
                      icon="rooms"
                      title={room.title}
                      value={room.number + " 手"}
                      expanded={final === room.id}
                      onPress={() => setFinal(final === room.id ? "" : room.id)}
                    />
                    {final === room.id && (
                      <View style={s.detail}>
                        <TableReport
                          light
                          mode="final"
                          room={{ ...room, version: room.number }}
                        />
                      </View>
                    )}
                  </View>
                ))}
              </Group>
            </>
          )}

          <Heading title="对局历史" value="最近 50 手" />
          <Group>
            {records.length ? (
              records.map((h) => {
                const isOpen = opened === h.id;
                const aiText = reviews[h.id] ?? h.aiReview;
                const isReviewing = reviewingId === h.id;
                const boardCards = h.board.concat(
                  runouts[h.id] ?? h.runoutCards ?? [],
                );
                const streetGroups = isOpen ? groupActionsByStreet(h.actions) : [];
                return (
                  <View key={h.id}>
                    <HandReceipt
                      hand={h}
                      showRoom
                      expanded={isOpen}
                      open={() => setOpened(isOpen ? "" : h.id)}
                    />
                    {isOpen && (
                      <View style={s.detail}>
                        {/* AI 复盘区 */}
                        <View style={s.aiCard}>
                          <View style={s.aiHead}>
                            <View style={s.aiBadge}>
                              <Text style={s.aiBadgeText}>AI 复盘</Text>
                            </View>
                            {!aiText && (
                              <Text style={s.aiHint}>
                                综合牌力 · 筹码 · 对手风格 · 上头状态
                              </Text>
                            )}
                          </View>
                          {aiText ? (
                            <Text style={s.aiResult}>{aiText}</Text>
                          ) : (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="AI 复盘 消耗 1 金豆"
                              disabled={busy || !!reviewingId}
                              onPress={() => void requestAiReview(h)}
                              style={({ pressed }) => [
                                s.aiBtn,
                                (busy || !!reviewingId) && { opacity: 0.55 },
                                pressed && {
                                  opacity: 0.86,
                                  transform: [{ scale: 0.985 }],
                                },
                              ]}
                            >
                              <Text style={s.aiBtnText}>
                                {isReviewing
                                  ? "AI 正在综合复盘…"
                                  : "AI 复盘 · 1 金豆"}
                              </Text>
                            </Pressable>
                          )}
                        </View>

                        {/* 公共牌（一次展示，不重复绘制） */}
                        <View style={s.block}>
                          <Text style={s.blockTitle}>公共牌</Text>
                          {boardCards.length ? (
                            <HistoryCards cards={boardCards} slots={5} width={34} />
                          ) : (
                            <Text style={s.emptySub}>翻牌前已结束，未发公共牌</Text>
                          )}
                          {h.canRunout && (
                            <RemainingBoard
                              handId={h.id}
                              cards={runouts[h.id] ?? h.runoutCards}
                              onReveal={(cards) =>
                                setRunouts((previous) => ({
                                  ...previous,
                                  [h.id]: cards,
                                }))
                              }
                            />
                          )}
                        </View>

                        {/* 全桌玩家完整底牌与净盈亏 */}
                        <View style={s.block}>
                          <Text style={s.blockTitle}>全部玩家底牌</Text>
                          <View style={s.playerList}>
                            {h.seats.map((p, i) => {
                              const cards = h.holes[i] ?? [];
                              const pos = seatPosition(h, i);
                              const net = seatNet(h, i);
                              const rank =
                                cards.length === 2
                                  ? currentHandLabel(cards, h.board, "category")
                                  : h.viewedRanks?.[i] ?? "";
                              const isMe = p.uid === me?.id;
                              return (
                                <View
                                  key={p.uid}
                                  style={[
                                    s.playerRow,
                                    isMe && s.playerRowMe,
                                  ]}
                                >
                                  <View style={s.playerInfo}>
                                    <View style={s.playerNameRow}>
                                      <Text
                                        numberOfLines={1}
                                        style={s.playerName}
                                      >
                                        {p.name}
                                        {isMe ? "（我）" : ""}
                                      </Text>
                                      {!!pos && (
                                        <View style={s.posBadge}>
                                          <Text style={s.posText}>{pos}</Text>
                                        </View>
                                      )}
                                      {p.folded && (
                                        <Text style={s.foldTag}>已弃牌</Text>
                                      )}
                                    </View>
                                    <Text style={s.playerMeta}>
                                      {rank ? `${rank} · ` : ""}
                                      投入 {(p.contributed ?? 0).toLocaleString("zh-CN")} · 余 {p.stack.toLocaleString("zh-CN")}
                                    </Text>
                                  </View>
                                  <View style={s.playerRight}>
                                    <HistoryCards cards={cards} slots={2} width={28} />
                                    <Text
                                      style={[
                                        s.netText,
                                        net > 0
                                          ? { color: palette.win }
                                          : net < 0
                                            ? { color: palette.loss }
                                            : { color: palette.inkMuted },
                                      ]}
                                    >
                                      {net > 0 ? `+${net}` : String(net)}
                                    </Text>
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </View>

                        {/* 分街完整行动记录 */}
                        <View style={s.block}>
                          <Text style={s.blockTitle}>完整行动过程</Text>
                          {streetGroups.length ? (
                            <View style={s.streetList}>
                              {streetGroups.map((g) => (
                                <View key={g.street} style={s.streetGroup}>
                                  <Text style={s.streetTitle}>{g.label}</Text>
                                  <View style={s.actionWrap}>
                                    {g.actions.map((a, idx) => (
                                      <View key={idx} style={s.actionRow}>
                                        <Text style={s.actionActor}>
                                          {h.seats[a.seat]?.name}
                                        </Text>
                                        <Text style={s.actionDesc}>
                                          {actionName(a.kind)}
                                          {a.amount ? ` ${a.amount}` : ""}
                                          {a.allIn ? " · 全下" : ""}
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              ))}
                            </View>
                          ) : (
                            <Text style={s.emptySub}>无主动行动记录</Text>
                          )}
                          {h.awards.map((a, i) => (
                            <Text key={i} style={s.awardLine}>
                              {a.kind === "refund" ? "退回未跟注" : "赢得底池"}{" "}
                              {a.amount} →{" "}
                              {a.shares
                                .map((q) => h.seats[q.seat].name + " +" + q.amount)
                                .join(" / ")}
                            </Text>
                          ))}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            ) : (
              <Empty
                icon="records"
                title="还没有已结算的牌局"
                sub="每手结束后，可在这里查看全桌手牌、完整行动并使用 AI 复盘。"
              />
            )}
          </Group>
        </>
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  summary: {
    flexDirection: "row",
    backgroundColor: palette.surface,
    borderRadius: 20,
    padding: 17,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    ...cardShadow,
    ...webGlass(false, 22),
  },
  metric: { flex: 1, minWidth: 0, gap: 5 },
  separator: { borderLeftWidth: 1, borderColor: palette.line, paddingLeft: 12 },
  metricLabel: { color: palette.inkMuted, fontSize: 12, fontWeight: "600" },
  metricValue: {
    color: palette.ink,
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  detail: {
    padding: 14,
    gap: 12,
    backgroundColor: "rgba(240, 245, 253, 0.82)",
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  aiCard: {
    backgroundColor: "rgba(255, 255, 255, 0.88)",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: palette.brandBorder,
    padding: 12,
    gap: 8,
  },
  aiHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  aiBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "rgba(197, 142, 36, 0.28)",
  },
  aiBadgeText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: palette.gold,
  },
  aiHint: {
    fontSize: 11.5,
    color: palette.inkMuted,
  },
  aiResult: {
    fontSize: 15.5,
    fontWeight: "800",
    color: palette.brand,
    lineHeight: 22,
  },
  aiBtn: {
    minHeight: 42,
    borderRadius: 11,
    backgroundColor: palette.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  aiBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#ffffff",
  },
  block: {
    gap: 8,
  },
  blockTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: palette.inkMuted,
  },
  emptySub: {
    fontSize: 12.5,
    color: palette.inkDim,
  },
  playerList: {
    gap: 6,
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.78)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  playerRowMe: {
    borderColor: palette.brandBorder,
    backgroundColor: "rgba(238, 244, 255, 0.85)",
  },
  playerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  playerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexWrap: "wrap",
  },
  playerName: {
    fontSize: 13.5,
    fontWeight: "700",
    color: palette.ink,
    flexShrink: 1,
  },
  posBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: palette.subtle,
  },
  posText: {
    fontSize: 10,
    fontWeight: "700",
    color: palette.inkMuted,
  },
  foldTag: {
    fontSize: 10.5,
    color: palette.inkDim,
  },
  playerMeta: {
    fontSize: 11.5,
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  playerRight: {
    alignItems: "flex-end",
    gap: 4,
  },
  netText: {
    fontSize: 13,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  streetList: {
    gap: 8,
  },
  streetGroup: {
    backgroundColor: "rgba(255, 255, 255, 0.74)",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 10,
    gap: 5,
  },
  streetTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: palette.brand,
  },
  actionWrap: {
    gap: 3,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionActor: {
    fontSize: 12.5,
    fontWeight: "600",
    color: palette.ink,
  },
  actionDesc: {
    fontSize: 12.5,
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  awardLine: {
    color: palette.win,
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    marginTop: 2,
  },
});
