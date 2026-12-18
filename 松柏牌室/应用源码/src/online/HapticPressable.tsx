import React from "react";
import {
  Pressable as RNPressable,
  type GestureResponderEvent,
  type PressableProps,
} from "react-native";
import { tapHaptic, type HapticKind } from "./haptics";

export type HapticPressableProps = PressableProps & {
  haptic?: HapticKind;
};

/**
 * 全站统一带震动反馈的 Pressable：
 * - 普通按钮触发 iOS Taptic Light 轻击反馈
 * - Tab / Radio / Checkbox / Switch 自动触发 iOS Taptic Selection 清脆刻度反馈
 * - 禁用状态自动静默，内置 45ms 防抖避免双重震动
 */
export function Pressable({
  haptic,
  onPress,
  onPressIn,
  disabled,
  accessibilityRole,
  ...rest
}: HapticPressableProps) {
  const kind: HapticKind =
    haptic ??
    (accessibilityRole === "tab" ||
    accessibilityRole === "radio" ||
    accessibilityRole === "checkbox" ||
    accessibilityRole === "switch"
      ? "selection"
      : "light");

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!disabled && (onPress || onPressIn || rest.onLongPress)) {
      tapHaptic(kind);
    }
    onPressIn?.(e);
  };

  return (
    <RNPressable
      {...rest}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      onPress={onPress}
      onPressIn={handlePressIn}
    />
  );
}

export default Pressable;
