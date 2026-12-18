import React, { useState } from "react";
import { Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { useSession } from "./Session";
import { Button } from "./ui";
import { generateNickname } from "./nicknames";
import { cardShadow, palette } from "./TableTheme";

function NicknameForm({
  required,
  initialValue,
  onClose,
}: {
  required: boolean;
  initialValue: string;
  onClose?: () => void;
}) {
  const { run, busy, offline } = useSession();
  const [value, setValue] = useState(() => initialValue.trim() || generateNickname());
  const [error, setError] = useState("");

  const trimmed = value.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 10;

  async function submit() {
    if (!valid || busy || offline) return;
    setError("");
    const res = await run("nickname", { nickname: trimmed });
    if (res) {
      onClose?.();
    } else {
      setError("保存失败，请检查昵称（2–10 字）后重试");
    }
  }

  return (
    <View style={s.overlay}>
      {!required && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭昵称弹窗"
          style={StyleSheet.absoluteFill}
          onPress={() => onClose?.()}
        />
      )}
      <View style={s.card} accessibilityViewIsModal>
        <View style={s.head}>
          <Text accessibilityRole="header" style={s.title}>
            {required ? "先起个牌桌昵称吧" : "修改昵称"}
          </Text>
          <Text style={s.sub}>
            牌桌与战绩仅展示昵称，不会显示你的登录账号。已为你随机准备一个，也可自由修改。
          </Text>
        </View>

        <View style={s.inputWrap}>
          <TextInput
            accessibilityLabel="牌桌昵称"
            value={value}
            onChangeText={(text) => {
              setValue(text.slice(0, 10));
              setError("");
            }}
            placeholder="输入 2–10 字昵称"
            placeholderTextColor={palette.inkDim}
            maxLength={10}
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            style={s.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="随机换一个昵称"
            onPress={() => {
              setValue(generateNickname(value));
              setError("");
            }}
            style={({ pressed }) => [s.diceBtn, pressed && { opacity: 0.72 }]}
          >
            <Text style={s.diceText}>随机换</Text>
          </Pressable>
        </View>

        <View style={s.metaRow}>
          <Text style={error ? s.err : s.hint}>
            {error || "2–10 字，牌桌过长会自动精简显示"}
          </Text>
          <Text style={s.count}>{trimmed.length}/10</Text>
        </View>

        <View style={s.actions}>
          {!required && (
            <View style={{ flex: 1 }}>
              <Button title="取消" press={() => onClose?.()} />
            </View>
          )}
          <View style={{ flex: 1.5 }}>
            <Button
              primary
              disabled={busy || offline || !valid}
              title={busy ? "保存中…" : required ? "确认并使用" : "保存昵称"}
              press={() => void submit()}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

export function NicknameDialog({
  visible,
  required = false,
  initialValue = "",
  onClose,
}: {
  visible: boolean;
  required?: boolean;
  initialValue?: string;
  onClose?: () => void;
}) {
  if (!visible) return null;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!required) onClose?.();
      }}
    >
      <NicknameForm required={required} initialValue={initialValue} onClose={onClose} />
    </Modal>
  );
}

/** 登录后若账号尚未设置昵称，自动弹出强制引导，并预填趣味随机昵称 */
export function NicknameGate() {
  const { me, restored, synced } = useSession();
  const needsNickname = restored && synced && !!me && !me.nickname?.trim();
  return <NicknameDialog visible={needsNickname} required />;
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: "rgba(9, 21, 43, 0.58)",
  },
  card: {
    width: "100%",
    maxWidth: 370,
    backgroundColor: palette.surface,
    borderRadius: 20,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: palette.line,
    ...cardShadow,
  },
  head: { gap: 6 },
  title: { fontSize: 19, fontWeight: "800", color: palette.ink },
  sub: { fontSize: 13, lineHeight: 19, color: palette.inkMuted },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: palette.brandBorder,
    backgroundColor: palette.canvas,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: "700",
    color: palette.ink,
  },
  diceBtn: {
    minHeight: 46,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: palette.brandSoft,
    borderWidth: 1,
    borderColor: palette.brandBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  diceText: { fontSize: 13, fontWeight: "800", color: palette.brand },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  hint: { fontSize: 12, color: palette.inkMuted, flex: 1 },
  err: { fontSize: 12, fontWeight: "700", color: palette.danger, flex: 1 },
  count: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 2 },
});
