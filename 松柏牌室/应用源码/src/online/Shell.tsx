import React from "react";
import {cardShadow, club, palette, useTableTheme} from "./TableTheme";
import { webGlass } from "./GlassSurface";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { Image, ImageBackground, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useSession } from "./Session";
import { BrandSpinner } from "./BrandLoading";
import { NoticeMarqueeBar } from "./NoticeCenter";
const atlas = {
  lobby: require("../../assets/navigation/lobby.png"),
  rooms: require("../../assets/navigation/rooms.png"),
  records: require("../../assets/navigation/records.png"),
  profile: require("../../assets/navigation/profile.png"),
  plus: require("../../assets/navigation/plus.png"),
  join: require("../../assets/navigation/join.png"),
  wallet: require("../../assets/navigation/wallet.png"),
  settings: require("../../assets/navigation/settings.png"),
  arrow: require("../../assets/navigation/arrow.png"),
  back: require("../../assets/navigation/back.png"),
  invite: require("../../assets/navigation/invite.png"),
  search: require("../../assets/navigation/search.png"),
  gift: require("../../assets/navigation/gift.png"),
  clock: require("../../assets/navigation/clock.png"),
};
export type IconName = keyof typeof atlas;
export const ink = palette.ink,
  muted = palette.inkMuted,
  mint = palette.brand,
  paper = palette.canvas,
  gold = palette.gold;
export const artwork = require("../../assets/lobby-felt.jpg");
export function Icon({
  name,
  size = 22,
  color = ink,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Image
      accessible={false}
      source={atlas[name]}
      style={{ width: size, height: size, tintColor: color }}
    />
  );
}
export type Destination =
  "create" | "join" | "wallet" | "privacy" | "signin";
