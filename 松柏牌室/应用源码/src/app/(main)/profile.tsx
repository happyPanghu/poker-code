import Portrait from "../../online/Portrait";
import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "../../online/HapticPressable";
import Svg, { Path } from "react-native-svg";
import { useSession } from "../../online/Session";
import { useNotices } from "../../online/NoticeCenter";
import { NicknameDialog } from "../../online/NicknameModal";
import { formatTableName } from "../../online/nicknames";
import {
  Page,
  Heading,
  Line,
  Group,
  openFlow,
  Icon,
} from "../../online/Shell";
import { cardShadow, palette } from "../../online/TableTheme";
import { webGlass } from "../../online/GlassSurface";
import { ProfileSkeleton } from "../../online/Skeleton";

export default function ProfilePage() {
  const { me, restoringLabel, token } = useSession();
  const { unreadCount } = useNotices();
  const [editingNick, setEditingNick] = useState(false);
  const loadingCold = !!token && !me;
  const badgeTotal = unreadCount + (me?.invites?.length ?? 0) + (me?.gifts?.length ?? 0);
  const repliedReports = (me?.myReports ?? []).filter((r) => !!r.reply).length;
  const shownNick = me ? formatTableName(me.nickname || me.displayName, 20) : "";
  return (
    <Page
      title="我的"
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={badgeTotal ? `消息通知，${badgeTotal} 条未读` : "消息通知"}
          onPress={() =>
            router.push({
              pathname: "/flow/[view]",
              params: { view: "inbox" },
            })
          }
          style={({ pressed }) => [
            s.bellBtn,
            pressed && { opacity: 0.72, transform: [{ scale: 0.95 }] },
          ]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Path
              d="M18 8a6 6 0 1 0-12 0c0 6.5-2.5 8.5-2.5 8.5h17S18 14.5 18 8ZM13.73 20.5a2 2 0 0 1-3.46 0"
              stroke={palette.ink}
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          {badgeTotal > 0 && (
            <View style={s.badge}>
              <Text style={s.badgeText}>
                {badgeTotal > 99 ? "99+" : String(badgeTotal)}
              </Text>
            </View>
          )}
        </Pressable>
      }
    >
      {loadingCold ? (
        <ProfileSkeleton />
      ) : (
        <>
      <View style={s.card}>
        <View style={s.topRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={me ? "更换头像" : "登录"}
            onPress={() =>
              me
                ? router.push({
                    pathname: "/flow/[view]",
                    params: { view: "avatar" },
                  })
                : openFlow("signin")
            }
            style={({ pressed }) => [
              s.avatar,
              pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
            ]}
          >
            {me ? (
              <>
                <Portrait id={me.id} choice={me.avatar} size={52} />
                <View pointerEvents="none" style={s.avatarEditBadge}>
                  <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z"
                      stroke="#ffffff"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </View>
              </>
            ) : (
              <Icon name="profile" color={palette.brand} size={25} />
            )}
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text numberOfLines={1} style={[s.name, { flexShrink: 1 }]}>
                {me ? shownNick : restoringLabel || "访客"}
              </Text>
              {me && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="修改昵称"
                  onPress={() => setEditingNick(true)}
                  style={({ pressed }) => [s.editNickPill, pressed && { opacity: 0.72 }]}
                >
                  <Text style={s.editNickText}>改昵称</Text>
                </Pressable>
              )}
            </View>
            <Text style={s.sub}>
              {me
                ? me.member
                  ? "练习会员"
                  : "普通玩家"
                : restoringLabel
                  ? ""
                  : "登录后同步牌局和钱包"}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => openFlow(me ? "wallet" : "signin")}
          style={({ pressed }) => [s.walletBar, pressed && { opacity: 0.75 }]}
        >
          {me ? (
            <View style={s.balances}>
              <Text style={s.coinText}>
                金币 {me.balance.toLocaleString("zh-CN")}
              </Text>
              <Text style={s.dot}>·</Text>
              <Text style={s.beanText}>
                金豆 {(me.beans ?? 0).toLocaleString("zh-CN")}
              </Text>
            </View>
          ) : (
            <Text style={s.loginText}>
              {restoringLabel || "登录 / 注册"}
            </Text>
          )}
          <Icon name="arrow" color={palette.inkDim} size={15} />
        </Pressable>
      </View>
      <Heading title="账户" />
      <Group>
        <Line
          icon="wallet"
          title="钱包"
          sub="金币、金豆充值与金币赠送"
          tone={palette.gold}
          shade={palette.goldSoft}
          onPress={() => openFlow("wallet")}
        />
        <Line
          icon="invite"
          title="意见反馈"
          sub={repliedReports ? `已有 ${repliedReports} 条官方回复` : "问题反馈、功能建议与违规举报"}
          onPress={() =>
            router.push({
              pathname: "/flow/[view]",
              params: { view: "feedback" },
            })
          }
        />
        <Line
          icon="settings"
          title="隐私与账户设置"
          onPress={() => openFlow("privacy")}
        />
      </Group>
        </>
      )}
      <NicknameDialog
        visible={editingNick}
        initialValue={me?.nickname || ""}
        onClose={() => setEditingNick(false)}
      />
    </Page>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    padding: 17,
    gap: 14,
    ...cardShadow,
    ...webGlass(false, 22),
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    position: "relative",
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: palette.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEditBadge: {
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
  name: { fontSize: 19, color: palette.ink, fontWeight: "800" },
  editNickPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: palette.brandSoft,
    borderWidth: 1,
    borderColor: palette.brandBorder,
  },
  editNickText: { fontSize: 11, fontWeight: "700", color: palette.brand },
  sub: { color: palette.inkMuted, fontSize: 12 },
  walletBar: {
    borderTopWidth: 1,
    borderTopColor: palette.line,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  balances: { flexDirection: "row", alignItems: "center", gap: 8 },
  coinText: {
    color: palette.ink,
    fontSize: 14.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  dot: { color: palette.inkDim, fontSize: 14 },
  beanText: {
    color: palette.gold,
    fontSize: 14.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  loginText: { color: palette.brand, fontSize: 15, fontWeight: "700" },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    alignItems: "center",
    justifyContent: "center",
    ...webGlass(false, 18),
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: palette.win,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#ffffff",
    fontVariant: ["tabular-nums"],
  },
});
