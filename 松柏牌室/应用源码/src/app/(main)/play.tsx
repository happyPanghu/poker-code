import PublicRoomList from "../../online/PublicRoomList";
import { router } from "expo-router";
import { StyleSheet, Text, View, Linking, Platform } from "react-native";
import { Pressable } from "../../online/HapticPressable";
import RoomShortcuts from "../../online/RoomShortcuts";
import { useSession } from "../../online/Session";
import { useEnterRoom } from "../../online/enterRoom";
import {
  Page,
  Heading,
  Line,
  Group,
  Icon,
  IconButton,
  openFlow,
} from "../../online/Shell";
import { statusName } from "../../online/ui";
import { cardShadow, palette } from "../../online/TableTheme";
import { webGlass } from "../../online/GlassSurface";
import { LobbySkeleton } from "../../online/Skeleton";

export default function Rooms() {
  const { me, restoringLabel, token, setActiveRoom } = useSession();
  const enterRoom = useEnterRoom();
  const loadingCold = !!token && !me;
  const myRooms = me?.myRooms?.length
    ? me.myRooms
    : me?.room
      ? [
          {
            id: me.room.id,
            title: me.room.title,
            code: me.room.code,
            status: me.room.status,
            count: me.room.seated ?? me.room.members.length,
            capacity: me.room.capacity,
            number: me.room.number,
            watching: !!me.room.members.find((m) => m.id === me.id)?.watching,
            stack: me.room.members.find((m) => m.id === me.id)?.stack ?? 0,
            myTurn:
              !!me.room.hand?.legal &&
              (me.room.status === "playing" || me.room.status === "closing"),
          },
        ]
      : [];
  const friends = process.env.EXPO_PUBLIC_FRIENDS_H5;
  const beans = me?.availableBeans ?? me?.beans ?? 0;

  return (
    <Page
      brand
      title="好友桌"
      right={
        <View style={s.rightRow}>
          {me ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`钱包 ${me.balance} 金币`}
                onPress={() => openFlow("wallet")}
                style={s.currencyPill}
              >
                <Icon name="wallet" size={14} color={palette.brand} />
                <Text style={s.currencyText}>
                  {me.balance.toLocaleString("zh-CN")} 金币
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`金豆余额 ${beans} 豆`}
                onPress={() => openFlow("wallet")}
                style={s.currencyPill}
              >
                <View style={s.beanDot} />
                <Text style={[s.currencyText, { color: palette.gold }]}>
                  {beans} 豆
                </Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={restoringLabel || "登录"}
              onPress={() => openFlow("signin")}
              style={s.currencyPill}
            >
              <Icon name="profile" size={14} color={palette.brand} />
              <Text style={s.currencyText}>{restoringLabel || "登录"}</Text>
            </Pressable>
          )}
          <IconButton
            icon="invite"
            label="消息中心"
            press={() =>
              router.push({
                pathname: "/flow/[view]",
                params: { view: "inbox" },
              })
            }
          />
        </View>
      }
    >
      {friends &&
        Platform.OS === "web" &&
        typeof window !== "undefined" &&
        window.location.origin !== friends && (
          <Line
            icon="rooms"
            title="进入好友联机版"
            onPress={() => void Linking.openURL(friends + "/play?entry=ip")}
          />
        )}

      {loadingCold ? (
        <LobbySkeleton />
      ) : (
        <>
          {myRooms.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`返回牌桌 ${item.title}`}
              onPress={() => {
                setActiveRoom(item.id);
                router.push({ pathname: "/table", params: { tableId: item.id } });
              }}
              style={({ pressed }) => [
                s.activeCard,
                pressed && { opacity: 0.94, transform: [{ scale: 0.988 }] },
              ]}
            >
              <View style={s.activeTop}>
                <View style={s.badges}>
                  {item.gameMode === "brawl" && (
                    <View style={s.brawlBadge}>
                      <Text style={s.brawlBadgeText}>⚡大乱斗</Text>
                    </View>
                  )}
                  {item.myTurn && (
                    <View style={s.turnBadge}>
                      <View style={s.turnDot} />
                      <Text style={s.turnBadgeText}>轮到你行动</Text>
                    </View>
                  )}
                  <View style={[s.statusBadge, !item.watching && item.status === "playing" && s.playingPill]}>
                    <Text style={[s.statusBadgeText, !item.watching && item.status === "playing" && s.playingPillText]}>
                      {item.watching ? "旁观中" : item.status === "playing" ? "游戏中" : statusName(item.status)}
                    </Text>
                  </View>
                </View>
                <Text style={s.activeMeta}>
                  10/20 · {item.count}/{item.capacity} 人
                </Text>
              </View>
              <View style={s.activeMain}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={s.activeTitle}>
                    {item.title}
                  </Text>
                  <Text style={s.activeSub}>
                    {item.number ? `第 ${item.number} 手 · ` : ""}点击继续牌局
                  </Text>
                </View>
                <View style={s.returnCta}>
                  <Text style={s.returnCtaText}>进入牌桌 →</Text>
                </View>
              </View>
            </Pressable>
          ))}

          <RoomShortcuts />

          <PublicRoomList />

          {!!me?.invites.length && (
            <>
              <Heading title="收到的邀请" />
              <Group>
                {me.invites.map((i) => (
                  <Line
                    key={i.room}
                    icon="invite"
                    title={i.title}
                    sub={"来自 " + i.from}
                    onPress={() => void enterRoom({ room: i.room })}
                  />
                ))}
              </Group>
            </>
          )}

          {!!me?.history.length && (
            <>
              <Heading title="最近牌谱" value="点击复盘" />
              <Group>
                <Line
                  icon="records"
                  title={me.history[0].room}
                  sub="查看近期已结算牌谱"
                  onPress={() => router.navigate("/records")}
                />
              </Group>
            </>
          )}
        </>
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  rightRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  currencyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    ...webGlass(false, 18),
  },
  currencyText: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
  beanDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.gold,
  },
  activeCard: {
    backgroundColor: palette.surface,
    borderRadius: 22,
    padding: 17,
    gap: 12,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    ...cardShadow,
    ...webGlass(false, 24),
  },
  activeTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  badges: { flexDirection: "row", alignItems: "center", gap: 6 },
  turnBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  turnDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: palette.brand,
  },
  turnBadgeText: { fontSize: 11.5, fontWeight: "800", color: palette.brand },
  statusBadge: {
    backgroundColor: palette.subtle,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: { fontSize: 11, fontWeight: "700", color: palette.inkMuted },
  playingPill: {
    backgroundColor: palette.brandSoft,
  },
  playingPillText: { color: palette.brand },
  brawlBadge: {
    backgroundColor: "#31144a",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  brawlBadgeText: { fontSize: 11, fontWeight: "800", color: "#f3d4ff" },
  activeMeta: {
    fontSize: 12,
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  activeMain: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  activeTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: palette.ink,
    letterSpacing: -0.3,
  },
  activeSub: { fontSize: 12.5, color: palette.inkMuted, marginTop: 3 },
  returnCta: {
    backgroundColor: palette.brand,
    paddingHorizontal: 15,
    minHeight: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  returnCtaText: { fontSize: 13.5, fontWeight: "700", color: "#ffffff" },
});
