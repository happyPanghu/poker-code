import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Animated, Easing, Modal, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import Svg, { Path } from "react-native-svg";
import { useSession } from "./Session";
import { storage } from "./client";
import { palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";
import type { Notice } from "./types";

const NOTICE_STATE_KEY = "poker-notice-state-v1";

type StoredNoticeState = {
  once: Record<string, number>;
  daily: Record<string, string>;
  read: Record<string, number>;
};

const emptyStored: StoredNoticeState = { once: {}, daily: {}, read: {} };

function todayKey() {
  return new Date(Date.now() + 28800000).toISOString().slice(0, 10);
}

function readStoredSync(): StoredNoticeState {
  if (Platform.OS !== "web" || typeof window === "undefined") return emptyStored;
  try {
    const raw = window.localStorage.getItem(NOTICE_STATE_KEY);
    if (!raw) return emptyStored;
    const parsed = JSON.parse(raw) as Partial<StoredNoticeState>;
    return {
      once: parsed.once && typeof parsed.once === "object" ? parsed.once : {},
      daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
      read: parsed.read && typeof parsed.read === "object" ? parsed.read : {},
    };
  } catch {
    return emptyStored;
  }
}

function persistStored(next: StoredNoticeState) {
  const serialized = JSON.stringify(next);
  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(NOTICE_STATE_KEY, serialized);
    } catch {
      // ignore storage quota errors
    }
  } else {
    void storage.set(NOTICE_STATE_KEY, serialized).catch(() => {});
  }
}

function publicNoticesUrl(): string | null {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return window.location.origin + "/api/notices";
  }
  const ws = process.env.EXPO_PUBLIC_POKER_URL;
  if (!ws) return null;
  try {
    const u = new URL(ws);
    u.protocol = u.protocol === "wss:" ? "https:" : "http:";
    u.pathname = "/api/notices";
    u.search = "";
    return u.toString();
  } catch {
    return null;
  }
}

function isDismissed(
  notice: Notice,
  stored: StoredNoticeState,
  sessionDismissed: Record<string, number>,
): boolean {
  if (notice.frequency === "always") {
    return sessionDismissed[notice.id] === notice.updatedAt;
  }
  if (notice.frequency === "session") {
    return sessionDismissed[notice.id] === notice.updatedAt;
  }
  if (notice.frequency === "daily") {
    return stored.daily[notice.id] === todayKey() + ":" + notice.updatedAt;
  }
  return stored.once[notice.id] === notice.updatedAt;
}

type NoticeCtx = {
  notices: Notice[];
  marqueeNotices: Notice[];
  unreadCount: number;
  isRead: (n: Notice) => boolean;
  markRead: (n: Notice) => void;
  markAllRead: () => void;
  dismissNotice: (n: Notice) => void;
  openNotice: (n: Notice) => void;
};

const Context = createContext<NoticeCtx | null>(null);

export function useNotices() {
  const v = useContext(Context);
  if (!v) throw Error("Missing NoticeProvider");
  return v;
}

