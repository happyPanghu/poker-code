import { useRef, useState } from "react";
import { Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { randomUUID } from "expo-crypto";
import WalletSlider from "./WalletSlider";
import { Button, type Run } from "./ui";
import { palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

export type Currency = "coins" | "beans";

export default function RechargeDialog({
  currency,
  coinsBalance,
  beansBalance,
  initial,
  busy,
  offline,
  message,
  close,
  run,
  done,
}: {
  currency: Currency;
  coinsBalance: number;
  beansBalance: number;
  initial: number;
  busy: boolean;
  offline: boolean;
  message: string;
  close: () => void;
  run: Run;
  done: (amount: number, targetCurrency: Currency) => void;
}) {
  const [active, setActive] = useState<Currency>(currency);
  const beans = active === "beans";
  const name = beans ? "金豆" : "金币";
  const balance = beans ? beansBalance : coinsBalance;
  const min = beans ? 1 : 100;
  const max = beans ? 100 : 100000;
  const [input, setInput] = useState(
    String(Math.min(max, Math.max(min, initial))),
  );
  const amount = Number(input);
  const valid = /^\d+$/.test(input) && amount >= min && amount <= max;
  const attempt = useRef<{ currency: Currency; amount: number; id: string } | null>(
    null,
  );

  function switchCurrency(next: Currency) {
    if (next === active || busy) return;
    setActive(next);
    setInput(next === "beans" ? "20" : "10000");
    attempt.current = null;
  }

  async function submit() {
    if (!valid || busy || offline) return;
    if (
      attempt.current?.currency !== active ||
      attempt.current?.amount !== amount
    ) {
      attempt.current = {
        currency: active,
        amount,
        id: randomUUID().replace(/-/g, "").slice(0, 24),
      };
    }
    const result = await run(beans ? "refillBeans" : "refill", {
      amount,
      rechargeId: attempt.current.id,
    });
    if (result?.me) done(amount, active);
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <View nativeID="poker-recharge" style={s.overlay}>
        <Pressable accessibilityLabel="关闭充值" accessibilityRole="button" onPress={close} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={s.panel}>
          {/* 金币 / 金豆 切换标签 */}
          <View accessibilityRole="tablist" style={s.tabs}>
            {(
              [
                ["coins", "充值金币"],
                ["beans", "充值金豆"],
              ] as const
            ).map(([key, label]) => {
              const selected = active === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  disabled={busy}
                  onPress={() => switchCurrency(key)}
                  style={[s.tab, selected && s.tabActive]}
                >
                  <Text
                    style={[
                      s.tabText,
                      selected && {
                        color: key === "beans" ? palette.gold : palette.brand,
                        fontWeight: "800",
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={s.caption}>
            当前{name}余额 {balance.toLocaleString("zh-CN")} {name}
          </Text>
          <TextInput
            keyboardType="number-pad"
            accessibilityLabel={"充值" + name + "数量"}
            editable={!busy}
            style={s.input}
            value={input}
            onChangeText={setInput}
            selectTextOnFocus
          />
          <WalletSlider
            min={min}
            max={max}
            value={Math.max(min, Math.min(max, amount || min))}
            disabled={busy}
            change={(n) => setInput(String(n))}
          />
          <View style={s.row}>
            <Text style={s.caption}>{min.toLocaleString("zh-CN")}</Text>
            <Text style={s.caption}>{max.toLocaleString("zh-CN")}</Text>
          </View>
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={s.caption}>
              {message}
            </Text>
          )}
          <Button
            primary
            title={`确认充值 ${valid ? amount.toLocaleString("zh-CN") : ""} ${name}`}
            disabled={!valid || busy || offline}
            press={() => void submit()}
          />
          <Button title="取消" disabled={busy} press={close} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(9, 21, 43, 0.44)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
    ...webGlass(true, 10),
  },
  panel: {
    backgroundColor: "rgba(255, 255, 255, 0.86)",
    width: "100%",
    maxWidth: 360,
    padding: 20,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    gap: 10,
    ...webGlass(false, 28),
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
    minHeight: 36,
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
  tabText: { fontSize: 13.5, fontWeight: "700", color: palette.inkMuted },
  caption: {
    color: palette.inkMuted,
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  input: {
    fontSize: 24,
    fontWeight: "700",
    padding: 10,
    borderWidth: 1,
    borderColor: palette.lineStrong,
    borderRadius: 10,
    color: palette.ink,
    backgroundColor: palette.canvas,
    fontVariant: ["tabular-nums"],
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
});
