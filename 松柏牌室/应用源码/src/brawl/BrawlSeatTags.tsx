import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { BrawlSeatInfo, BrawlTier } from "./types";

const TIER_COLORS: Record<BrawlTier, { bg: string; border: string; text: string }> = {
  silver: { bg: "rgba(35, 52, 82, 0.92)", border: "#9db4d8", text: "#e2eeff" },
  gold: { bg: "rgba(74, 52, 12, 0.92)", border: "#f5c85c", text: "#ffe7a3" },
  prismatic: { bg: "rgba(68, 24, 92, 0.92)", border: "#e09eff", text: "#f6d9ff" },
};

/** 仅在大乱斗房间内渲染在座位下的微型海克斯与鱿鱼状态标 */
export function BrawlSeatTags({ info }: { info?: BrawlSeatInfo }) {
  if (!info) return null;
  const hasStreakWarn = info.lossStreak >= 3;
  const hasAny =
    Boolean(info.card) ||
    hasStreakWarn ||
    Boolean(info.penalty) ||
    info.bombCountdown != null ||
    info.silenced;
  if (!hasAny) return null;

  const cardStyle = info.card ? TIER_COLORS[info.card.tier] : null;
  return (
    <View pointerEvents="none" style={s.wrap}>
      {info.card && cardStyle && (
        <View
          style={[
            s.pill,
            { backgroundColor: cardStyle.bg, borderColor: cardStyle.border },
          ]}
        >
          <Text numberOfLines={1} style={[s.text, { color: cardStyle.text }]}>
            {info.card.category === "squid" ? "☠" : "⚡"}
            {info.card.name}·{info.card.remainingHands}局
          </Text>
        </View>
      )}
      {info.bombCountdown != null && (
        <View style={[s.pill, s.dangerPill]}>
          <Text numberOfLines={1} style={s.dangerText}>
            💣{info.bombCountdown}局
          </Text>
        </View>
      )}
      {info.silenced && (
        <View style={[s.pill, s.silencePill]}>
          <Text numberOfLines={1} style={s.silenceText}>
            🔇禁加注
          </Text>
        </View>
      )}
      {info.penalty ? (
        <View style={[s.pill, s.dangerPill]}>
          <Text numberOfLines={1} style={s.dangerText}>
            ☠{info.penalty === "open_card" ? "明牌受刑" : info.penalty === "fast_clock" ? "极速受刑" : "炸弹受刑"}
          </Text>
        </View>
      ) : hasStreakWarn ? (
        <View style={[s.pill, s.warnPill]}>
          <Text numberOfLines={1} style={s.warnText}>
            连败 {info.lossStreak}/{info.squidThreshold}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 2,
    marginTop: 2,
    maxWidth: 112,
  },
  pill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    borderWidth: 1,
  },
  text: { fontSize: 9, lineHeight: 12, fontWeight: "800" },
  warnPill: {
    backgroundColor: "rgba(92, 34, 18, 0.9)",
    borderColor: "#ff9b6a",
  },
  warnText: { fontSize: 9, lineHeight: 12, fontWeight: "800", color: "#ffd5bf" },
  dangerPill: {
    backgroundColor: "rgba(116, 16, 28, 0.94)",
    borderColor: "#ff6b7a",
  },
  dangerText: { fontSize: 9, lineHeight: 12, fontWeight: "900", color: "#ffd7dc" },
  silencePill: {
    backgroundColor: "rgba(56, 26, 84, 0.92)",
    borderColor: "#c896ff",
  },
  silenceText: { fontSize: 9, lineHeight: 12, fontWeight: "800", color: "#edd9ff" },
});
