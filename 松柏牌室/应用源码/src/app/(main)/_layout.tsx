import React from "react";
import { Tabs } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "../../online/HapticPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import GlassSurface from "../../online/GlassSurface";
import { palette } from "../../online/TableTheme";

type TabKey = "play" | "records" | "profile";

/** 微信风格双态导航图标：未选中线性描边，选中实心填充 */
function TabIcon({
  kind,
  active,
}: {
  kind: TabKey;
  active: boolean;
}) {
  const color = active ? palette.brand : palette.inkMuted;
  if (kind === "play") {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        {/* 后方副牌 */}
        <Path
          d="M6.5 6.8L4.4 7.5a2 2 0 0 0-1.26 2.53l2.6 7.8a2 2 0 0 0 2.52 1.26l1.04-.35"
          stroke={color}
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={active ? 0.55 : 0.72}
        />
        {/* 前方主牌 */}
        <Rect
          x={8.2}
          y={3.4}
          width={12}
          height={16.6}
          rx={2.8}
          fill={active ? color : "none"}
          stroke={color}
          strokeWidth={1.85}
        />
        {/* 牌面黑桃/菱形点睛 */}
        <Path
          d="M14.2 8.2c-1.5 1.8-2.6 2.8-2.6 4.1 0 1 .76 1.7 1.65 1.7.46 0 .77-.18.95-.46.18.28.49.46.95.46.89 0 1.65-.7 1.65-1.7 0-1.3-1.1-2.3-2.6-4.1z"
          fill={active ? "#ffffff" : color}
        />
        <Path
          d="M14.2 13.7v1.9M13.2 15.6h2"
          stroke={active ? "#ffffff" : color}
          strokeWidth={1.35}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (kind === "records") {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        {active ? (
          <>
            <Rect x={3.2} y={11.5} width={4.8} height={8.8} rx={1.6} fill={color} opacity={0.78} />
            <Rect x={9.6} y={4.5} width={4.8} height={15.8} rx={1.6} fill={color} />
            <Rect x={16} y={8.2} width={4.8} height={12.1} rx={1.6} fill={color} opacity={0.88} />
          </>
        ) : (
          <>
            <Rect x={3.5} y={11.8} width={4.4} height={8.4} rx={1.4} stroke={color} strokeWidth={1.8} />
            <Rect x={9.8} y={4.8} width={4.4} height={15.4} rx={1.4} stroke={color} strokeWidth={1.8} />
            <Rect x={16.1} y={8.5} width={4.4} height={11.7} rx={1.4} stroke={color} strokeWidth={1.8} />
          </>
        )}
      </Svg>
    );
  }
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={12}
        cy={8.2}
        r={3.8}
        fill={active ? color : "none"}
        stroke={color}
        strokeWidth={1.85}
      />
      <Path
        d="M4.8 19.6c0-3.5 3.2-5.8 7.2-5.8s7.2 2.3 7.2 5.8"
        fill={active ? color : "none"}
        stroke={color}
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default function Navigation() {
  const { bottom } = useSafeAreaInsets();
  const tabs: [TabKey, string][] = [
    ["play", "好友桌"],
    ["records", "历史"],
    ["profile", "我的"],
  ];

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: "transparent" },
      }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <View
          nativeID="main-tab-bar"
          pointerEvents="box-none"
          style={[
            s.dockOuter,
            { paddingBottom: Math.max(10, bottom + 4) },
          ]}
        >
          <GlassSurface
            interactive
            blur={28}
            tint="rgba(255, 255, 255, 0.70)"
            style={s.glassCapsule}
          >
            <View accessibilityRole="tablist" style={s.tabRow}>
              {state.routes.map((route, i) => {
                const tab = tabs.find((t) => t[0] === route.name);
                if (!tab) return null;
                const selected = i === state.index;
                return (
                  <Pressable
                    key={route.key}
                    accessibilityRole="tab"
                    accessibilityLabel={tab[1]}
                    accessibilityState={{ selected }}
                    onPress={() => {
                      const event = emitter.emit({
                        type: "tabPress",
                        target: route.key,
                        canPreventDefault: true,
                      });
                      if (!selected && !event.defaultPrevented)
                        navigateToTab(route.key);
                    }}
                    onLongPress={() =>
                      emitter.emit({ type: "tabLongPress", target: route.key })
                    }
                    style={({ pressed }) => [
                      s.tabItem,
                      selected && s.tabItemActive,
                      pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] },
                    ]}
                  >
                    <TabIcon kind={tab[0]} active={selected} />
                    <Text
                      numberOfLines={1}
                      style={[
                        s.tabLabel,
                        selected && s.tabLabelActive,
                      ]}
                    >
                      {tab[1]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </GlassSurface>
        </View>
      )}
    >
      {tabs.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}

const s = StyleSheet.create({
  dockOuter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingTop: 4,
    alignItems: "center",
  },
  glassCapsule: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 28,
    padding: 5,
    shadowColor: "#14264d",
    shadowOpacity: 0.14,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  tabRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  tabItem: {
    flex: 1,
    minHeight: 52,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 5,
  },
  tabItemActive: {
    backgroundColor: "rgba(31, 86, 208, 0.11)",
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  tabLabelActive: {
    color: palette.brand,
    fontWeight: "800",
  },
});
