import React, { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet } from "react-native";
import { Stack, usePathname } from "expo-router";
import { SessionProvider, useSession } from "../online/Session";
import { NoticeProvider } from "../online/NoticeCenter";
import ClipboardInvites from "../online/ClipboardInvites";
import { NicknameGate } from "../online/NicknameModal";
import { useAppViewport } from "../online/useAppViewport";
import { useGlobalWebHaptics } from "../online/haptics";
import { useTableLiveActivity } from "../online/liveActivity";
import BrandLoading, { setAppSplashVisible } from "../online/BrandLoading";
import { palette } from "../online/TableTheme";

function BootSplash() {
  const pathname = usePathname();
  const { restored, synced } = useSession();
  const isTable = pathname === "/table";
  const [minDone, setMinDone] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    setAppSplashVisible(true);
    const t = setTimeout(() => setMinDone(true), 1150);
    return () => {
      clearTimeout(t);
      setAppSplashVisible(false);
    };
  }, []);

  const readyToHide = minDone && restored && (!isTable || synced);

  useEffect(() => {
    if (!readyToHide || hidden) return;
    const anim = Animated.timing(fade, {
      toValue: 0,
      duration: 220,
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start(({ finished }) => {
      if (finished) {
        setHidden(true);
        setAppSplashVisible(false);
      }
    });
    return () => anim.stop();
  }, [readyToHide, hidden, fade]);

  if (hidden) return null;

  return (
    <Animated.View
      pointerEvents={readyToHide ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: isTable ? palette.arenaBg : palette.canvas,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 999,
          opacity: fade,
        },
      ]}
    >
      <BrandLoading
        dark={isTable}
        label={isTable ? "正在进入牌桌…" : "正在加载…"}
        sub="ai好友桌"
      />
    </Animated.View>
  );
}

function LiveActivityBridge() {
  const { me, restored, synced } = useSession();
  const pathname = usePathname();
  const readyRoom = restored && synced && pathname === "/table" ? (me?.room ?? null) : null;
  useTableLiveActivity(readyRoom, me);
  return null;
}

export default function Layout() {
  useAppViewport();
  useGlobalWebHaptics();
  return (
    <SessionProvider>
      <NoticeProvider>
        <ClipboardInvites>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: "#eef2f9" },
            }}
          >
            <Stack.Screen name="(main)" />
          </Stack>
          <LiveActivityBridge />
          <NicknameGate />
          <BootSplash />
        </ClipboardInvites>
      </NoticeProvider>
    </SessionProvider>
  );
}
