import React, { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View, type DimensionValue } from "react-native";
import { cardShadow, palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

export function SkeletonBox({
  width = "100%",
  height,
  radius = 8,
}: {
  width?: DimensionValue;
  height: number;
  radius?: number;
}) {
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: palette.subtle,
        opacity: pulse,
      }}
    />
  );
}

export function LobbySkeleton() {
  return (
    <View style={s.stack}>
      <View style={s.card}>
        <SkeletonBox width={98} height={22} radius={999} />
        <SkeletonBox width="62%" height={24} radius={8} />
        <SkeletonBox width="80%" height={14} radius={7} />
        <SkeletonBox width="100%" height={46} radius={13} />
      </View>
      <View style={s.row}>
        <View style={{ flex: 1.2 }}>
          <SkeletonBox height={78} radius={16} />
        </View>
        <View style={{ flex: 1 }}>
          <SkeletonBox height={78} radius={16} />
        </View>
      </View>
      <View style={s.card}>
        <SkeletonBox width="52%" height={17} />
        <SkeletonBox width="88%" height={13} />
        <View style={s.divider} />
        <SkeletonBox width="58%" height={17} />
        <SkeletonBox width="78%" height={13} />
      </View>
    </View>
  );
}

export function RecordsSkeleton() {
  return (
    <View style={s.stack}>
      <View style={[s.card, s.metricRow]}>
        <View style={s.metricCol}>
          <SkeletonBox width={56} height={12} />
          <SkeletonBox width={42} height={22} />
        </View>
        <View style={s.metricCol}>
          <SkeletonBox width={56} height={12} />
          <SkeletonBox width={42} height={22} />
        </View>
        <View style={s.metricCol}>
          <SkeletonBox width={56} height={12} />
          <SkeletonBox width={48} height={22} />
        </View>
      </View>
      <View style={s.card}>
        <SkeletonBox width="45%" height={16} />
        <SkeletonBox width="90%" height={13} />
        <View style={s.divider} />
        <SkeletonBox width="55%" height={16} />
        <SkeletonBox width="82%" height={13} />
        <View style={s.divider} />
        <SkeletonBox width="48%" height={16} />
        <SkeletonBox width="86%" height={13} />
      </View>
    </View>
  );
}

export function ProfileSkeleton() {
  return (
    <View style={s.stack}>
      <View style={s.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <SkeletonBox width={48} height={48} radius={24} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBox width="44%" height={18} />
            <SkeletonBox width="32%" height={13} />
          </View>
        </View>
        <SkeletonBox width="100%" height={42} radius={12} />
      </View>
      <View style={s.card}>
        <SkeletonBox width="40%" height={16} />
        <View style={s.divider} />
        <SkeletonBox width="52%" height={16} />
        <View style={s.divider} />
        <SkeletonBox width="46%" height={16} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 12 },
  row: { flexDirection: "row", gap: 10 },
  card: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    padding: 16,
    gap: 11,
    ...cardShadow,
    ...webGlass(false, 22),
  },
  divider: {
    height: 1,
    backgroundColor: palette.line,
    marginVertical: 2,
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  metricCol: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
});
