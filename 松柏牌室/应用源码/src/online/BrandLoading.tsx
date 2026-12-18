import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";
import { palette } from "./TableTheme";

const brandIcon = require("../../assets/loading-mark.png");

let appSplashVisible = true;
const listeners = new Set<() => void>();
function subscribeSplash(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useAppSplashVisible() {
  return useSyncExternalStore(subscribeSplash, isAppSplashVisible, isAppSplashVisible);
}
export function setAppSplashVisible(visible: boolean) {
  appSplashVisible = visible;
  listeners.forEach(listener => listener());
}
export function isAppSplashVisible() {
  return appSplashVisible;
}

/** 顶栏轻量化品牌加载圈（替代系统默认 ActivityIndicator） */
export function BrandSpinner({
  size = 20,
  dark = false,
}: {
  size?: number;
  dark?: boolean;
}) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 950,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const stroke = dark ? "#ffd66b" : palette.brand;
  const track = dark ? "rgba(176, 206, 255, 0.22)" : palette.brandSoft;

  return (
    <Animated.View
      accessibilityRole="progressbar"
      style={{
        width: size,
        height: size,
        transform: [{ rotate }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle
          cx={12}
          cy={12}
          r={9}
          stroke={track}
          strokeWidth={2.6}
          fill="none"
        />
        <Circle
          cx={12}
          cy={12}
          r={9}
          stroke={stroke}
          strokeWidth={2.6}
          strokeDasharray="18 40"
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}

/** 统一品牌 Loading 视觉（珠光白 AI Logo + 蔚蓝香槟金双弧光环） */
export default function BrandLoading({
  label = "正在加载…",
  sub,
  dark = false,
  compact = false,
}: {
  label?: string;
  sub?: string;
  dark?: boolean;
  compact?: boolean;
}) {
  const [spin] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const spinAnim = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1350,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    spinAnim.start();
    pulseAnim.start();
    return () => {
      spinAnim.stop();
      pulseAnim.stop();
    };
  }, [spin, pulse]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.03],
  });

  const ringSize = compact ? 58 : 84;
  const logoSize = compact ? 38 : 56;
  const radius = compact ? 11 : 15;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[s.wrap, compact && s.wrapCompact]}
    >
      <View
        style={{
          width: ringSize,
          height: ringSize,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { transform: [{ rotate }] },
          ]}
        >
          <Svg width={ringSize} height={ringSize} viewBox="0 0 84 84">
            <Circle
              cx={42}
              cy={42}
              r={38}
              stroke={dark ? "rgba(176, 206, 255, 0.16)" : palette.brandSoft}
              strokeWidth={3.2}
              fill="none"
            />
            <Circle
              cx={42}
              cy={42}
              r={38}
              stroke={dark ? "#60a5fa" : palette.brand}
              strokeWidth={3.4}
              strokeDasharray="66 180"
              strokeLinecap="round"
              fill="none"
            />
            <Circle
              cx={42}
              cy={42}
              r={38}
              stroke="#ffd66b"
              strokeWidth={3.4}
              strokeDasharray="24 222"
              strokeDashoffset={-118}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            s.logoBox,
            {
              width: logoSize,
              height: logoSize,
              borderRadius: radius,
              borderColor: dark ? "rgba(255, 255, 255, 0.22)" : palette.line,
              transform: [{ scale }],
            },
          ]}
        >
          <Image
            source={brandIcon}
            style={{ width: "100%", height: "100%" }}
          />
        </Animated.View>
      </View>
      {!!label && (
        <Text
          accessibilityLiveRegion="polite"
          style={[
            s.label,
            compact && s.labelCompact,
            dark && { color: palette.arenaText },
          ]}
        >
          {label}
        </Text>
      )}
      {!!sub && (
        <Text
          style={[s.sub, dark && { color: palette.arenaMuted }]}
        >
          {sub}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 12,
  },
  wrapCompact: {
    paddingVertical: 18,
    gap: 9,
  },
  logoBox: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#143fa3",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: palette.ink,
    textAlign: "center",
  },
  labelCompact: {
    fontSize: 13,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  sub: {
    fontSize: 12,
    color: palette.inkMuted,
    textAlign: "center",
  },
});
