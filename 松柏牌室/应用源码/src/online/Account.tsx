import React, { useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import * as Location from "expo-location";
import { requireOptionalNativeModule } from "expo";
import * as Clipboard from "expo-clipboard";
import { Button, Panel, Field, Row, Copy } from "./ui";
import { useSession } from "./Session";
import type { Run } from "./ui";
import type { Profile, Ticket } from "./types";
import { palette } from "./TableTheme";
import { LegalModal, type PolicyKey } from "./LegalPolicies";
const kinds: Record<string, string> = {
  welcome: "注册赠送",
  buyin: "入桌",
  leave: "退桌",
  "ops-credit": "后台充值",
  "ops-debit": "后台扣减",
  "ops-set": "后台设置余额",
  "practice-credit": "模拟补币",
  "gift-held": "赠送待领",
  "gift-in": "收到赠送",
  "gift-return": "退回赠送",
  "review-cards": "局后看牌",
  "extra-time": "加时",
};
export default function Account({
  section,
  me,
  run,
  notice,
}: {
  section: "wallet" | "privacy";
  me: Profile;
  run: Run;
  notice: (x: string) => void;
}) {
  const [to, setTo] = useState(""),
    [amount, setAmount] = useState("100"),
    [reason, setReason] = useState(""),
    [confirmed, setConfirmed] = useState(""),
    [location, setLocation] = useState(""),
    [policyTab, setPolicyTab] = useState<PolicyKey | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticket, selectTicket] = useState("");
  const [reply, setReply] = useState("");
  const { busy,recharge } = useSession();
  async function loadReports() {
    const v = await run("reportQueue");
    if (v?.tickets) {
      setTickets(v.tickets);
      if (!v.tickets.length) notice("没有待处理举报");
    }
  }
  async function locate() {
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) {
        setLocation("未授权定位，可继续游戏");
        return;
      }
      setLocation("正在获取位置…");
      const device = requireOptionalNativeModule<{
        coordinate: () => Promise<{ latitude: number; longitude: number }>;
      }>("PineDeviceLocation");
      const coords = device
        ? await device.coordinate()
        : (
            await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Lowest,
            })
          ).coords;
      setLocation(
        "本机粗略位置 " +
          coords.latitude.toFixed(1) +
          ", " +
          coords.longitude.toFixed(1),
      );
    } catch {
      setLocation("定位暂不可用");
    }
  }
  return (
    <>
      {section === "wallet" && (
        <>
          <Panel title="钱包">
            <Copy>
              {"玩家编号 "}
              {me.id}
            </Copy>
            <Button
              title="复制我的编号"
              press={() =>
                void Clipboard.setStringAsync(me.id)
                  .then(() => notice("已复制"))
                  .catch(() => notice(me.id))
              }
            />
            <Copy>金币余额 {me.balance}</Copy>
            <Button primary disabled={busy} title="充值金币" press={()=>recharge("coins")}/>
            <Copy>金豆余额 {me.beans ?? 0}</Copy>
            <Button disabled={busy} title="充值金豆" press={()=>recharge("beans")}/>
            <Copy>仅用于测试，无真实付款、提现或兑换。</Copy>
          </Panel>
          <Panel title="赠送金币">
            <Field
              label="收款玩家编号"
              value={to}
              change={(v) => {
                setTo(v);
                setConfirmed("");
              }}
            />
            <Field
              number
              label="数量"
              value={amount}
              change={(v) => {
                setAmount(v);
                setConfirmed("");
              }}
            />
            <Button
              disabled={
                !to ||
                !/^\d+$/.test(amount) ||
                Number(amount) < 1 ||
                Number(amount) > 10000
              }
              title={confirmed === "gift" ? "确认赠送 " + amount : "赠送"}
              press={() => {
                if (confirmed !== "gift") {
                  setConfirmed("gift");
                  return;
                }
                setConfirmed("");
                void run("gift", {
                  to: to.trim(),
                  amount: Number(amount),
                }).then((v) => v && notice("已保留，等待对方领取"));
              }}
            />
            {me.gifts?.map((g) => (
              <View key={g.id}>
                <Copy>
                  {g.from} → {g.amount}
                </Copy>
                <Row>
                  <Button
                    title="领取"
                    press={() => void run("acceptGift", { gift: g.id })}
                  />
                  <Button
                    title="退回"
                    press={() => void run("declineGift", { gift: g.id })}
                  />
                </Row>
              </View>
            ))}
          </Panel>
          <Panel title="金币流水">
            {me.ledger.map((x, i) => (
              <Copy key={i}>
                {new Date(x.at).toLocaleDateString("zh-CN")}　
                {kinds[x.kind] || "其他流水"}　{x.amount > 0 ? "+" : ""}
                {x.amount}　→ {x.balance}
              </Copy>
            ))}
          </Panel>
        </>
      )}
      {section === "privacy" && (
        <Panel title="隐私与反馈">
          <Copy>
            本平台仅供 18+ 休闲娱乐与牌技练习，所有金币、金豆、筹码均为虚拟道具，不可提现，严禁任何形式的赌博行为。
          </Copy>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(
              [
                ["terms", "《用户协议》"],
                ["privacy", "《隐私政策》"],
                ["fairplay", "《反赌博声明》"],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                onPress={() => setPolicyTab(key)}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 9,
                  backgroundColor: palette.brandSoft,
                  borderWidth: 1,
                  borderColor: palette.brandBorder,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: palette.brand }}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <LegalModal
            visible={policyTab !== null}
            initialTab={policyTab ?? "terms"}
            onClose={() => setPolicyTab(null)}
          />
          <Copy>
            打开应用或返回前台时，会在本机识别剪贴板中的好友桌邀请，由你确认是否加入。可选定位仅在此屏显示近似坐标。账号、筹码及牌谱保存在房间服务器。
          </Copy>
          <Button title="查看本机粗略位置" press={() => void locate()} />
          {!!location && <Copy>{location}</Copy>}
          <Field
            label="举报原因（2–200 字）"
            value={reason}
            change={setReason}
          />
          <Button
            title="提交举报"
            press={() =>
              void run("report", { reason }).then((v) => {
                if (v) {
                  setReason("");
                  notice("举报已记录");
                }
              })
            }
          />
          {me.myReports?.map((t) => (
            <Copy key={t.id}>
              {t.reason} · {t.reply || "待处理"}
            </Copy>
          ))}
          {me.support && (
            <Panel title="举报处理">
              <Button title="查看待处理举报" press={() => void loadReports()} />
              {tickets.map((t) => (
                <Button
                  key={t.id}
                  title={t.reason}
                  press={() => {
                    selectTicket(t.id);
                    setReply("");
                  }}
                />
              ))}
              {!!ticket && (
                <>
                  <Field label="处理回复" value={reply} change={setReply} />
                  <Button
                    title="提交处理结果"
                    press={() =>
                      void run("resolveReport", { ticket, reply }).then((v) => {
                        if (v) {
                          setTickets(tickets.filter((t) => t.id !== ticket));
                          selectTicket("");
                          setReply("");
                        }
                      })
                    }
                  />
                </>
              )}
            </Panel>
          )}
          <Panel title="密码找回">
            <Copy>在安全的地方保存找回码。生成新码后，旧码即失效。</Copy>
            <Field
              label="当前密码"
              value={password}
              change={setPassword}
              secret
            />
            <Button
              title="生成一次性找回码"
              disabled={!password}
              press={() =>
                void run("recoveryCode", { password }).then((v) => {
                  if (v?.recoveryCode) {
                    setPassword("");
                    setCode(v.recoveryCode);
                  }
                })
              }
            />
            {!!code && (
              <>
                <Copy>{code}</Copy>
                <Button title="已保存，隐藏找回码" press={() => setCode("")} />
              </>
            )}
          </Panel>
          <Button title="退出登录" press={() => void run("logout")} />
          <Button
            disabled={!!me.room}
            title={confirmed === "delete" ? "确认永久注销" : "注销账号"}
            press={() =>
              confirmed === "delete"
                ? void run("delete")
                : setConfirmed("delete")
            }
          />
        </Panel>
      )}
    </>
  );
}
