import React from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";

const hasNativeLiquidGlass =
  Platform.OS === "ios" &&
  (() => {
    try {
      return isLiquidGlassAvailable();
    } catch {
      return false;
    }
  })();

/** Web 毛玻璃样式辅助（React Native Web 原生透传 backdropFilter） */
export function webGlass(
  dark = false,
  blur = 22,
): ViewStyle {
  if (Platform.OS !== "web") return {};
  return {
    backdropFilter: `blur(${blur}px) saturate(${dark ? 160 : 185}%)`,
    WebkitBackdropFilter: `blur(${blur}px) saturate(${dark ? 160 : 185}%)`,
  } as ViewStyle;
}

/**
 * 跨端最新 iOS Liquid Glass 毛玻璃容器：
 * - iOS 26+ 原生自动启用 Apple GlassView
 * - Web 启用高饱和度 backdrop-filter 毛玻璃 + 顶部高光边框
 * - 旧系统降级为高通透半透明磨砂层
 */
export default function GlassSurface({
  children,
  style,
  dark = false,
  interactive = false,
  blur = 24,
  tint,
  nativeID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  interactive?: boolean;
  blur?: number;
  tint?: string;
  nativeID?: string;
}) {
  const fallbackBg = dark
    ? "rgba(18, 35, 68, 0.72)"
    : "rgba(255, 255, 255, 0.72)";
  const borderCol = dark
    ? "rgba(190, 218, 255, 0.24)"
    : "rgba(255, 255, 255, 0.86)";

  if (hasNativeLiquidGlass) {
    return (
      <GlassView
        nativeID={nativeID}
        glassEffectStyle="regular"
        isInteractive={interactive}
        colorScheme={dark ? "dark" : "light"}
        tintColor={
          tint ??
          (dark ? "rgba(18, 35, 68, 0.42)" : "rgba(255, 255, 255, 0.46)")
        }
        style={[
          {
            borderWidth: 1,
            borderColor: borderCol,
          },
          style,
        ]}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View
      nativeID={nativeID}
      style={[
        {
          backgroundColor: tint ?? fallbackBg,
          borderWidth: 1,
          borderColor: borderCol,
        },
        webGlass(dark, blur),
        style,
      ]}
    >
      {children}
    </View>
  );
}
