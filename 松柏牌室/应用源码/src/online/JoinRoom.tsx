import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { request } from "./client";
import { useSession } from "./Session";
import { Button } from "./ui";
import { Empty, Group, Heading, Icon, ink, mint, muted } from "./Shell";
import { inviteCode } from "./invites";
import { useInvitePrompt } from "./ClipboardInvites";
import { useEnterRoom } from "./enterRoom";
import type { Match } from "./types";
import { dealRuleText } from "./dealRule";
import { palette } from "./TableTheme";
import BrandLoading from "./BrandLoading";

export default function JoinRoom({
  initialCode,
  invitedRoom,
}: {
  initialCode: string;
  invitedRoom?: string;
}) {
  const { token, me } = useSession();
  const prompt = useInvitePrompt();
  const enterRoom = useEnterRoom();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(false);
  const [autoState, setAutoState] = useState<"idle" | "entering" | "pending" | "failed">(() =>
    invitedRoom || initialCode ? "entering" : "idle",
  );
  const sequence = useRef(0);
  const enteredRef = useRef("");

  // 邀请链接 / 房号直达时直接进房，无多余确认步骤
  useEffect(() => {
    const key = invitedRoom ? `room:${invitedRoom}` : initialCode ? `code:${initialCode}` : "";
    if (!key || !me || enteredRef.current === key) return;
    enteredRef.current = key;
    setAutoState("entering");
    const target = invitedRoom ? { room: invitedRoom } : { code: initialCode };
    void enterRoom(target, true).then((outcome) => {
      if (outcome === "pending") setAutoState("pending");
      else if (outcome === "failed") setAutoState("failed");
    });
  }, [invitedRoom, initialCode, me, enterRoom]);

  function edit(value: string) {
    const code = inviteCode(value);
    if (code) {
      Keyboard.dismiss();
      prompt(code);
      return;
    }
    sequence.current++;
    setQuery(value);
    setMatches(null);
    setSearching(false);
    setError(false);
  }

  async function search() {
    const name = query.trim();
    if (!name || name.length > 30 || searching) return;
    Keyboard.dismiss();
    const id = ++sequence.current;
    setSearching(true);
    setError(false);
    setMatches(null);
    try {
      const result = await request("search", { query: name }, token);
      if (sequence.current === id) setMatches(result.matches ?? []);
    } catch {
      if (sequence.current === id) setError(true);
    } finally {
      if (sequence.current === id) setSearching(false);
    }
  }

  if (autoState === "entering") {
    return (
      <Group>
        <View style={s.message}>
          <BrandLoading compact label="正在进入房间…" />
        </View>
      </Group>
    );
  }

  if (autoState === "pending" || autoState === "failed") {
    return (
      <Group>
        <View style={s.message}>
          <Text accessibilityLiveRegion="polite" style={s.info}>
            {autoState === "pending"
              ? "该房间开启了入房审批，申请已发送给房主，通过后会自动出现在好友桌。"
              : "房间已关闭或邀请已失效，无法进入。"}
          </Text>
          <Button
            primary
            title="返回好友桌"
            press={() => router.replace("/play")}
          />
        </View>
      </Group>
    );
  }

  return (
    <>
      <Group>
        <View style={s.form}>
          <Text style={s.label}>房间名</Text>
          <View style={s.row}>
            <TextInput
              accessibilityLabel="房间名"
              placeholder="输入房间名或粘贴邀请链接"
              placeholderTextColor={muted}
              style={s.input}
              value={query}
              onChangeText={edit}
              onSubmitEditing={() => void search()}
              returnKeyType="search"
              autoCorrect={false}
            />
            <Button
              primary
              title={searching ? "搜索中…" : "搜索"}
              disabled={searching || !query.trim() || query.trim().length > 30}
              press={() => void search()}
            />
          </View>
          {query.trim().length > 30 && <Text style={s.info}>房间名最多 30 字</Text>}
        </View>
      </Group>
      {error && (
        <Group>
          <View style={s.message}>
            <Text accessibilityLiveRegion="polite" style={s.info}>
              搜索失败，请检查连接后重新搜索。
            </Text>
          </View>
        </Group>
      )}
      {matches !== null &&
        (matches.length === 0 ? (
          <Group>
            <Empty
              icon="search"
              title="无此房间"
              sub={`没有找到与「${query.trim()}」匹配的房间，请核对房间名。`}
            />
          </Group>
        ) : (
          <>
            <Heading title="搜索结果" value={matches.length + " 个房间"} />
            {matches.map((m) => (
              <Pressable
                key={m.id}
                accessibilityRole="button"
                accessibilityLabel={`进入房间 ${m.title}，${m.count}/${m.capacity} 人`}
                onPress={() => void enterRoom({ room: m.id })}
                style={({ pressed }) => [s.result, pressed && s.pressed]}
              >
                <View style={s.icon}>
                  <Icon name="rooms" color={mint} size={24} />
                </View>
                <View style={s.description}>
                  <Text style={s.name}>{m.title}</Text>
                  <Text style={s.info}>
                    {m.count >= m.capacity
                      ? "座位已满（可进房旁观）"
                      : m.count + "/" + m.capacity + " 人已入座"}{" "}
                    · {m.approval ? "须审批" : "点击直接进入"}
                  </Text>
                  {(m.dealMode === "favored" || m.pendingDealMode === "favored") && (
                    <Text style={s.info}>{dealRuleText(m)}</Text>
                  )}
                </View>
                <View style={s.action}>
                  <Text style={s.actionText}>进入房间</Text>
                  <Icon name="arrow" size={12} color="#fff" />
                </View>
              </Pressable>
            ))}
          </>
        ))}
    </>
  );
}

const s = StyleSheet.create({
  form: { padding: 15, gap: 9 },
  label: { fontWeight: "700", color: ink, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.lineStrong,
    paddingHorizontal: 12,
    color: ink,
    fontSize: 16,
  },
  result: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: palette.line,
    borderLeftWidth: 4,
    borderLeftColor: mint,
  },
  pressed: { backgroundColor: palette.brandSoft },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: palette.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  description: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 18, fontWeight: "800", color: ink },
  info: { fontSize: 13, color: muted, lineHeight: 19 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: mint,
  },
  actionText: { fontSize: 13, fontWeight: "700", color: "#fff" },
  message: { padding: 16, gap: 10 },
});
