import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { Icon, openFlow, type IconName } from "./Shell";
import { useSession } from "./Session";
import { cardShadow, palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

export default function RoomShortcuts() {
  const { me } = useSession();
  const brawlEnabled = me?.features?.brawl !== false;
  const items: readonly [
    "create" | "join",
    string,
    string,
    IconName,
    boolean,
  ][] = [
    ["create", "创建经典房", "经典德州 · 免费建房", "plus", true],
    ["join", "找牌桌", "按房名 / 邀请码", "search", false],
  ];

  return (
    <View style={{ gap: 10 }}>
      <View style={s.row}>
        {items.map(([view, title, sub, icon, accent]) => (
          <Pressable
            accessibilityRole="button"
            key={view}
            onPress={() => openFlow(view)}
            style={({ pressed }) => [
              s.card,
              accent ? s.cardAccent : null,
              pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
            ]}
          >
            <View style={s.top}>
              <View style={[s.iconBox, accent && s.iconBoxAccent]}>
                <Icon
                  name={icon}
                  size={18}
                  color={accent ? "#ffffff" : palette.brand}
                />
              </View>
              <Icon
                name="arrow"
                size={13}
                color={accent ? "rgba(255,255,255,0.72)" : palette.inkDim}
              />
            </View>
            <View>
              <Text
                style={[s.title, accent && s.titleAccent]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {title}
              </Text>
              <Text
                style={[s.sub, accent && s.subAccent]}
                numberOfLines={1}
              >
                {sub}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      {brawlEnabled && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="创建海克斯大乱斗房间，50金豆"
          onPress={() =>
            me
              ? router.push({ pathname: "/flow/[view]", params: { view: "create", mode: "brawl" } })
              : openFlow("signin")
          }
          style={({ pressed }) => [
            s.brawlBanner,
            pressed && { opacity: 0.9, transform: [{ scale: 0.988 }] },
          ]}
        >
          <View style={s.brawlLeft}>
            <View style={s.brawlBadgeRow}>
              <Text style={s.brawlTitle}>⚡ 海克斯大乱斗</Text>
              <View style={s.brawlPricePill}>
                <Text style={s.brawlPriceText}>50 金豆 / 房</Text>
              </View>
            </View>
            <Text numberOfLines={1} style={s.brawlSub}>
              独立玩法 · 逢 5–10 局 4 选 1 技能卡（限 2–3 局）· 连败 5 局鱿鱼惩罚
            </Text>
          </View>
          <Icon name="arrow" size={14} color="#f2d6ff" />
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  card: {
    flex: 1,
    minHeight: 92,
    justifyContent: "space-between",
    borderRadius: 20,
    padding: 15,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    ...cardShadow,
    ...webGlass(false, 22),
  },
  cardAccent: {
    flex: 1.22,
    backgroundColor: palette.brand,
    borderColor: palette.brand,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: palette.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxAccent: {
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: palette.ink,
    letterSpacing: -0.2,
  },
  titleAccent: { color: "#ffffff" },
  sub: { fontSize: 11.5, color: palette.inkMuted, marginTop: 2 },
  subAccent: { color: "rgba(255, 255, 255, 0.78)" },
  brawlBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 18,
    backgroundColor: "#281340",
    borderWidth: 1.2,
    borderColor: "#b874f5",
    ...cardShadow,
  },
  brawlLeft: { flex: 1, gap: 4 },
  brawlBadgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brawlTitle: { fontSize: 15.5, fontWeight: "900", color: "#fff2d6" },
  brawlPricePill: {
    backgroundColor: "rgba(245, 200, 92, 0.22)",
    borderWidth: 1,
    borderColor: "#f5c85c",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  brawlPriceText: { fontSize: 10.5, fontWeight: "800", color: "#ffe08a" },
  brawlSub: { fontSize: 11.5, color: "#d7b9f5" },
});
