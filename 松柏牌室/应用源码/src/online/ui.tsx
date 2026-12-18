import React from "react";
import { club, useTableTheme } from "./TableTheme";
import ButtonSurface from "./ButtonSurface";
import { Text, TextInput, View, StyleSheet } from "react-native";
import { Pressable } from "./HapticPressable";

export function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const dark = useTableTheme();
  return (
    <View
      style={[
        s.panel,
        dark && {
          backgroundColor: club.inset,
          borderColor: club.line,
          padding: 11,
        },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[s.heading, dark && { color: club.gold, fontSize: 15 }]}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
export function Field({
  label,
  value,
  change,
  number = false,
  secret = false,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  number?: boolean;
  secret?: boolean;
}) {
  const dark = useTableTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[s.label, dark && { color: club.dim }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        style={[
          s.input,
          dark && {
            color: club.text,
            backgroundColor: club.surface,
            borderColor: club.line,
          },
        ]}
        secureTextEntry={secret}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={number ? "number-pad" : "default"}
      />
    </View>
  );
}
export function Copy({ children }: { children: React.ReactNode }) {
  const dark = useTableTheme();
  return (
    <Text selectable style={[s.copy, dark && { color: club.dim }]}>
      {children}
    </Text>
  );
}
export const Row = ({ children }: { children: React.ReactNode }) => (
  <View style={s.row}>{children}</View>
);
export function Choice({
  value,
  label,
  change,
}: {
  value: boolean;
  label: string;
  change: () => void;
}) {
  const dark = useTableTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={change}
      style={s.choice}
    >
      <Text style={[s.copy, { flex: 1 }, dark && { color: club.text }]}>
        {label}
      </Text>
      <View
        pointerEvents="none"
        style={[
          s.switchTrack,
          { backgroundColor: value ? "#1c57d9" : "#c8d2e3" },
        ]}
      >
        <View
          style={[
            s.switchThumb,
            value && { transform: [{ translateX: 18 }] },
          ]}
        />
      </View>
    </Pressable>
  );
}
export type Run = (
  op: string,
  args?: Record<string, unknown>,
) => Promise<import("./types").Result | undefined>;
export const statusName = (x: string) =>
  ({
    waiting: "等待中",
    playing: "进行中",
    paused: "已暂停",
    closing: "本手后关闭",
    preflop: "翻牌前",
    flop: "翻牌",
    turn: "转牌",
    river: "河牌",
    done: "结算",
  })[x] || x;
export const actionName = (x: string) =>
  ({
    fold: "弃牌",
    call: "跟注",
    check: "过牌",
    raise: "加注",
  })[x] || x;

export function Button({
  title,
  press,
  primary = false,
  disabled = false,
}: {
  title: string;
  press: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const dark = useTableTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.button,
        primary && { backgroundColor: "#1c57d9", borderColor: "#1c57d9" },
        dark && {
          backgroundColor: primary ? "#1c57d9" : club.raised,
          borderColor: primary ? "#5b92ff" : club.line,
          borderRadius: 10,
        },
        (disabled || pressed) && { opacity: 0.52 },
      ]}
    >
      {dark && <ButtonSurface tone={primary ? "blue" : "slate"} />}
      <Text
        style={{
          color: dark
            ? "#ffffff"
            : primary
              ? "#fff"
              : "#1c57d9",
          fontSize: 14,
          fontWeight: "700",
          textAlign: "center",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  panel: {
    padding: 15,
    gap: 11,
    backgroundColor: "white",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dfe5f0",
  },
  heading: { color: "#121c2d", fontSize: 17, fontWeight: "800" },
  label: { color: "#52627a", fontSize: 13, fontWeight: "600" },
  input: {
    borderColor: "#c8d2e3",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    color: "#121c2d",
    backgroundColor: "#f8fafd",
    fontSize: 16,
  },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  copy: { color: "#52627a", fontSize: 14, lineHeight: 21 },
  button: {
    minHeight: 44,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e8f0ff",
    borderColor: "#c4d6fb",
    borderWidth: 1,
  },
  choice: { flexDirection: "row", minHeight: 40, alignItems: "center", gap: 8 },
  switchTrack: {
    width: 42,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: "center",
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    shadowColor: "#121c2d",
    shadowOpacity: 0.18,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
