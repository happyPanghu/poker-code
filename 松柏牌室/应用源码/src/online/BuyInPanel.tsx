import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import WalletSlider from "./WalletSlider";
import { Button, Copy } from "./ui";
import { palette } from "./TableTheme";

export default function BuyInPanel({
  seatNo,
  minimum,
  maximum = 10000,
  balance,
  heldStack = 0,
  refundedStack,
  inProgress = false,
  disabled,
  confirm,
  recharge,
}: {
  seatNo: number;
  minimum: number;
  maximum?: number;
  balance: number;
  heldStack?: number;
  refundedStack?: number;
  inProgress?: boolean;
  disabled: boolean;
  confirm: (amount: number) => void;
  recharge: (missing: number) => void;
}) {
  const minBuy = Math.max(400, minimum);
  const maxBuy = Math.max(minBuy, Math.min(maximum, balance));
  const [selected, setSelected] = useState(minBuy);

  if (heldStack > 0) {
    return (
      <View style={s.root}>
        <Copy>
          入座 {seatNo + 1} 号位，将沿用本桌保留的 {heldStack.toLocaleString("zh-CN")} 筹码。
          {inProgress ? "当前手牌进行中，下一手自动参加。" : ""}
        </Copy>
        <Button
          primary
          disabled={disabled}
          title={`确认入座 · ${heldStack.toLocaleString("zh-CN")}`}
          press={() => confirm(heldStack)}
        />
      </View>
    );
  }

  if (refundedStack && refundedStack > 0) {
    const missing = Math.max(0, refundedStack - balance);
    return (
      <View style={s.root}>
        <Copy>
          入座 {seatNo + 1} 号位，需带回上次退回钱包的 {refundedStack.toLocaleString("zh-CN")} 筹码。
          {inProgress ? "下一手自动参加。" : ""}
        </Copy>
        {missing > 0 && (
          <View style={s.shortage}>
            <Text style={s.shortageText}>
              钱包 {balance.toLocaleString("zh-CN")} 金币，还差 {missing.toLocaleString("zh-CN")} 金币。
            </Text>
          </View>
        )}
        <Button
          primary
          disabled={disabled}
          title={
            missing > 0
              ? `充值 ${Math.max(100, missing).toLocaleString("zh-CN")} 金币后入座`
              : `确认入座 · ${refundedStack.toLocaleString("zh-CN")}`
          }
          press={() => (missing > 0 ? recharge(Math.max(100, missing)) : confirm(refundedStack))}
        />
      </View>
    );
  }

  const insufficient = balance < minBuy;
  const amount = Math.min(maxBuy, Math.max(minBuy, selected));
  const stepValue = (n: number) => {
    const rounded = Math.round(n / 100) * 100;
    return Math.min(maxBuy, Math.max(minBuy, rounded));
  };
  const presets = [...new Set([minBuy, minBuy * 2, minBuy * 5, maxBuy])].filter(
    (n) => n >= minBuy && n <= maxBuy,
  );

  return (
    <View style={s.root}>
      <View style={s.topMeta}>
        <Text style={s.seatTag}>入座 {seatNo + 1} 号位</Text>
        <Text style={s.balanceText}>钱包 {balance.toLocaleString("zh-CN")} 金币</Text>
      </View>

      <View style={s.amountBox}>
        <Text style={s.amountLabel}>带入筹码（默认房间最低）</Text>
        <Text style={s.amountValue}>{amount.toLocaleString("zh-CN")}</Text>
        <Text style={s.rangeHint}>
          最低 {minBuy.toLocaleString("zh-CN")} · 上限 {maximum.toLocaleString("zh-CN")}
        </Text>
      </View>

      <WalletSlider
        label="入座带入筹码滑杆"
        min={minBuy}
        max={maxBuy}
        value={amount}
        disabled={disabled || insufficient || maxBuy === minBuy}
        change={(n) => setSelected(stepValue(n))}
      />

      {!insufficient && presets.length > 1 && (
        <View accessibilityRole="radiogroup" accessibilityLabel="带入快捷档位" style={s.presetRow}>
          {presets.map((n) => {
            const active = amount === n;
            const label =
              n === minBuy
                ? "最低带入"
                : n === maxBuy && maxBuy === maximum
                  ? "满额"
                  : n === maxBuy
                    ? "全部可用"
                    : `${Math.round((n / minBuy) * 10) / 10} 倍`;
            return (
              <Pressable
                key={n}
                accessibilityRole="radio"
                accessibilityState={{ checked: active, disabled }}
                disabled={disabled}
                onPress={() => setSelected(n)}
                style={[s.presetPill, active && s.presetActive]}
              >
                <Text style={[s.presetText, active && s.presetTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {insufficient && (
        <View style={s.shortage}>
          <Text style={s.shortageText}>
            本房最低带入 {minBuy.toLocaleString("zh-CN")} 筹码，还差 {(minBuy - balance).toLocaleString("zh-CN")} 金币。
          </Text>
        </View>
      )}

      {inProgress && <Copy>当前手牌进行中，入座后下一手自动参加。</Copy>}

      <Button
        primary
        disabled={disabled}
        title={
          insufficient
            ? `充值 ${Math.max(100, minBuy - balance).toLocaleString("zh-CN")} 金币后入座`
            : `确认入座 · ${amount.toLocaleString("zh-CN")}`
        }
        press={() =>
          insufficient
            ? recharge(Math.max(100, minBuy - balance))
            : confirm(amount)
        }
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 10 },
  topMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  seatTag: {
    fontSize: 13,
    fontWeight: "800",
    color: palette.brand,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  balanceText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: palette.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  amountBox: {
    alignItems: "center",
    paddingVertical: 10,
    gap: 4,
    backgroundColor: palette.canvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
  },
  amountLabel: { fontSize: 12.5, color: palette.inkMuted, fontWeight: "600" },
  amountValue: {
    fontSize: 32,
    fontWeight: "800",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
  rangeHint: {
    fontSize: 11.5,
    color: palette.inkDim,
    fontVariant: ["tabular-nums"],
  },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetPill: {
    minHeight: 36,
    paddingHorizontal: 11,
    justifyContent: "center",
    borderRadius: 9,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
  },
  presetActive: {
    borderColor: palette.brand,
    backgroundColor: palette.brandSoft,
  },
  presetText: { fontSize: 12.5, fontWeight: "600", color: palette.inkMuted },
  presetTextActive: { color: palette.brand, fontWeight: "800" },
  shortage: {
    backgroundColor: palette.dangerSoft,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  shortageText: { fontSize: 12, fontWeight: "600", color: palette.danger, lineHeight: 17 },
});
