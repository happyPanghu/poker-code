import React, { useEffect, useState } from "react";
import { Animated, BackHandler, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "./HapticPressable";
import { TableTheme, palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

/**
 * 统一弹层与侧滑抽屉容器：
 * - drawer：随入口按钮方向侧滑（左侧按钮从左滑出，右侧按钮从右滑出）
 * - sheet：房间设置等底部弹层（宽屏自动居中）
 * - modal：离房确认、换座、补筹、邀请、玩家资料卡居中轻量弹窗
 */
export default function TableRail({
  title,
  close,
  children,
  foot,
  headerRight,
  history = false,
  noScroll = false,
  variant = "sheet",
  side = "right",
  wide,
  motion,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  history?: boolean;
  noScroll?: boolean;
  variant?: "sheet" | "modal" | "drawer";
  foot?: React.ReactNode;
  headerRight?: React.ReactNode;
  side?: "left" | "right";
  wide: boolean;
  motion: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const isDrawer = variant === "drawer";
  const isModal = !isDrawer && (variant === "modal" || wide);
  const drawerW = wide ? Math.min(540, Math.floor(width * 0.56)) : Math.floor(width * 0.88);
  const [shift] = useState(
    () =>
      new Animated.Value(
        motion ? (isDrawer ? (side === "left" ? -drawerW : drawerW) : 28) : 0,
      ),
  );
  const [animating, setAnimating] = useState(motion);

  useEffect(() => {
    const anim = Animated.timing(shift, {
      toValue: 0,
      duration: motion ? 200 : 0,
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start(({ finished }) => {
      if (finished) setAnimating(false);
    });
    return () => anim.stop();
  }, [shift, motion]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    if (Platform.OS === "web") window.addEventListener("keydown", escape);
    return () => {
      back.remove();
      if (Platform.OS === "web") window.removeEventListener("keydown", escape);
    };
  }, [close]);

  const sheetMaxH = Math.max(360, Math.floor(height * 0.85));

  return (
    <TableTheme.Provider value={false}>
      <View
        nativeID="poker-panel-overlay"
        onAccessibilityEscape={close}
        style={[
          StyleSheet.absoluteFill,
          s.scrim,
          isDrawer
            ? side === "left"
              ? s.drawerLeftAlign
              : s.drawerRightAlign
            : isModal
              ? s.centerAlign
              : s.bottomAlign,
        ]}
      >
        <Pressable
          accessibilityLabel="返回牌桌"
          accessibilityRole="button"
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          nativeID="poker-drawer"
          style={[
            s.container,
            isDrawer
              ? [
                  side === "left" ? s.drawerLeftBox : s.drawerRightBox,
                  { width: drawerW },
                ]
              : isModal
                ? [
                    s.modalBox,
                    {
                      maxWidth: variant === "modal" ? 350 : 460,
                      maxHeight: sheetMaxH,
                    },
                  ]
                : [s.sheetBox, { maxHeight: sheetMaxH }],
            animating && {
              transform: [
                isDrawer ? { translateX: shift } : { translateY: shift },
              ],
            },
          ]}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={isDrawer || noScroll || history ? { flex: 1 } : { flexShrink: 1 }}
          >
            <View style={s.header}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={s.title}
              >
                {title}
              </Text>
              {headerRight}

            </View>

            {history || noScroll ? (
              children
            ) : (
              <ScrollView
                key={title}
                keyboardShouldPersistTaps="handled"
                style={isDrawer ? { flex: 1 } : { flexGrow: 0, flexShrink: 1 }}
                contentContainerStyle={s.body}
              >
                {children}
              </ScrollView>
            )}
            {foot && <View style={s.footWrap}>{foot}</View>}
          </KeyboardAvoidingView>
        </Animated.View>
      </View>
    </TableTheme.Provider>
  );
}

const s = StyleSheet.create({
  scrim: {
    backgroundColor: "rgba(10, 20, 42, 0.44)",
    zIndex: 20,
    ...webGlass(true, 8),
  },
  drawerLeftAlign: { justifyContent: "flex-start", alignItems: "flex-start" },
  drawerRightAlign: { justifyContent: "flex-start", alignItems: "flex-end" },
  bottomAlign: { justifyContent: "flex-end", alignItems: "center" },
  centerAlign: { justifyContent: "center", alignItems: "center", padding: 16 },
  container: {
    flexShrink: 1,
    backgroundColor: "rgba(244, 247, 253, 0.84)",
    overflow: "hidden",
    shadowColor: "#09152b",
    shadowOpacity: 0.28,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 8 },
    elevation: 16,
    ...webGlass(false, 28),
  },
  drawerLeftBox: {
    height: "100%",
    borderRightWidth: 1,
    borderRightColor: palette.glassBorder,
  },
  drawerRightBox: {
    height: "100%",
    borderLeftWidth: 1,
    borderLeftColor: palette.glassBorder,
  },
  sheetBox: {
    width: "100%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: palette.glassBorder,
  },
  modalBox: {
    width: "92%",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.glassBorder,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingLeft: 16,
    paddingRight: 10,
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.62)",
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  title: {
    flex: 1,
    color: palette.ink,
    fontSize: 16,
    fontWeight: "800",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.subtle,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 14, fontWeight: "700", color: palette.inkMuted },
  body: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  footWrap: {
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    padding: 10,
  },
});
