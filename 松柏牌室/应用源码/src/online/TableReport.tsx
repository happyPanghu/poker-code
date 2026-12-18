import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { request } from "./client";
import { useSession } from "./Session";
import { Button, Copy } from "./ui";
import HistoryDrawer from "./HistoryDrawer";
import { palette } from "./TableTheme";
import Portrait from "./Portrait";
import BrandLoading from "./BrandLoading";
import type { Room, RoomReport } from "./types";

/** 统一红赢绿输（红正绿负） */
function netColor(net: number) {
  if (net > 0) return palette.win;
  if (net < 0) return palette.loss;
  return palette.inkMuted;
}

export default function TableReport({
  room,
  mode,
  initialHand = "",
}: {
  room: Pick<Room, "id" | "title" | "version"> & Partial<Pick<Room, "members">>;
  mode: "history" | "scores" | "final";
  initialHand?: string;
  light?: boolean;
}) {
  const [seatedOnly, filterSeated] = useState(false);
  const { token, me } = useSession();
  const [data, setData] = useState<RoomReport | null>(null);
  const [error, setError] = useState(false);
  const [more, reload] = useState(0);

  useEffect(() => {
    let live = true;
    void request(
      mode === "final" ? "finalScores" : "roomReport",
      { room: room.id },
      token,
    )
      .then((v) => {
        const report =
          v.report ?? (v.scores && { scores: v.scores, hands: [], number: 0 });
        if (live && report) {
          setData(report);
          setError(false);
        }
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [room.id, room.version, token, more, mode]);

  if (error)
    return (
      <>
        <Copy>暂时无法读取桌内记录</Copy>
        <Button title="重试" press={() => reload(more + 1)} />
      </>
    );
  if (!data) return <BrandLoading compact label="正在读取牌桌记录…" />;

  if (mode === "scores") {
    const members = room.members ?? [];
    const seated = new Set(members.filter((m) => !m.watching).map((m) => m.id));
    const observers = members.filter((m) => m.watching);
    const counts = new Map<string, number>();
    for (const hand of data.hands) {
      for (const seat of hand.seats) {
        counts.set(seat.uid, (counts.get(seat.uid) ?? 0) + 1);
      }
    }
    const rows = data.scores.filter((row) => !seatedOnly || seated.has(row.id));
    return (
      <View style={{ gap: 10 }}>
        <View style={report.summaryBar}>
          <Text style={report.summaryText}>
            共 {data.scores.length} 人参与 · 已打 {data.number} 手
          </Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: seatedOnly }}
            onPress={() => filterSeated(!seatedOnly)}
            style={[report.filterPill, seatedOnly && report.filterPillOn]}
          >
            <Text
              style={[
                report.filterText,
                seatedOnly && { color: palette.brand, fontWeight: "700" },
              ]}
            >
              {seatedOnly ? "✓ 仅看在座" : "仅看在座"}
            </Text>
          </Pressable>
        </View>

        <View style={report.card}>
          {rows.length === 0 ? (
            <View style={{ padding: 18, alignItems: "center" }}>
              <Text style={report.muted}>暂无玩家盈亏记录</Text>
            </View>
          ) : (
            rows.map((row, index) => {
              const isMvp = index === 0 && row.net > 0;
              const handCount = counts.get(row.id) ?? 0;
              return (
                <View
                  key={row.id}
                  style={[report.rankRow, index > 0 && report.rankDivider]}
                >
                  <View
                    style={[
                      report.rankBadge,
                      isMvp && report.rankBadgeGold,
                      index === 1 && report.rankBadgeSilver,
                      index === 2 && report.rankBadgeBronze,
                    ]}
                  >
                    <Text
                      style={[
                        report.rankNum,
                        isMvp && { color: "#8a5609" },
                      ]}
                    >
                      {index + 1}
                    </Text>
                  </View>
                  <Portrait id={row.id} choice={row.avatar} size={36} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={report.nameLine}>
                      <Text numberOfLines={1} style={report.playerName}>
                        {row.name}
                        {row.id === me?.id ? "（我）" : ""}
                      </Text>
                      {isMvp && (
                        <View style={report.mvpPill}>
                          <Text style={report.mvpPillText}>★ MVP</Text>
                        </View>
                      )}
                      {!seated.has(row.id) && (
                        <Text style={report.leftTag}>已离座</Text>
                      )}
                    </View>
                    <Text numberOfLines={1} style={report.subMeta}>
                      带入 {row.brought.toLocaleString("zh-CN")} ·{" "}
                      {row.active
                        ? `桌上 ${row.stack.toLocaleString("zh-CN")}`
                        : `已退 ${row.returned.toLocaleString("zh-CN")}`}
                      {handCount > 0 ? ` · ${handCount}手` : ""}
                    </Text>
                  </View>
                  <Text
                    style={[report.netBig, { color: netColor(row.net) }]}
                  >
                    {row.net > 0 ? "+" : ""}
                    {row.net.toLocaleString("zh-CN")}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        {observers.length > 0 && (
          <View style={report.obsCard}>
            <Text style={report.muted}>
              旁观（{observers.length}）：
              {observers.map((m) => m.name).join("、")}
            </Text>
          </View>
        )}
      </View>
    );
  }

  if (mode === "final") {
    return (
      <>
        <Copy>按房间整体净盈亏排序（红赢绿输）</Copy>
        {data.scores.map((row, index) => (
          <View
            key={row.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderColor: palette.line,
            }}
          >
            <Text
              style={{
                width: 20,
                color: index === 0 ? palette.brand : palette.inkMuted,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {index + 1}
            </Text>
            <Portrait id={row.id} choice={row.avatar} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{ color: palette.ink, fontWeight: "700", fontSize: 14 }}
              >
                {row.name}
                {row.id === me?.id ? "（我）" : ""}
              </Text>
              <Text style={{ color: palette.inkMuted, fontSize: 12 }}>
                {row.active ? "桌上 " + row.stack : "已离桌"} · 带入{" "}
                {row.brought} · 已退 {row.returned}
              </Text>
            </View>
            <Text
              style={{
                color: netColor(row.net),
                fontWeight: "800",
                fontSize: 18,
                fontVariant: ["tabular-nums"],
              }}
            >
              {row.net > 0 ? "+" : ""}
              {row.net.toLocaleString("zh-CN")}
            </Text>
          </View>
        ))}
      </>
    );
  }
  return <HistoryDrawer hands={data.hands} initialHand={initialHand} />;
}

const report = StyleSheet.create({
  summaryBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  summaryText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  filterPill: {
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
  },
  filterPillOn: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brandBorder,
  },
  filterText: { fontSize: 11.5, color: palette.inkMuted, fontWeight: "600" },
  card: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 12,
    overflow: "hidden",
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 11,
  },
  rankDivider: { borderTopWidth: 1, borderTopColor: palette.line },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: palette.subtle,
    alignItems: "center",
    justifyContent: "center",
  },
  rankBadgeGold: {
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#f0d394",
  },
  rankBadgeSilver: { backgroundColor: "#e6ecf5" },
  rankBadgeBronze: { backgroundColor: "#f3ebe2" },
  rankNum: {
    fontSize: 12,
    fontWeight: "800",
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  playerName: {
    fontSize: 14,
    fontWeight: "700",
    color: palette.ink,
    flexShrink: 1,
  },
  mvpPill: {
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#f0d394",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  mvpPillText: { fontSize: 9.5, fontWeight: "800", color: palette.gold },
  leftTag: {
    fontSize: 10,
    color: palette.inkDim,
    backgroundColor: palette.subtle,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  subMeta: {
    fontSize: 11.5,
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  netBig: {
    fontSize: 17,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  obsCard: {
    backgroundColor: palette.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  muted: { color: palette.inkMuted, fontSize: 12 },
});
