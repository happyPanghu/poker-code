import React, { useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import type { PlayerCardCache } from "./playerCardCache";
import { useSession } from "./Session";
import { Button, Copy, Field, Row } from "./ui";
import { palette } from "./TableTheme";
import Portrait from "./Portrait";
import BrandLoading from "./BrandLoading";
import type { Member, Room } from "./types";

export default function PlayerCard({
  room,
  player,
  cache,
}: {
  room: Room;
  player: Member;
  cache: PlayerCardCache;
}) {
  const { me, run, busy, notice } = useSession();
  const { card, failed } = useSyncExternalStore(cache.subscribe, () => cache.read(player.id));
  const [form, setForm] = useState<"note" | "report" | null>(null);
  const [draft, setDraft] = useState("");
  const own = me?.id === player.id;
  async function interact(action: string, args: Record<string, unknown> = {}) {
    const result = await run("playerInteract", {
      room: room.id,
      to: player.id,
      action,
      ...args,
    });
    if (result?.playerCard) {
      cache.put(player.id, result.playerCard);
      setForm(null);
    }
  }
  const pct = (n: number) =>
    card?.played ? Math.round((n * 100) / card.played) + "%" : "—";
  const role = player.bot
    ? "陪练"
    : room.owner === player.id
      ? "房主"
      : player.admin
        ? "管理员"
        : "玩家";
  return (
    <>
      <View style={s.head}>
        <Portrait id={player.id} choice={player.avatar} size={56} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{player.name}</Text>
          <Copy>
            {role} ·{" "}
            {player.watching ? "观战" : (player.seatNo ?? 0) + 1 + " 号座"} ·{" "}
            {player.stack} 筹码
          </Copy>
        </View>
      </View>
      {!card ? (
        failed ? (
          <Button
            title="重新读取玩家资料"
            press={() => {
              void cache.load(player.id, true);
            }}
          />
        ) : (
          <BrandLoading compact label="正在读取玩家资料…" />
        )
      ) : (
        <>
          <Copy>本桌最近 50 手已结算牌局</Copy>
          <View style={s.metrics}>
            {[
              ["参与手数", card.played],
              ["主动入池", pct(card.voluntary)],
              ["翻前加注", pct(card.raised)],
            ].map(([label, value]) => (
              <View key={label} style={s.metric}>
                <Text style={s.caption}>{label}</Text>
                <Text style={s.value}>{value}</Text>
              </View>
            ))}
          </View>
          {!own && (
            <>
              <Button
                title={card.note ? "私人备注 · " + card.note : "添加私人备注"}
                press={() => {
                  setDraft(card.note);
                  setForm("note");
                }}
              />
              {form === "note" && (
                <>
                  <Field
                    label="仅自己可见 · 最多 80 字"
                    value={draft}
                    change={(v) => setDraft(v.slice(0, 80))}
                  />
                  <Button
                    title="保存备注"
                    disabled={busy}
                    press={() => void interact("note", { note: draft })}
                  />
                </>
              )}
              <Row>
                <Button
                  title={(card.liked ? "已赞 " : "点赞 ") + card.likes}
                  disabled={busy || card.liked}
                  press={() => void interact("like")}
                />
                <Button
                  title={card.muted ? "解除屏蔽互动" : "屏蔽互动"}
                  disabled={busy}
                  press={() => void interact("mute", { muted: !card.muted })}
                />
                <Button
                  title="举报"
                  press={() => {
                    setForm("report");
                    setDraft("");
                  }}
                />
              </Row>
              {form === "report" && (
                <>
                  <Field
                    label="举报原因"
                    value={draft}
                    change={(v) => setDraft(v.slice(0, 120))}
                  />
                  <Button
                    title="提交举报"
                    disabled={busy || draft.trim().length < 2}
                    press={async () => {
                      if (
                        await run("report", {
                          room: room.id,
                          reason:
                            "举报玩家 " +
                            player.name +
                            "（" +
                            player.id +
                            "）：" +
                            draft.trim(),
                        })
                      ) {
                        setForm(null);
                        notice("举报已提交");
                      }
                    }}
                  />
                </>
              )}
              <Copy>道具 1 金豆 · 今日剩余 {card.remaining} 次</Copy>
              <View style={s.props}>
                {["👏", "🌹", "🎉", "❤️", "🍅", "🥚"].map((emoji) => (
                  <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={"向" + player.name + "发送" + emoji}
                    disabled={busy || !card.remaining}
                    onPress={() => void interact("prop", { emoji })}
                    style={[s.prop, { opacity: card.remaining ? 1 : 0.45 }]}
                  >
                    <Text style={{ fontSize: 23 }}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </>
  );
}
const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { color: palette.ink, fontWeight: "800", fontSize: 18 },
  metrics: {
    flexDirection: "row",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.line,
  },
  metric: { flex: 1, alignItems: "center", gap: 5 },
  caption: { color: palette.inkMuted, fontSize: 12 },
  value: { color: palette.ink, fontWeight: "800", fontSize: 18, fontVariant: ["tabular-nums"] },
  props: { flexDirection: "row", flexWrap: "wrap", gap: 3 },
  prop: {
    minWidth: 40,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
