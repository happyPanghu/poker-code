import React, { useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "../online/HapticPressable";
import { useSession } from "../online/Session";
import { serverNow } from "../online/client";
import type { Profile, Room } from "../online/types";
import type { BrawlTier } from "./types";

const TIER_META: Record<BrawlTier, { label: string; bg: string; border: string; accent: string }> = {
  silver: { label: "白银", bg: "#172742", border: "#8fa8cc", accent: "#dbeafe" },
  gold: { label: "黄金", bg: "#3a2909", border: "#f5c85c", accent: "#ffe08a" },
  prismatic: { label: "棱彩", bg: "#31144a", border: "#df9cff", accent: "#f3d4ff" },
};

/** 独立海克斯大乱斗牌桌覆盖层：仅在 room.gameMode === "brawl" 时挂载，与经典房间零耦合 */
export default function BrawlOverlay({
  room,
  me,
  now,
}: {
  room: Room;
  me: Profile;
  now: number;
}) {
  const { run, busy, offline } = useSession();
  const [castingModal, setCastingModal] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState("");
  const [selectedChoice, setSelectedChoice] = useState<"red" | "black">("red");

  const brawl = room.brawl;
  const activeOpponents = useMemo(() => {
    const t = room.hand;
    if (!t || t.street === "done") return [];
    return t.seats
      .filter((seat, i) => i !== t.pos && !seat.folded && seat.id)
      .map((seat) => ({ id: seat.id!, name: seat.name }));
  }, [room.hand]);

  if (room.gameMode !== "brawl" || !brawl) return null;

  const latestEvent = brawl.events?.at(-1);
  const showBanner = Boolean(latestEvent && now - latestEvent.at < 4800);
  const draft = brawl.draft;
  const draftSeconds = draft ? Math.max(0, Math.ceil((draft.until - serverNow()) / 1000)) : 0;
  const myCard = brawl.myCard;
  const suitEntries = Object.entries(brawl.suitPeeks ?? {});

  async function pickCard(cardId: string) {
    if (busy || offline) return;
    await run("brawlPick", { room: room.id, card: cardId });
  }

  async function castNow(args: Record<string, unknown> = {}) {
    if (busy || offline) return;
    const res = await run("brawlCast", { room: room.id, ...args });
    if (res) {
      setCastingModal(false);
      setSelectedTarget("");
    }
  }

  function handleSkillPress() {
    if (!myCard?.canCast || busy || offline) return;
    if (myCard.needsTarget || myCard.needsChoice) {
      setSelectedTarget(activeOpponents[0]?.id ?? "");
      setSelectedChoice("red");
      setCastingModal(true);
      return;
    }
    void castNow();
  }

  const cardTier = myCard ? TIER_META[myCard.tier] : null;

  return (
    <>
      {/* 左下角大乱斗充能状态条（避开顶部中间对手座位，2-9 人桌全尺寸零重叠） */}
      <View pointerEvents="none" style={s.modeCorner}>
        <View style={s.modePill}>
          <Text numberOfLines={1} style={s.modePillText}>
            ⚡ {draft ? `选卡 ${draftSeconds}s` : brawl.nextDraftIn <= 0 ? "下局发卡" : `${brawl.nextDraftIn}局后发卡`}
          </Text>
        </View>
      </View>

      {/* 全桌技能 / 鱿鱼惩罚播报横幅 */}
      {showBanner && latestEvent && (
        <View pointerEvents="none" style={s.bannerWrap}>
          <View
            style={[
              s.banner,
              latestEvent.kind === "squid" && s.bannerSquid,
              latestEvent.kind === "recover" && s.bannerRecover,
            ]}
          >
            <Text style={s.bannerText}>{latestEvent.text}</Text>
          </View>
        </View>
      )}

      {/* 私人透视结果条（仅本人可见） */}
      {suitEntries.length > 0 && (
        <View pointerEvents="none" style={s.peekWrap}>
          {suitEntries.map(([uid, suitText]) => {
            const target = room.members.find((m) => m.id === uid);
            return (
              <View key={uid} style={s.peekChip}>
                <Text style={s.peekText}>
                  👁️ 透视 {target?.name ?? "对手"} 第1张：{suitText}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {/* 右下角本人当前持有技能卡浮标（限 1 张，过期/用完自动消失） */}
      {myCard && cardTier && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`海克斯技能 ${myCard.name}，剩余 ${myCard.remainingHands} 局 ${myCard.remainingUses} 次`}
          disabled={!myCard.canCast || busy || offline}
          onPress={handleSkillPress}
          style={({ pressed }) => [
            s.skillDock,
            {
              backgroundColor: cardTier.bg,
              borderColor: myCard.canCast ? cardTier.border : "rgba(180, 200, 230, 0.25)",
              opacity: myCard.canCast ? (pressed ? 0.8 : 1) : 0.72,
            },
          ]}
        >
          <Text numberOfLines={1} style={[s.skillTitle, { color: cardTier.accent }]}>
            {myCard.category === "squid" ? "☠ " : "⚡ "}
            {myCard.name}
          </Text>
          <Text numberOfLines={1} style={s.skillMeta}>
            {myCard.kind === "passive"
              ? `被动 · 剩${myCard.remainingHands}局`
              : myCard.canCast
                ? `点击发动 · 剩${myCard.remainingUses}次/${myCard.remainingHands}局`
                : myCard.usedThisHand
                  ? `本手已用 · 剩${myCard.remainingHands}局`
                  : `待时机 · 剩${myCard.remainingHands}局`}
          </Text>
        </Pressable>
      )}

      {/* 12 秒 4 选 1 海克斯选卡弹窗 */}
      <Modal visible={Boolean(draft && draft.offers.length > 0 && !draft.picked)} transparent animationType="fade">
        <View style={s.modalScrim}>
          <View style={s.draftBox}>
            <View style={s.draftHead}>
              <Text style={s.draftTitle}>⚡ 第 {draft?.round} 波海克斯技能卡</Text>
              <View style={s.timerPill}>
                <Text style={s.timerText}>{draftSeconds}s</Text>
              </View>
            </View>
            <Text style={s.draftSub}>
              4 选 1（仅有效 2–3 局，过期或下波刷新即作废）· 含鱿鱼惩罚高能卡
            </Text>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={s.cardList}>
              {draft?.offers.map((c) => {
                const tm = TIER_META[c.tier];
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={`选择技能卡 ${c.name}`}
                    disabled={busy || offline}
                    onPress={() => void pickCard(c.id)}
                    style={({ pressed }) => [
                      s.draftCard,
                      { backgroundColor: tm.bg, borderColor: tm.border },
                      pressed && { opacity: 0.82, transform: [{ scale: 0.985 }] },
                    ]}
                  >
                    <View style={s.draftCardHead}>
                      <Text style={[s.draftCardName, { color: tm.accent }]}>
                        {c.category === "squid" ? "☠ " : "⚡ "}
                        {c.name}
                      </Text>
                      <View style={s.tagGroup}>
                        {c.category === "squid" && (
                          <Text style={s.squidTag}>鱿鱼卡</Text>
                        )}
                        <Text style={[s.tierTag, { borderColor: tm.border, color: tm.accent }]}>
                          {tm.label} · {c.durationHands}局/{c.maxUses}次
                        </Text>
                      </View>
                    </View>
                    <Text style={s.draftCardDesc}>{c.desc}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* 选完卡等待其他队友提示 */}
      {draft && draft.picked && (
        <View pointerEvents="none" style={s.waitingDraft}>
          <Text style={s.waitingDraftText}>
            ⚡ 已选卡，等待队友选择（{draft.pickedCount}/{draft.total} · {draftSeconds}s）
          </Text>
        </View>
      )}

      {/* 指定对手 / 玻璃桥红黑选择弹窗 */}
      <Modal
        visible={castingModal && Boolean(myCard)}
        transparent
        animationType="fade"
        onRequestClose={() => setCastingModal(false)}
      >
        <View style={s.modalScrim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCastingModal(false)} />
          <View style={s.castBox}>
            <Text style={s.draftTitle}>
              {myCard?.category === "squid" ? "☠ " : "⚡ "}
              发动【{myCard?.name}】
            </Text>
            <Text style={s.draftSub}>{myCard?.desc}</Text>

            {myCard?.needsTarget && (
              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>选择在局目标对手</Text>
                <View style={s.targetRow}>
                  {activeOpponents.map((op) => {
                    const active = selectedTarget === op.id;
                    return (
                      <Pressable
                        key={op.id}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        onPress={() => setSelectedTarget(op.id)}
                        style={[s.targetChip, active && s.targetChipActive]}
                      >
                        <Text style={[s.targetText, active && s.targetTextActive]}>
                          {op.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {myCard?.needsChoice === "red_black" && (
              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>押注目标第 1 张底牌颜色</Text>
                <View style={s.targetRow}>
                  {(
                    [
                      ["red", "♥♦ 押红牌"],
                      ["black", "♠♣ 押黑牌"],
                    ] as const
                  ).map(([val, label]) => {
                    const active = selectedChoice === val;
                    return (
                      <Pressable
                        key={val}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        onPress={() => setSelectedChoice(val)}
                        style={[s.targetChip, active && s.targetChipActive]}
                      >
                        <Text style={[s.targetText, active && s.targetTextActive]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={s.castBtns}>
              <Pressable onPress={() => setCastingModal(false)} style={s.cancelBtn}>
                <Text style={s.cancelBtnText}>取消</Text>
              </Pressable>
              <Pressable
                disabled={busy || (Boolean(myCard?.needsTarget) && !selectedTarget)}
                onPress={() =>
                  void castNow({
                    ...(myCard?.needsTarget ? { to: selectedTarget } : {}),
                    ...(myCard?.needsChoice === "red_black" ? { choice: selectedChoice } : {}),
                  })
                }
                style={[
                  s.confirmBtn,
                  (busy || (Boolean(myCard?.needsTarget) && !selectedTarget)) && { opacity: 0.45 },
                ]}
              >
                <Text style={s.confirmBtnText}>确认发动</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  modeCorner: {
    position: "absolute",
    bottom: 6,
    left: 8,
    maxWidth: 118,
    zIndex: 8,
  },
  modePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(38, 18, 66, 0.86)",
    borderWidth: 1,
    borderColor: "rgba(223, 156, 255, 0.48)",
  },
  modePillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#f2d6ff",
  },
  bannerWrap: {
    position: "absolute",
    top: 6,
    left: 14,
    right: 14,
    alignItems: "center",
    zIndex: 15,
  },
  banner: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: "rgba(18, 28, 58, 0.94)",
    borderWidth: 1.5,
    borderColor: "#ffd66b",
  },
  bannerSquid: {
    backgroundColor: "rgba(84, 14, 24, 0.95)",
    borderColor: "#ff6b7a",
  },
  bannerRecover: {
    backgroundColor: "rgba(14, 62, 42, 0.95)",
    borderColor: "#5ef2a8",
  },
  bannerText: {
    color: "#fff8e8",
    fontSize: 12.5,
    fontWeight: "800",
    textAlign: "center",
  },
  peekWrap: {
    position: "absolute",
    right: 8,
    bottom: 50,
    alignItems: "flex-end",
    gap: 4,
    zIndex: 11,
  },
  peekChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: "rgba(14, 28, 56, 0.92)",
    borderWidth: 1,
    borderColor: "#6ec6ff",
  },
  peekText: { fontSize: 10.5, fontWeight: "800", color: "#d8f0ff" },
  skillDock: {
    position: "absolute",
    right: 8,
    bottom: 6,
    maxWidth: 118,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 11,
    borderWidth: 1.5,
    zIndex: 12,
    gap: 1,
  },
  skillTitle: { fontSize: 11, fontWeight: "900" },
  skillMeta: { fontSize: 9.5, fontWeight: "700", color: "#dce8ff" },
  waitingDraft: {
    position: "absolute",
    top: "44%",
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(24, 18, 48, 0.92)",
    borderWidth: 1,
    borderColor: "#df9cff",
    zIndex: 14,
  },
  waitingDraftText: { color: "#f3d4ff", fontSize: 13, fontWeight: "800" },
  modalScrim: {
    flex: 1,
    backgroundColor: "rgba(6, 12, 26, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  draftBox: {
    width: "100%",
    maxWidth: 390,
    backgroundColor: "#0e1a33",
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "rgba(223, 156, 255, 0.55)",
    padding: 16,
    gap: 10,
  },
  draftHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  draftTitle: { fontSize: 17, fontWeight: "900", color: "#fff5df" },
  timerPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#e03131",
  },
  timerText: {
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  draftSub: { fontSize: 12, lineHeight: 18, color: "#a9bddb" },
  cardList: { gap: 8 },
  draftCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 5,
  },
  draftCardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  draftCardName: { fontSize: 15, fontWeight: "900" },
  tagGroup: { flexDirection: "row", alignItems: "center", gap: 4 },
  squidTag: {
    fontSize: 10,
    fontWeight: "900",
    color: "#ffd7dc",
    backgroundColor: "#8f1628",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  tierTag: {
    fontSize: 10,
    fontWeight: "800",
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  draftCardDesc: { fontSize: 12, lineHeight: 17, color: "#dce6f7" },
  castBox: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#0f1c38",
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "#f5c85c",
    padding: 16,
    gap: 12,
  },
  fieldLabel: { fontSize: 12.5, fontWeight: "700", color: "#ffd66b" },
  targetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  targetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(180, 205, 240, 0.3)",
    backgroundColor: "#17294d",
  },
  targetChipActive: {
    borderColor: "#ffd66b",
    backgroundColor: "#3d2c08",
  },
  targetText: { fontSize: 13, fontWeight: "700", color: "#d6e5ff" },
  targetTextActive: { color: "#ffe28a" },
  castBtns: { flexDirection: "row", gap: 8, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: "#1d3158",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: { color: "#c2d6f4", fontSize: 14, fontWeight: "700" },
  confirmBtn: {
    flex: 1.5,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: "#e5a01d",
    alignItems: "center",
    justifyContent: "center",
  },
  confirmBtnText: { color: "#2b1903", fontSize: 14, fontWeight: "900" },
});
