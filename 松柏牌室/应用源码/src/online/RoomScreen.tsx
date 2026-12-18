import { palette } from "./TableTheme";
import TableCard from "./TableCard";
import RoomSettings from "./RoomSettings";
import { AdviceStylePanel } from "./AdviceSettings";
import React, { useEffect, useState } from "react";
import { View, AppState, Text, StyleSheet } from "react-native";
import { Pressable } from "./HapticPressable";
import { PlayingCard } from "./PlayingCard";
import { Panel, Field, Row, Copy, Button } from "./ui";
import type { Run } from "./ui";
import type { Profile, Room } from "./types";

export default function RoomScreen({
  settings = false,
  startInvites = false,
  r,
  me,
  run,
  notice,
  onClose,
  onLeaveRoom,
}: {
  settings?: boolean;
  startInvites?: boolean;
  r: Room;
  me: Profile;
  run: Run;
  notice: (x: string) => void;
  onClose?: () => void;
  onLeaveRoom?: () => void;
}) {
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState("");
  const [active, setActive] = useState(true);
  const [tab, setTab] = useState<"room" | "ai">("room");

  const t = r.hand;
  const member = r.members.find((m) => m.id === me.id)!;
  const host = me.id === r.owner;
  const manager = host || member.admin;

  const cmd = (op: string, args: Record<string, unknown> = {}) =>
    run(op, { room: r.id, number: r.number, version: r.version, ...args });

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => sub.remove();
  }, []);

  const safe = (op: string, to = "") => {
    const key = op + to;
    if (confirm === key) {
      setConfirm("");
      void cmd(op, { to });
    } else setConfirm(key);
  };
  const label = (op: string, defaultLabel: string, to = "") =>
    confirm === op + to ? "再次点击确认" : defaultLabel;

  if (!settings) {
    return (
      <>
        {t?.street === "done" && (
          <Panel title={"第 " + r.number + " 手 · 结算"}>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {t.board.map((c, i) => (
                <TableCard key={i} card={c} width={34} motion={false} />
              ))}
            </View>
            {t.awards.map((a, i) => (
              <View
                key={i}
                style={{
                  gap: 4,
                  borderBottomWidth: 1,
                  borderColor: palette.line,
                  paddingBottom: 8,
                }}
              >
                <Text style={{ color: palette.inkMuted, fontSize: 11.5 }}>
                  {a.kind === "refund"
                    ? "未跟注退回"
                    : i === 0
                      ? "主池"
                      : "边池"}{" "}
                  · {a.amount}
                </Text>
                {a.shares.map((x) => (
                  <View
                    key={x.seat}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: palette.ink,
                        fontWeight: "700",
                        fontSize: 14,
                      }}
                    >
                      {t.seats[x.seat].name}
                    </Text>
                    <Text
                      style={{
                        color:
                          a.kind === "refund" ? palette.inkMuted : palette.win,
                        fontSize: 18,
                        fontWeight: "800",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {a.kind === "refund" ? "退回 " : "赢得底池 "}
                      {x.amount.toLocaleString("zh-CN")}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
            {t.seats
              .filter((p, i) => p.hole.length > 0 && i !== t.pos)
              .map((p, idx) => (
                <Row key={p.id || p.name + idx}>
                  <Copy>{p.name}</Copy>
                  {p.hole.map((c, i) => (
                    <PlayingCard
                      key={i}
                      card={active ? c : undefined}
                      hidden={!active}
                    />
                  ))}
                </Row>
              ))}
            {r.peek && t.pos >= 0 && (
              <>
                {!r.requests.some((q) => q.from === me.id) &&
                  r.members
                    .filter(
                      (m) =>
                        m.id !== me.id &&
                        t.seats.some(
                          (p) => (p.id ? p.id === m.id : p.name === m.name) && !p.hole.length,
                        ),
                    )
                    .map((m) => (
                      <Button
                        key={m.id}
                        title={"请求局后看牌 · 1 金豆 · " + m.name}
                        press={() => void cmd("peekRequest", { to: m.id })}
                      />
                    ))}
                {r.requests.map((q) => (
                  <View key={q.from}>
                    <Copy>
                      {r.members.find((m) => m.id === q.from)?.name} →{" "}
                      {r.members.find((m) => m.id === q.to)?.name} ·{" "}
                      {q.status === "pending"
                        ? "待同意"
                        : q.status === "granted"
                          ? "已同意"
                          : "已拒绝"}
                    </Copy>
                    {q.to === me.id && q.status === "pending" && (
                      <Row>
                        <Button
                          title="同意亮牌"
                          press={() => void cmd("peekAllow", { to: q.from })}
                        />
                        <Button
                          title="拒绝"
                          press={() => void cmd("peekDeny", { to: q.from })}
                        />
                      </Row>
                    )}
                  </View>
                ))}
              </>
            )}
          </Panel>
        )}
      </>
    );
  }

  const pendingBlock =
    manager && r.pending.length > 0 ? (
      <Panel title={`待审批申请（${r.pending.length}）`}>
        {r.pending.map((p) => (
          <Row key={p.id}>
            <Text
              style={{
                flex: 1,
                fontSize: 14,
                fontWeight: "700",
                color: palette.ink,
              }}
            >
              {p.name}
            </Text>
            <Button
              primary
              title="同意"
              press={() => void cmd("approve", { to: p.id })}
            />
            <Button
              title="拒绝"
              press={() => void cmd("reject", { to: p.id })}
            />
          </Row>
        ))}
      </Panel>
    ) : null;

  if (startInvites) {
    return (
      <View style={{ gap: 10 }}>
        {pendingBlock}
        {manager && (
          <Panel title="按玩家编号定向邀请">
            <Field label="对方玩家编号" value={target} change={setTarget} />
            <Button
              primary
              title="发送邀请"
              press={() =>
                void cmd("invite", { to: target.trim() }).then(
                  (v) => v && notice("已发送"),
                )
              }
            />
          </Panel>
        )}
      </View>
    );
  }

  const canEditRoom = host && ["waiting", "playing", "paused"].includes(r.status);

  return (
    <View style={{ flex: 1 }}>
      {canEditRoom && (
        <View style={s.tabWrap}>
          <View accessibilityRole="tablist" style={s.tabs}>
            {(
              [
                ["room", "房间设置"],
                ["ai", "我的 AI 打法"],
              ] as const
            ).map(([key, text]) => {
              const selected = tab === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setTab(key)}
                  style={[s.tab, selected && s.tabActive]}
                >
                  <Text style={[s.tabText, selected && s.tabTextActive]}>
                    {text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {canEditRoom && tab === "room" ? (
        <View style={{ flex: 1 }}>
          {pendingBlock && (
            <View style={{ paddingHorizontal: 14, paddingTop: 10 }}>
              {pendingBlock}
            </View>
          )}
          <RoomSettings
            room={r}
            send={run}
            me={me}
            onSaved={onClose}
            onCancel={onClose}
            onTogglePause={() =>
              void cmd(r.status === "paused" ? "resume" : "pause")
            }
            onLeaveRoom={onLeaveRoom}
            leaveDisabled={member.leaving}
            leaveLabel={member.leaving ? "本手后离开" : "离开房间"}
            onCloseRoom={() => safe("close")}
            closeRoomLabel={label("close", "关闭房间（打完本局结算）")}
            onDissolveRoom={() => safe("dissolve")}
            dissolveRoomLabel={label("dissolve", "解散房间（立即清空数据）")}
          />
        </View>
      ) : (
        <AdviceStylePanel
          onSaved={onClose}
          onLeaveRoom={onLeaveRoom}
          leaveDisabled={member.leaving}
          leaveLabel={member.leaving ? "本手后离开" : "离开房间"}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tabWrap: {
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: palette.subtle,
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: palette.surface,
    shadowColor: "#121c2d",
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  tabText: { fontSize: 13, fontWeight: "700", color: palette.inkMuted },
  tabTextActive: { color: palette.brand, fontWeight: "800" },
});