export function NoticeProvider({ children }: { children: React.ReactNode }) {
  const { me } = useSession();
  const [publicList, setPublicList] = useState<Notice[]>([]);
  const [stored, setStored] = useState<StoredNoticeState>(readStoredSync);
  const [sessionDismissed, setSessionDismissed] = useState<Record<string, number>>({});
  const [splashCleared, setSplashCleared] = useState(false);
  const [manualNotice, setManualNotice] = useState<Notice | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSplashCleared(true), 1300);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let alive = true;
    void storage.get(NOTICE_STATE_KEY).then((raw) => {
      if (!alive || !raw) return;
      try {
        const parsed = JSON.parse(raw) as Partial<StoredNoticeState>;
        setStored({
          once: parsed.once && typeof parsed.once === "object" ? parsed.once : {},
          daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
          read: parsed.read && typeof parsed.read === "object" ? parsed.read : {},
        });
      } catch {
        // ignore invalid json
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (me?.notices) return;
    const url = publicNoticesUrl();
    if (!url) return;
    let alive = true;
    void fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && Array.isArray(data?.notices)) setPublicList(data.notices);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [me?.notices]);

  const notices = useMemo(
    () => (me?.notices ? me.notices : publicList),
    [me?.notices, publicList],
  );

  const updateStored = useCallback(
    (updater: (prev: StoredNoticeState) => StoredNoticeState) => {
      setStored((prev) => {
        const next = updater(prev);
        persistStored(next);
        return next;
      });
    },
    [],
  );

  const isRead = useCallback(
    (n: Notice) => stored.read[n.id] === n.updatedAt,
    [stored.read],
  );

  const markRead = useCallback(
    (n: Notice) => {
      updateStored((prev) => ({
        ...prev,
        read: { ...prev.read, [n.id]: n.updatedAt },
      }));
    },
    [updateStored],
  );

  const markAllRead = useCallback(() => {
    updateStored((prev) => {
      const read = { ...prev.read };
      for (const n of notices) read[n.id] = n.updatedAt;
      return { ...prev, read };
    });
  }, [notices, updateStored]);

  const dismissNotice = useCallback(
    (n: Notice) => {
      setSessionDismissed((prev) => ({ ...prev, [n.id]: n.updatedAt }));
      updateStored((prev) => {
        const read = { ...prev.read, [n.id]: n.updatedAt };
        if (n.frequency === "once") {
          return { ...prev, read, once: { ...prev.once, [n.id]: n.updatedAt } };
        }
        if (n.frequency === "daily") {
          return {
            ...prev,
            read,
            daily: { ...prev.daily, [n.id]: todayKey() + ":" + n.updatedAt },
          };
        }
        return { ...prev, read };
      });
    },
    [updateStored],
  );

  const openNotice = useCallback(
    (n: Notice) => {
      markRead(n);
      setManualNotice(n);
    },
    [markRead],
  );

  const strongQueue = useMemo(
    () =>
      notices.filter(
        (n) =>
          n.level === "strong" && !isDismissed(n, stored, sessionDismissed),
      ),
    [notices, stored, sessionDismissed],
  );

  const marqueeNotices = useMemo(
    () =>
      notices.filter(
        (n) =>
          n.level === "medium" && !isDismissed(n, stored, sessionDismissed),
      ),
    [notices, stored, sessionDismissed],
  );

  const unreadCount = useMemo(
    () => notices.filter((n) => !isRead(n)).length,
    [notices, isRead],
  );

  const activeModal = manualNotice ?? (splashCleared ? strongQueue[0] ?? null : null);
  const isManual = !!manualNotice;

  return (
    <Context.Provider
      value={{
        notices,
        marqueeNotices,
        unreadCount,
        isRead,
        markRead,
        markAllRead,
        dismissNotice,
        openNotice,
      }}
    >
      {children}
      {activeModal && (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (isManual) setManualNotice(null);
            else dismissNotice(activeModal);
          }}
        >
          <View style={s.backdrop}>
            
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => {
                  if (isManual) setManualNotice(null);
                  else dismissNotice(activeModal);
                }}
              />

            <View style={s.modalCard}>
              <View style={s.modalHead}>
                <View style={s.badgeRow}>
                  <View
                    style={[
                      s.levelBadge,
                      activeModal.level === "strong" && s.levelStrong,
                      activeModal.level === "medium" && s.levelMedium,
                    ]}
                  >
                    <Text
                      style={[
                        s.levelBadgeText,
                        activeModal.level === "strong" && { color: "#c92a2a" },
                        activeModal.level === "medium" && { color: "#9c6300" },
                      ]}
                    >
                      {activeModal.level === "strong"
                        ? "重要公告"
                        : activeModal.level === "medium"
                          ? "系统播报"
                          : activeModal.personal
                            ? "专属通知"
                            : "站内消息"}
                    </Text>
                  </View>
                  {!isManual && strongQueue.length > 1 && (
                    <Text style={s.queueCount}>1 / {strongQueue.length}</Text>
                  )}
                </View>

              </View>
              <Text style={s.modalTitle}>{activeModal.title}</Text>
              <ScrollView
                style={s.modalScroll}
                contentContainerStyle={{ paddingVertical: 4 }}
              >
                <Text style={s.modalBody}>{activeModal.content}</Text>
              </ScrollView>
              <Text style={s.modalTime}>
                发布于{" "}
                {new Date(activeModal.updatedAt).toLocaleString("zh-CN", {
                  hour12: false,
                })}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (isManual) setManualNotice(null);
                  else dismissNotice(activeModal);
                }}
                style={({ pressed }) => [
                  s.confirmBtn,
                  pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] },
                ]}
              >
                <Text style={s.confirmText}>
                  {!isManual && strongQueue.length > 1 ? "下一条" : "我知道了"}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      )}
    </Context.Provider>
  );
}

