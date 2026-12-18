import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { router } from "expo-router";
import { useSession } from "./Session";
import { useNotices } from "./NoticeCenter";
import { Group, Line, Empty, Heading, openFlow } from "./Shell";
import { palette } from "./TableTheme";

export default function Inbox() {
  const { me } = useSession();
  const { notices, unreadCount, isRead, markAllRead, openNotice } = useNotices();
  if (!me) return null;

  return (
    <>
      <View style={s.headRow}>
        <Heading
          title="系统公告与通知"
          value={unreadCount > 0 ? `${unreadCount} 条未读` : `${notices.length} 条`}
        />
        {unreadCount > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={markAllRead}
            style={s.readAllBtn}
          >
            <Text style={s.readAllText}>全部已读</Text>
          </Pressable>
        )}
      </View>
      <Group>
        {notices.length ? (
          notices.map((n, idx) => {
            const unread = !isRead(n);
            const tag =
              n.level === "strong"
                ? "重要公告"
                : n.level === "medium"
                  ? "顶部播报"
                  : n.personal
                    ? "专属通知"
                    : "系统通知";
            return (
              <Pressable
                key={n.id}
                accessibilityRole="button"
                onPress={() => openNotice(n)}
                style={({ pressed }) => [
                  s.noticeItem,
                  idx > 0 && s.noticeBorder,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <View style={s.noticeTop}>
                  <View style={s.titleLeft}>
                    {unread && <View style={s.unreadDot} />}
                    <Text numberOfLines={1} style={s.noticeTitle}>
                      {n.title}
                    </Text>
                  </View>
                  <View
                    style={[
                      s.tagPill,
                      n.level === "strong" && s.tagStrong,
                      n.level === "medium" && s.tagMedium,
                    ]}
                  >
                    <Text
                      style={[
                        s.tagText,
                        n.level === "strong" && { color: "#c92a2a" },
                        n.level === "medium" && { color: "#9c6300" },
                      ]}
                    >
                      {tag}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={2} style={s.noticeBody}>
                  {n.content}
                </Text>
                <Text style={s.noticeTime}>
                  {new Date(n.updatedAt).toLocaleString("zh-CN", {
                    hour12: false,
                  })}
                </Text>
              </Pressable>
            );
          })
        ) : (
          <Empty
            icon="invite"
            title="暂无系统消息"
            sub="重要公告、金币赠送通知等会第一时间显示在这里。"
          />
        )}
      </Group>

      <Heading
        title="房间邀请"
        value={String(me.invites.length)}
      />
      <Group>
        {me.invites.length ? (
          me.invites.map((i) => (
            <Line
              key={i.room}
              icon="invite"
              title={i.title}
              sub={"来自 " + i.from}
              onPress={() =>
                router.push({
                  pathname: "/flow/[view]",
                  params: { view: "join", invite: i.room },
                })
              }
            />
          ))
        ) : (
          <Empty
            icon="invite"
            title="暂无邀请"
            sub="房主和管理员的邀请会显示在这里。"
          />
        )}
      </Group>

      <Heading title="金币赠送" />
      <Group>
        <Line
          icon="gift"
          title="待领取的赠送"
          value={String(me.gifts?.length || 0)}
          onPress={() => openFlow("wallet")}
        />
      </Group>
    </>
  );
}

const s = StyleSheet.create({
  headRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 8,
  },
  readAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: palette.brandSoft,
  },
  readAllText: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.brand,
  },
  noticeItem: {
    padding: 15,
    gap: 6,
  },
  noticeBorder: {
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  noticeTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.win,
  },
  noticeTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: palette.ink,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: palette.brandSoft,
  },
  tagStrong: { backgroundColor: palette.dangerSoft },
  tagMedium: { backgroundColor: palette.goldSoft },
  tagText: {
    fontSize: 11,
    fontWeight: "700",
    color: palette.brand,
  },
  noticeBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: palette.inkMuted,
  },
  noticeTime: {
    fontSize: 11.5,
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
});
