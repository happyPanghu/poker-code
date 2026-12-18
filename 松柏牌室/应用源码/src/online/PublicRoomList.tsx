import { StyleSheet, Text, View } from "react-native";
import { useSession } from "./Session";
import { Heading, Group, Line, openFlow } from "./Shell";
import { dealRuleText } from "./dealRule";
import { useEnterRoom } from "./enterRoom";
import { palette } from "./TableTheme";

export default function PublicRoomList() {
  const { me } = useSession();
  const enterRoom = useEnterRoom();
  const myRoomMap = new Map((me?.myRooms ?? []).map((r) => [r.id, r]));

  return (
    <>
      {!!me?.retainedTables?.length && (
        <>
          <Heading title="保留筹码的牌桌" value="点击直接进入" />
          <Group>
            {me.retainedTables.map((r) => (
              <Line
                key={r.id}
                icon="rooms"
                title={r.title}
                sub={`本桌保留 ${r.chips.toLocaleString("zh-CN")} 筹码 · 点击进入牌桌`}
                onPress={() => void enterRoom({ room: r.id })}
              />
            ))}
          </Group>
        </>
      )}
      <Heading title="公开牌桌" value="无限注德州" />
      <Group>
        {me?.publicTables?.length ? (
          me.publicTables.map((r) => {
            const mine = myRoomMap.get(r.id);
            const isIn = !!mine || !!r.inRoom;
            const tags = [
              r.gameMode === "brawl" ? "⚡ 海克斯大乱斗" : "经典",
              `10 / 20`,
              `${r.count}/${r.capacity} 人`,
              r.dealMode === "favored" || r.pendingDealMode === "favored"
                ? dealRuleText(r)
                : "",
              r.autoRevealHoles ? "全亮手牌" : "",
              r.autoRevealBoard ? "亮剩余公牌" : "",
            ]
              .filter(Boolean)
              .join("  ·  ");
            return (
              <Line
                key={r.id}
                icon="rooms"
                title={r.title}
                sub={tags}
                right={
                  isIn ? (
                    <View style={[s.badge, mine?.myTurn && s.badgeTurn]}>
                      <Text style={[s.badgeText, mine?.myTurn && s.badgeTurnText]}>
                        {mine?.myTurn ? "轮到你" : mine?.watching ? "旁观中" : "游戏中"}
                      </Text>
                    </View>
                  ) : r.status === "playing" ? (
                    <View style={s.playingBadge}>
                      <Text style={s.playingText}>游戏中</Text>
                    </View>
                  ) : undefined
                }
                onPress={() => void enterRoom({ room: r.id })}
              />
            );
          })
        ) : (
          <Line
            icon="search"
            title={me ? "目前没有公开牌桌" : "登录查看公开牌桌"}
            sub={me ? "可按房间名查找好友桌" : undefined}
            onPress={() => openFlow(me ? "join" : "signin")}
          />
        )}
      </Group>
    </>
  );
}

const s = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: palette.brandSoft,
    borderWidth: 1,
    borderColor: palette.brandBorder,
  },
  badgeText: { fontSize: 11, fontWeight: "800", color: palette.brand },
  badgeTurn: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
  },
  badgeTurnText: { color: "#ffffff" },
  playingBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: palette.subtle,
  },
  playingText: { fontSize: 11, fontWeight: "700", color: palette.inkMuted },
});
