import React, { useMemo, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { useSession } from "./Session";
import {
  avatarCategories,
  portraitIndex,
  portraitNames,
  portraits,
} from "./Portrait";
import { back } from "./Shell";
import { cardShadow, palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

export default function AvatarPicker() {
  const { me, run, busy } = useSession();
  const current = me ? portraitIndex(me.id, me.avatar) : 0;

  const initialCategory = useMemo(() => {
    if (current >= 9) {
      const hit = avatarCategories.find((c) => c.ids.includes(current));
      if (hit) return hit.key;
    }
    return avatarCategories[0].key;
  }, [current]);

  const [categoryKey, setCategoryKey] = useState(initialCategory);
  if (!me) return null;

  const activeCategory =
    avatarCategories.find((c) => c.key === categoryKey) ?? avatarCategories[0];
  const currentCategory =
    avatarCategories.find((c) => c.ids.includes(current)) ?? avatarCategories[0];

  return (
    <View style={s.root}>
      {/* 当前头像毛玻璃预览卡 */}
      <View style={[s.previewCard, cardShadow, webGlass()]}>
        <View style={s.previewAvatarRing}>
          <Image source={portraits[current]} style={s.previewAvatar} />
        </View>
        <View style={s.previewMeta}>
          <Text style={s.previewLabel}>当前头像</Text>
          <Text style={s.previewName}>{portraitNames[current] ?? `#${current}`}</Text>
          <Text style={s.previewSub}>
            {currentCategory.label} · 共 {portraits.length} 款角色可选
          </Text>
        </View>
      </View>

      {/* 横向分类毛玻璃胶囊栏 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.tabsRow}
      >
        {avatarCategories.map((cat) => {
          const active = cat.key === activeCategory.key;
          return (
            <Pressable
              key={cat.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setCategoryKey(cat.key)}
              style={[
                s.tabPill,
                !active && webGlass(),
                active && s.tabPillActive,
              ]}
            >
              <Text style={[s.tabText, active && s.tabTextActive]}>
                {cat.label}
              </Text>
              <View style={[s.tabBadge, active && s.tabBadgeActive]}>
                <Text style={[s.tabBadgeText, active && s.tabBadgeTextActive]}>
                  {cat.ids.length}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* 4 列紧凑角色网格 */}
      <View style={s.grid}>
        {activeCategory.ids.map((id) => {
          const selected = id === current;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={portraitNames[id] ?? `头像 ${id}`}
              disabled={busy}
              onPress={() =>
                void run("avatar", { avatar: id }).then((v) => {
                  if (v) back();
                })
              }
              style={[
                s.tile,
                webGlass(),
                selected && s.tileSelected,
              ]}
            >
              <View style={[s.avatarWrap, selected && s.avatarWrapSelected]}>
                <Image source={portraits[id]} style={s.avatarImg} />
                {selected && (
                  <View style={s.checkBadge}>
                    <Text style={s.checkMark}>✓</Text>
                  </View>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[s.tileName, selected && s.tileNameSelected]}
              >
                {portraitNames[id] ?? `#${id}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    gap: 12,
    paddingBottom: 24,
  },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.74)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.88)",
  },
  previewAvatarRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    padding: 2,
    borderWidth: 2,
    borderColor: palette.brand,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  previewAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  previewMeta: {
    flex: 1,
    gap: 3,
  },
  previewLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  previewName: {
    fontSize: 18,
    fontWeight: "800",
    color: palette.ink,
  },
  previewSub: {
    fontSize: 12,
    color: palette.inkMuted,
  },
  tabsRow: {
    gap: 8,
    paddingVertical: 2,
    paddingHorizontal: 1,
  },
  tabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.86)",
  },
  tabPillActive: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700",
    color: palette.ink,
  },
  tabTextActive: {
    color: "#ffffff",
  },
  tabBadge: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: "rgba(28, 87, 217, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  tabBadgeActive: {
    backgroundColor: "rgba(255, 255, 255, 0.24)",
  },
  tabBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: palette.brand,
  },
  tabBadgeTextActive: {
    color: "#ffffff",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tile: {
    width: "23.2%",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
    backgroundColor: "rgba(255,255,255,0.72)",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 6,
  },
  tileSelected: {
    borderColor: palette.brand,
    backgroundColor: "rgba(235, 243, 255, 0.92)",
  },
  avatarWrap: {
    position: "relative",
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarWrapSelected: {
    borderWidth: 2,
    borderColor: palette.brand,
  },
  avatarImg: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  checkBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.brand,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  checkMark: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 12,
  },
  tileName: {
    fontSize: 11.5,
    fontWeight: "600",
    color: palette.ink,
    textAlign: "center",
  },
  tileNameSelected: {
    color: palette.brand,
    fontWeight: "800",
  },
});
