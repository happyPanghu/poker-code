import { useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import * as Haptics from "expo-haptics";
import Svg, { Path } from "react-native-svg";
import {
  adviceControls,
  advicePresets,
  adviceStyleLabel,
  normalizeAdviceStyle,
  presetStyle,
  type AdviceLevel,
} from "../poker/adviceStyle";
import { useSession } from "./Session";
import { palette } from "./TableTheme";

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

const SHORT_NAMES: Record<string, string> = {
  balanced: "进退灵活",
  tightAggressive: "挑牌进攻",
  looseAggressive: "多打进攻",
  tightPassive: "挑牌谨慎",
  loosePassive: "多打跟注",
};

/** 嵌入式「我的 AI 建议打法」面板（人人可用，置于右上角设置抽屉内） */
export function AdviceStylePanel({
  onSaved,
  onLeaveRoom,
  leaveDisabled,
  leaveLabel,
}: {
  onSaved?: () => void;
  onLeaveRoom?: () => void;
  leaveDisabled?: boolean;
  leaveLabel?: string;
}) {
  const { me, run, busy, offline } = useSession();
  const [draft, setDraft] = useState(() => normalizeAdviceStyle(me?.adviceStyle));
  const [players, setPlayers] = useState(() => !!advicePresets.find(p => p.id === draft.preset)?.player);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const pending = useRef(false);
  const label = adviceStyleLabel(draft);
  const chosen = advicePresets.find((p) => p.id === draft.preset)!;

  async function apply() {
    if (pending.current || busy || offline) return;
    pending.current = true;
    setSaving(true);
    setError("");
    pulseHaptic(true);
    try {
      const result = await run("adviceStyle", { style: draft });
      if (result?.me) onSaved?.();
      else setError("未保存成功，请重试。原设置仍然有效。");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <View nativeID="advice-settings" style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.card}>
          <View style={s.cardHead}>
            <Text style={s.title}>我的 AI 建议打法</Text>
            <Text style={s.subTitle}>仅用于我的建议 · 免费</Text>
          </View>

          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="选择 AI 打法"
            style={{ gap: 12 }}
          >
            <View style={s.segments} accessibilityRole="tablist">
              {[false, true].map(value => <Pressable key={String(value)} accessibilityRole="tab" accessibilityState={{selected: players === value}} onPress={() => setPlayers(value)} style={[s.segment, players === value && s.segmentSelected]}><Text style={{fontSize:14,color:palette.ink,fontWeight:"700"}}>{value ? "牌手参考" : "常规打法"}</Text></Pressable>)}
            </View>
            {[players].map((players) => (
              <View key={String(players)} style={{ gap: 6 }}>
                <View style={s.grid}>
                  {advicePresets
                    .filter((p) => !!p.player === players)
                    .map((p) => {
                      const selected = draft.preset === p.id;
                      return (
                        <Pressable
                          key={p.id}
                          accessibilityRole="radio"
                          accessibilityState={{
                            checked: selected,
                            disabled: saving,
                          }}
                          accessibilityLabel={p.name + "，" + p.description}
                          disabled={saving}
                          onPress={() => {
                            pulseHaptic();
                            setDraft(presetStyle(p.id));
                          }}
                          style={[
                            s.preset,
                            players ? s.playerPreset : s.regularPreset,
                            selected && s.selected,
                          ]}
                        >
                          <Text
                            style={[
                              s.presetName,
                              selected && { color: palette.brand },
                            ]}
                          >
                            {p.name}
                          </Text>

                        </Pressable>
                      );
                    })}
                </View>
              </View>
            ))}
          </View>

          <View style={s.summary}>
            <Text style={s.description}>
              <Text style={{ color: palette.brand, fontWeight: "700" }}>
                {label} ·{" "}
              </Text>
              {label.includes("自定义") ? adviceControls.map(c => c.labels[draft[c.key]]).join(" · ") : chosen.short ?? SHORT_NAMES[chosen.id]}
            </Text>
          </View>
        </View>

        <View style={[s.card, expanded && s.cardExpanded]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="微调打法"
            accessibilityState={{ expanded, disabled: saving }}
            disabled={saving}
            onPress={() => setExpanded(!expanded)}
            style={s.expand}
          >
            <Text style={s.controlName}>微调打法</Text>
            <Text style={s.description}>{expanded ? "收起 ▴" : "展开 ▾"}</Text>
          </Pressable>
          {expanded && (
            <View style={s.controlsWrap}>
              {adviceControls.map((control) => (
                <View key={control.key} style={s.control}>
                  <Text
                    accessibilityHint={control.hint}
                    style={s.controlName}
                  >
                    {control.name}
                  </Text>
                  <View
                    accessibilityRole="radiogroup"
                    accessibilityLabel={control.name}
                    style={s.segments}
                  >
                    {control.labels.map((name, index) => {
                      const selected = draft[control.key] === index;
                      return (
                        <Pressable
                          key={name}
                          accessibilityRole="radio"
                          accessibilityLabel={control.name + "：" + name}
                          accessibilityHint={control.hint}
                          accessibilityState={{
                            checked: selected,
                            disabled: saving,
                          }}
                          disabled={saving}
                          onPress={() => {
                            pulseHaptic();
                            setDraft({
                              ...draft,
                              [control.key]: index as AdviceLevel,
                            });
                          }}
                          style={[s.segment, selected && s.segmentSelected]}
                        >
                          <Text
                            style={{
                              color: selected ? palette.brand : palette.inkMuted,
                              fontSize: 14,
                              fontWeight: "700",
                            }}
                          >
                            {name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View style={s.footer}>
        {!!error && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: palette.danger, fontSize: 12 }}
          >
            {error}
          </Text>
        )}
        {offline && (
          <Text style={{ color: palette.danger, fontSize: 12 }}>
            连接恢复后即可保存
          </Text>
        )}
        <View style={s.actionRow}>
          {onLeaveRoom && (
            <Pressable
              accessibilityRole="button"
              disabled={busy || saving || leaveDisabled}
              onPress={() => {
                pulseHaptic();
                onLeaveRoom();
              }}
              style={({ pressed }) => [
                s.leaveBtn,
                (busy || saving || leaveDisabled || pressed) && { opacity: 0.65 },
              ]}
            >
              <LeaveIcon color={palette.danger} />
              <Text style={s.leaveBtnText}>{leaveLabel || "离开房间"}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="应用 AI 打法"
            disabled={saving || busy || offline}
            onPress={() => void apply()}
            style={({ pressed }) => [
              s.apply,
              (saving || busy || offline) && { opacity: 0.5 },
              pressed && { opacity: 0.85 },
            ]}
          >
            <CheckIcon color="#ffffff" />
            <Text style={s.applyText}>
              {saving ? "正在保存…" : "应用打法"}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export default AdviceStylePanel;

const s = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  card: {
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 13,
    gap: 10,
    overflow: "hidden",
  },
  cardExpanded: {
    borderColor: palette.brandBorder,
  },
  cardHead: { gap: 2 },
  title: { color: palette.ink, fontSize: 15, fontWeight: "800" },
  subTitle: { color: palette.inkMuted, fontSize: 11.5 },
  sectionHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionName: { fontSize: 11.5, fontWeight: "700", color: palette.inkMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: {
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 7,
    paddingHorizontal: 2,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.canvas,
  },
  playerPreset: {
    width: "31.8%",
    minHeight: 50,
    borderColor: "#edd199",
    backgroundColor: palette.goldSoft,
  },
  regularPreset: { width: "48%", minHeight: 44 },
  selected: { borderColor: palette.brand, backgroundColor: palette.brandSoft },
  presetName: { fontSize: 13, fontWeight: "700", color: palette.ink },
  tileHint: {
    fontSize: 10,
    lineHeight: 14,
    color: palette.inkMuted,
    textAlign: "center",
  },
  description: { fontSize: 12, lineHeight: 18, color: palette.inkMuted },
  summary: {
    backgroundColor: palette.canvas,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  reference: { fontSize: 10.5, lineHeight: 14, color: palette.gold },
  expand: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  controlsWrap: {
    gap: 10,
    marginHorizontal: -13,
    marginBottom: -13,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#f3f7ff",
    borderTopWidth: 1,
    borderTopColor: "#dce6fa",
  },
  control: { flexDirection: "row", alignItems: "center", gap: 10 },
  controlName: { color: palette.ink, fontSize: 13, fontWeight: "700" },
  segments: {
    flex: 1,
    flexDirection: "row",
    gap: 2,
    borderRadius: 8,
    backgroundColor: palette.subtle,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 7,
  },
  segmentSelected: { backgroundColor: palette.surface },
  footer: {
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
  },
  actionRow: { flexDirection: "row", gap: 10 },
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
    gap: 6,
    paddingHorizontal: 10,
  },
  leaveBtnText: { fontSize: 14, fontWeight: "700", color: palette.danger },
  apply: {
    flex: 1.45,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: palette.brand,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  applyText: { color: "#ffffff", fontSize: 14.5, fontWeight: "800" },
});