/** 中等提醒：页面顶部毛玻璃滚动公告条，支持点击看全文、右侧 × 关闭 */
export function NoticeMarqueeBar() {
  const { marqueeNotices, dismissNotice, openNotice } = useNotices();
  const active = marqueeNotices[0];
  const [boxW, setBoxW] = useState(0);
  const [textW, setTextW] = useState(0);
  const [shift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    shift.setValue(0);
    if (!active || !boxW || !textW) return;
    if (textW <= boxW - 4) return;
    const distance = boxW + textW;
    const duration = Math.max(6000, Math.round((distance / 46) * 1000));
    shift.setValue(boxW);
    const anim = Animated.loop(
      Animated.timing(shift, {
        toValue: -textW,
        duration,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [active, boxW, textW, shift]);

  if (!active) return null;

  const line = `${active.title}：${active.content.replace(/\s+/g, " ")}`;

  return (
    <View style={s.marqueeOuter}>
      <View style={s.marqueeBar}>
        <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
          <Path
            d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            stroke={palette.brand}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`查看公告 ${active.title}`}
          onPress={() => openNotice(active)}
          onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}
          style={s.marqueeClip}
        >
          <Animated.View
            style={{
              flexDirection: "row",
              transform: [{ translateX: shift }],
            }}
          >
            <Text
              numberOfLines={1}
              onLayout={(e) => setTextW(e.nativeEvent.layout.width)}
              style={s.marqueeText}
            >
              {line}
            </Text>
          </Animated.View>
        </Pressable>
        {active.closable && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭顶部公告"
            hitSlop={8}
            onPress={() => dismissNotice(active)}
            style={s.marqueeClose}
          >
            <Text style={s.marqueeCloseText}>✕</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(12, 24, 48, 0.46)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    ...webGlass(true, 10),
  },
  modalCard: {
    width: "100%",
    maxWidth: 390,
    maxHeight: "82%",
    backgroundColor: "rgba(255, 255, 255, 0.90)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    padding: 20,
    gap: 12,
    shadowColor: "#0e2246",
    shadowOpacity: 0.22,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
    ...webGlass(false, 28),
  },
  modalHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  levelBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.brandSoft,
  },
  levelStrong: {
    backgroundColor: palette.dangerSoft,
  },
  levelMedium: {
    backgroundColor: palette.goldSoft,
  },
  levelBadgeText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: palette.brand,
  },
  queueCount: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: palette.subtle,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 13, fontWeight: "700", color: palette.inkMuted },
  modalTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: palette.ink,
    letterSpacing: -0.3,
  },
  modalScroll: {
    maxHeight: 280,
  },
  modalBody: {
    fontSize: 14.5,
    lineHeight: 22,
    color: palette.inkMuted,
  },
  modalTime: {
    fontSize: 11.5,
    color: palette.inkDim,
  },
  confirmBtn: {
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: palette.brand,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  confirmText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#ffffff",
  },
  marqueeOuter: {
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  marqueeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(238, 244, 255, 0.82)",
    borderWidth: 1,
    borderColor: palette.brandBorder,
    ...webGlass(false, 18),
  },
  marqueeClip: {
    flex: 1,
    overflow: "hidden",
    justifyContent: "center",
    minHeight: 24,
  },
  marqueeText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: palette.ink,
    flexShrink: 0,
  },
  marqueeClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20, 32, 51, 0.06)",
  },
  marqueeCloseText: {
    fontSize: 11,
    fontWeight: "800",
    color: palette.inkMuted,
  },
});