export function openFlow(view: Destination, code?: string) {
  router.push({
    pathname: "/flow/[view]",
    params: code ? { view, code } : { view },
  });
}
export function back() {
  if (router.canGoBack()) router.back();
  else router.replace("/play");
}
export function IconButton({
  icon,
  label,
  press,
  dark = false,
}: {
  icon: IconName;
  label: string;
  press: () => void;
  dark?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => [
        k.iconBtn,
        {
          backgroundColor: dark ? "rgba(37, 65, 117, 0.72)" : "rgba(255, 255, 255, 0.72)",
          borderWidth: 1,
          borderColor: dark ? palette.arenaLine : palette.glassBorder,
          opacity: pressed ? 0.65 : 1,
        },
        webGlass(dark, 18),
      ]}
    >
      <Icon name={icon} color={dark ? "#f4f8ff" : ink} size={19} />
    </Pressable>
  );
}
export function Page({
  children,
  title,
  detail = false,
  brand = false,
  right,
  dark = false,
  footer,
  scroll = true,
}: {
  children: React.ReactNode;
  title: string;
  detail?: boolean;
  brand?: boolean;
  right?: React.ReactNode;
  dark?: boolean;
  footer?: React.ReactNode;
  scroll?: boolean;
}) {
  const { message, offline, busy } = useSession();
  const insets = useSafeAreaInsets();
  const bc = dark ? palette.arenaBg : paper;
  return (
    <SafeAreaView
      edges={
        detail ? ["left", "right", "bottom"] : ["left", "right"]
      }
      style={{ flex: 1, backgroundColor: bc }}
    >
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      {!dark && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox="0 0 400 840" preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="orbBlue" cx="86%" cy="8%" r="55%">
                <Stop offset="0%" stopColor="#2b6ef2" stopOpacity="0.18" />
                <Stop offset="100%" stopColor="#2b6ef2" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="orbSky" cx="10%" cy="42%" r="50%">
                <Stop offset="0%" stopColor="#5aa0ff" stopOpacity="0.14" />
                <Stop offset="100%" stopColor="#5aa0ff" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="orbGold" cx="84%" cy="86%" r="52%">
                <Stop offset="0%" stopColor="#f5cf74" stopOpacity="0.18" />
                <Stop offset="100%" stopColor="#f5cf74" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={400} height={840} fill="url(#orbBlue)" />
            <Rect x={0} y={0} width={400} height={840} fill="url(#orbSky)" />
            <Rect x={0} y={0} width={400} height={840} fill="url(#orbGold)" />
          </Svg>
        </View>
      )}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            k.headerWrap,
            {
              paddingTop: insets.top,
              backgroundColor: dark
                ? "rgba(18, 35, 66, 0.88)"
                : "rgba(244, 247, 253, 0.86)",
              borderBottomColor: dark ? palette.arenaLine : "rgba(255, 255, 255, 0.78)",
            },
            webGlass(dark, 22),
          ]}
        >
        <View style={k.header}>
          {detail && (
            <IconButton
              icon="back"
              label="返回"
              press={back}
              dark={dark}
            />
          )}
          {brand && (
            <View style={k.brand}>
              <Image
                source={require("../../assets/brand-mark.png")}
                style={{ width: "100%", height: "100%" }}
              />
            </View>
          )}
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={[
              k.title,
              { color: dark ? "#f2eee4" : ink, fontSize: detail ? 19 : 23 },
            ]}
          >
            {title}
          </Text>
          {busy && <BrandSpinner dark={dark} size={20} />}
          {right}
        </View>
        </View>
        {offline && (
          <Text style={k.alert}>
            连接中断，正在重连…
          </Text>
        )}
        {!dark && <NoticeMarqueeBar />}
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[k.page, !detail && { paddingBottom: 104 }]}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
        {footer}
        {!!message && (
          <View style={k.toast} pointerEvents="none">
            <Text
              accessibilityLiveRegion="polite"
              style={{ color: "white", fontSize: 14, textAlign: "center" }}
            >
              {message}
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Hero({
  title,
  subtitle,
  cta,
  press,
}: {
  title: string;
  subtitle: string;
  cta: string;
  press: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title + " · " + cta}
      onPress={press}
      style={({ pressed }) => ({ opacity: pressed ? 0.94 : 1 })}
    >
      <ImageBackground
        source={artwork}
        style={k.hero}
        imageStyle={{ borderRadius: 18 }}
      >
        <View style={{ alignItems: "flex-start", gap: 6, maxWidth: "55%" }}>
          <Text style={k.heroTitle}>{title}</Text>
          <Text style={k.heroSub}>{subtitle}</Text>
          <View style={k.heroCta}>
            <Text style={{ color: "#f4dbab", fontSize: 12, fontWeight: "700" }}>
              {cta}
            </Text>
            <Icon name="arrow" size={12} color="#f4dbab" />
          </View>
        </View>
      </ImageBackground>
    </Pressable>
  );
}
export function Heading({ title, value }: { title: string; value?: string }) {
  const dark=useTableTheme();
  return (
    <View style={k.section}>
      <Text style={[k.sectionText,dark && {color:club.gold}]}>{title}</Text>
      {!!value && <Text style={[k.meta,dark && {color:club.dim}]}>{value}</Text>}
    </View>
  );
}
export function Line({
  icon,
  title,
  sub,
  onPress,
  tone = mint,
  shade = "#e8f0ff",
  value,
  right,
  expanded,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  onPress: () => void;
  tone?: string;
  shade?: string;
  value?: string;
  right?: React.ReactNode;
  expanded?: boolean;
}) {
  const dark=useTableTheme();
  return (
    <Pressable
      accessibilityRole="button"
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [
        k.line,
        dark && {backgroundColor:club.inset,borderColor:club.line},
        pressed && { backgroundColor: dark ? club.raised : "#f5f8fd" },
      ]}
    >
      <View style={[k.iconTile, { backgroundColor: dark ? club.raised : shade }]}>
        <Icon name={icon} color={dark ? club.gold : tone} size={21} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[k.lineTitle,dark && {color:club.text}]}>{title}</Text>
        {!!sub && <Text style={[k.meta,dark && {color:club.dim}]}>{sub}</Text>}
      </View>
      {right}
      {!!value && <Text style={[k.meta,dark && {color:club.dim}]}>{value}</Text>}
      <View style={expanded ? { transform: [{ rotate: "90deg" }] } : undefined}>
        <Icon name="arrow" size={15} color="#8392a8" />
      </View>
    </Pressable>
  );
}
export function Group({ children }: { children: React.ReactNode }) {
  const dark=useTableTheme();
  return <View style={[k.group,dark && {backgroundColor:club.inset,borderColor:club.line}]}>{children}</View>;
}
export function Empty({
  icon,
  title,
  sub,
}: {
  icon: IconName;
  title: string;
  sub: string;
}) {
  const dark=useTableTheme();
  return (
    <View style={[k.empty,dark && {backgroundColor:club.inset}]}>
      <View style={k.emptyIcon}>
        <Icon name={icon} size={30} color={mint} />
      </View>
      <Text style={[k.lineTitle,dark && {color:club.text}]}>{title}</Text>
      <Text style={[k.meta, { textAlign: "center" },dark && {color:club.dim}]}>{sub}</Text>
    </View>
  );
}
export function Tile({
  icon,
  title,
  desc,
  tone,
  shade,
  press,
}: {
  icon: IconName;
  title: string;
  desc: string;
  tone: string;
  shade: string;
  press: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      style={({ pressed }) => [
        k.tile,
        { backgroundColor: shade, opacity: pressed ? 0.78 : 1 },
      ]}
    >
      <View style={k.tileTop}>
        <Icon name={icon} color={tone} size={24} />
        <Icon name="arrow" color={tone} size={13} />
      </View>
      <Text style={[k.lineTitle, { color: tone }]}>{title}</Text>
      <Text style={{ fontSize: 12, color: tone }}>{desc}</Text>
    </Pressable>
  );
}
export const k = StyleSheet.create({
  headerWrap: {
    borderBottomWidth: 1,
    width: "100%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 18,
    minHeight: 58,
    maxWidth: 680,
    alignSelf: "center",
    width: "100%",
  },
  title: { fontWeight: "800", letterSpacing: -0.6, flex: 1 },
  brand: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dfe5f0",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  page: {
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 5,
    paddingBottom: 24,
    gap: 10,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  hero: {
    backgroundColor: "#172c52",
    borderRadius: 18,
    overflow: "hidden",
    width: "100%",
    aspectRatio: 2.28,
    minHeight: 142,
    maxHeight: 240,
    padding: 17,
    justifyContent: "center",
  },
  heroTitle: {
    fontSize: 26,
    color: "#f4f8ff",
    fontWeight: "800",
    letterSpacing: -0.9,
  },
  heroSub: { fontSize: 12, color: "#cfe0ff", lineHeight: 17 },
  heroCta: {
    backgroundColor: "#1c57d9",
    borderWidth: 1,
    borderColor: "#5b92ff",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  section: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginTop: 8,
    paddingHorizontal: 2,
  },
  sectionText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: muted,
    letterSpacing: 0.3,
  },
  meta: { fontSize: 12, color: muted, lineHeight: 17 },
  group: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    overflow: "hidden",
    ...cardShadow,
    ...webGlass(false, 22),
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 15,
    minHeight: 58,
  },
  lineTitle: { fontSize: 15.5, fontWeight: "700", color: ink },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  tile: { padding: 13, borderRadius: 14, gap: 3, flex: 1 },
  tileTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  empty: { alignItems: "center", padding: 22, gap: 7 },
  emptyIcon: {
    backgroundColor: "#e8f0ff",
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 3,
  },
  alert: {
    backgroundColor: "#fff4db",
    padding: 7,
    textAlign: "center",
    color: "#8a5609",
  },
  toast: {
    position: "absolute",
    alignSelf: "center",
    bottom: 18,
    maxWidth: "90%",
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: "#142442",
    elevation: 6,
  },
});
