import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { useSession } from "./Session";
import { Empty, Group, Heading } from "./Shell";
import { Button } from "./ui";
import { cardShadow, palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

const CATEGORIES = ["功能建议", "牌桌异常", "充值与道具", "违规举报", "其他"] as const;

export default function FeedbackView() {
  const { me, run, busy, notice } = useSession();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("功能建议");
  const [content, setContent] = useState("");

  if (!me) return null;

  const trimmed = content.trim();
  const fullReason = `[${category}] ${trimmed}`;
  const valid = trimmed.length >= 2 && fullReason.length <= 200;
  const reports = [...(me.myReports ?? [])].reverse();

  async function submit() {
    if (!valid || busy) return;
    const res = await run("report", { reason: fullReason });
    if (res) {
      setContent("");
      notice("反馈已提交，感谢您的宝贵意见");
    }
  }

  return (
    <View style={s.wrap}>
      <View style={s.formCard}>
        <Text style={s.label}>问题类型</Text>
        <View style={s.chips}>
          {CATEGORIES.map((c) => {
            const active = c === category;
            return (
              <Pressable
                key={c}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setCategory(c)}
                style={[s.chip, active && s.chipActive]}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={s.labelRow}>
          <Text style={s.label}>详细描述</Text>
          <Text style={s.counter}>{fullReason.length}/200</Text>
        </View>
        <TextInput
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={190}
          placeholder="请描述您遇到的问题或优化建议（2–190 字），提交后运营团队会在后台查看并回复您。"
          placeholderTextColor={palette.inkDim}
          style={s.input}
          textAlignVertical="top"
        />

        <Button
          primary
          disabled={!valid || busy}
          title={busy ? "正在提交…" : "提交反馈"}
          press={() => void submit()}
        />
      </View>

      <Heading title="我的反馈记录" value={`${reports.length} 条`} />
      <Group>
        {reports.length ? (
          reports.map((item, idx) => (
            <View
              key={item.id}
              style={[s.item, idx > 0 && s.itemBorder]}
            >
              <View style={s.itemTop}>
                <View
                  style={[
                    s.statusBadge,
                    item.reply ? s.statusDone : s.statusPending,
                  ]}
                >
                  <Text
                    style={[
                      s.statusText,
                      item.reply ? s.statusDoneText : s.statusPendingText,
                    ]}
                  >
                    {item.reply ? "已回复" : "处理中"}
                  </Text>
                </View>
                <Text style={s.time}>
                  {new Date(item.at).toLocaleString("zh-CN", { hour12: false })}
                </Text>
              </View>
              <Text style={s.reason}>{item.reason}</Text>
              {!!item.reply && (
                <View style={s.replyBox}>
                  <Text style={s.replyLabel}>官方回复</Text>
                  <Text style={s.replyText}>{item.reply}</Text>
                </View>
              )}
            </View>
          ))
        ) : (
          <Empty
            icon="invite"
            title="暂无反馈记录"
            sub="您提交的建议或问题及官方回复都会显示在这里。"
          />
        )}
      </Group>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  formCard: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    padding: 16,
    gap: 12,
    ...cardShadow,
    ...webGlass(false, 22),
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  label: {
    fontSize: 13.5,
    fontWeight: "700",
    color: palette.ink,
  },
  counter: {
    fontSize: 12,
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: palette.subtle,
    borderWidth: 1,
    borderColor: "transparent",
  },
  chipActive: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brandBorder,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  chipTextActive: {
    color: palette.brand,
    fontWeight: "700",
  },
  input: {
    minHeight: 112,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.lineStrong,
    backgroundColor: "rgba(255, 255, 255, 0.85)",
    padding: 12,
    fontSize: 16,
    lineHeight: 21,
    color: palette.ink,
  },
  item: {
    padding: 15,
    gap: 8,
  },
  itemBorder: {
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  itemTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPending: {
    backgroundColor: palette.goldSoft,
  },
  statusDone: {
    backgroundColor: palette.brandSoft,
  },
  statusText: { fontSize: 11, fontWeight: "800" },
  statusPendingText: { color: palette.gold },
  statusDoneText: { color: palette.brand },
  time: {
    fontSize: 11.5,
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
  reason: {
    fontSize: 14,
    lineHeight: 20,
    color: palette.ink,
  },
  replyBox: {
    backgroundColor: palette.brandSoft,
    borderRadius: 12,
    padding: 11,
    gap: 3,
  },
  replyLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: palette.brand,
  },
  replyText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: palette.ink,
  },
});
