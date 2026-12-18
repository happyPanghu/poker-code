import { Pressable } from "./HapticPressable";
import { useState } from "react";
import { Text, View } from "react-native";
import WalletSlider from "./WalletSlider";
import { Button, Copy } from "./ui";
import { palette } from "./TableTheme";

export default function TopUpPanel({ minimum, balance, stack, pending, deferred, disabled, confirm, recharge }: {
  minimum: number; balance: number; stack: number; pending: number; deferred: boolean; disabled: boolean;
  confirm: (amount: number) => void; recharge: (missing: number) => void;
}) {
  const [selected, select] = useState(minimum);
  const maximum = Math.max(minimum, balance);
  const amount = Math.min(maximum, Math.max(minimum, selected));
  const insufficient = balance < minimum;
  return <>
    <Copy>金币余额 {balance} · 桌上筹码 {stack}</Copy>
    <View style={{ alignItems: "center", gap: 6, paddingVertical: 12 }}>
      <Text style={{ color: palette.inkMuted, fontSize: 14 }}>补充筹码</Text>
      <Text style={{ color: palette.ink, fontSize: amount.toString().length > 9 ? 24 : 32, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{amount}</Text>
      <Copy>房间最低 {minimum}</Copy>
    </View>
    <WalletSlider label="补充筹码滑杆" min={minimum} max={maximum} value={amount} disabled={disabled || insufficient || maximum === minimum} change={n => select(Math.round(n))} />
    <View accessibilityRole="radiogroup" accessibilityLabel="补筹档位" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {[...new Set([minimum, minimum * 2, minimum * 5, balance])].filter(n => n >= minimum && (n <= balance || n === minimum)).map(n => <Pressable key={n} accessibilityRole="radio" accessibilityState={{checked: amount === n, disabled}} disabled={disabled} onPress={() => select(n)} style={{minHeight:44,paddingHorizontal:12,justifyContent:"center",borderRadius:10,borderWidth:1,borderColor:amount===n?palette.brand:palette.line,backgroundColor:amount===n?palette.brandSoft:palette.surface}}><Text style={{fontSize:14,color:amount===n?palette.brand:palette.ink}}>{n === minimum ? "最低带入" : n === balance ? "全部余额" : n / minimum + " 倍"}</Text></Pressable>)}
    </View>
    {pending > 0 && <Copy>已预留 {pending}，本手结束后补入。</Copy>}
    <Copy>{deferred ? "本手结束后补入，下一手可用。" : "确认后补入桌上筹码。"}</Copy>
    <Button primary disabled={disabled} title={insufficient ? "充值金币后补筹" : deferred ? "确认补筹 · 下一手生效" : "确认补筹"} press={() => insufficient ? recharge(minimum - balance) : confirm(amount)} />
  </>;
}
