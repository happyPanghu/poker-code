import AvatarPicker from "../../online/AvatarPicker";
import Inbox from "../../online/Inbox";
import FeedbackView from "../../online/FeedbackView";
import React, { useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { Text, View, Image } from "react-native";
import { Pressable } from "../../online/HapticPressable";
import { tapHaptic } from "../../online/haptics";
import { Page, mint, ink, k } from "../../online/Shell";
import { cardShadow, palette } from "../../online/TableTheme";
import { webGlass } from "../../online/GlassSurface";
import { useSession } from "../../online/Session";
import { Field, Button } from "../../online/ui";
import Lobby from "../../online/Lobby";
import Account from "../../online/Account";
import { officialServer } from "../../online/client";
import Connection from "../../online/Connection";
import BrandLoading from "../../online/BrandLoading";
import {
  ConsentPromptModal,
  LegalModal,
  type PolicyKey,
} from "../../online/LegalPolicies";
function Signin() {
  const { run, busy, restored, notice } = useSession();
  const [register, setRegister] = useState(false),
    [name, setName] = useState(""),
    [password, setPassword] = useState("");
  const [recover, setRecover] = useState(false);
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyKey | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  const submitAuth = () =>
    void run(recover ? "recover" : register ? "register" : "login", {
      code: code.trim(),
      name: name.trim(),
      password,
    });
  const handleSubmit = () => {
    if (!agreed) {
      setAskConsent(true);
      return;
    }
    submitAuth();
  };
  return (
    <>
      <View style={{ alignItems: "center", gap: 5, paddingVertical: 18 }}>
        <View
          style={{
            width: 64,
            height: 64,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 16,
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.line,
            overflow: "hidden",
          }}
        >
          <Image
            source={require("../../../assets/brand-mark.png")}
            style={{ width: "100%", height: "100%" }}
          />
        </View>
        <Text style={{ fontSize: 23, fontWeight: "800", color: ink }}>
          ai好友桌
        </Text>
      </View>
      <View
        style={[
          {
            backgroundColor: palette.surface,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: palette.glassBorder,
            padding: 18,
            gap: 14,
            ...cardShadow,
          },
          webGlass(false, 24),
        ]}
      >
        <View style={{ flexDirection: "row", gap: 22 }}>
          {[false, true].map((v) => (
            <Pressable
              key={String(v)}
              accessibilityRole="tab"
              accessibilityState={{ selected: register === v }}
              onPress={() => {
                setRegister(v);
                setRecover(false);
                setCode("");
              }}
              style={{
                borderBottomWidth: 2,
                borderColor: v === register ? mint : "transparent",
                minHeight: 38,
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "700",
                  color: v === register ? mint : palette.inkMuted,
                }}
              >
                {v ? "注册账号" : "账号登录"}
              </Text>
            </Pressable>
          ))}
        </View>
        <Field label="账号" value={name} change={setName} />
        <Field
          label={recover ? "新密码" : "密码"}
          value={password}
          change={setPassword}
          secret
        />
        {recover && (
          <Field label="一次性找回码" value={code} change={setCode} secret />
        )}
        {register && (
          <Text style={k.meta}>
            账号 2–20 字（仅用于登录），密码 8–80 位。登录后可设置牌桌昵称，注册赠送 10,000 虚拟金币。
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel="同意用户服务协议、隐私政策与反赌博声明"
            onPress={() => setAgreed((v) => !v)}
            hitSlop={8}
            style={{
              width: 20,
              height: 20,
              marginTop: 1,
              borderRadius: 6,
              borderWidth: 1.5,
              borderColor: agreed ? palette.brand : palette.inkDim,
              backgroundColor: agreed ? palette.brand : palette.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {agreed && (
              <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "800", lineHeight: 14 }}>
                ✓
              </Text>
            )}
          </Pressable>
          <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 19, color: palette.inkMuted }}>
            我已年满 18 周岁，已阅读并同意{" "}
            <Text
              accessibilityRole="link"
              onPress={() => {
                tapHaptic("light");
                setPolicyTab("terms");
              }}
              style={{ color: palette.brand, fontWeight: "700" }}
            >
              《用户协议》
            </Text>
            <Text
              accessibilityRole="link"
              onPress={() => {
                tapHaptic("light");
                setPolicyTab("privacy");
              }}
              style={{ color: palette.brand, fontWeight: "700" }}
            >
              《隐私政策》
            </Text>
            {" "}与{" "}
            <Text
              accessibilityRole="link"
              onPress={() => {
                tapHaptic("light");
                setPolicyTab("fairplay");
              }}
              style={{ color: palette.brand, fontWeight: "700" }}
            >
              《反赌博与虚拟道具声明》
            </Text>
          </Text>
        </View>
        <Button
          primary
          disabled={busy || !restored || !name.trim() || !password}
          title={recover ? "重设密码并登录" : register ? "确认注册" : "登录"}
          press={handleSubmit}
        />
        {!register && (
          <Button
            title={recover ? "返回密码登录" : "忘记密码"}
            press={() => {
              setRecover(!recover);
              setPassword("");
              setCode("");
            }}
          />
        )}
      </View>
      <View
        style={{
          marginTop: 12,
          padding: 12,
          borderRadius: 12,
          backgroundColor: palette.brandSoft,
          borderWidth: 1,
          borderColor: palette.brandBorder,
          gap: 5,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "800", color: palette.brand }}>
          绿色健康游戏提示 · 严禁赌博
        </Text>
        <Text style={{ fontSize: 12, lineHeight: 18, color: palette.inkMuted }}>
          本软件仅供 18+ 亲友娱乐与 AI 牌技练习。金币、金豆、筹码均为虚拟道具，不具有现金价值，不可提现、不可回购，严禁任何形式的线下结算与涉赌行为。
        </Text>
      </View>
      <Text
        style={{
          marginTop: 10,
          fontSize: 11,
          lineHeight: 17,
          color: palette.inkDim,
          textAlign: "center",
        }}
      >
        健康游戏忠告：抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。
      </Text>
      <LegalModal
        visible={policyTab !== null}
        initialTab={policyTab ?? "terms"}
        onClose={() => setPolicyTab(null)}
        onAgree={() => setAgreed(true)}
      />
      <ConsentPromptModal
        visible={askConsent}
        actionLabel={recover ? "重设密码" : register ? "注册" : "登录"}
        onOpenPolicy={(tab) => {
          setAskConsent(false);
          setPolicyTab(tab);
        }}
        onCancel={() => setAskConsent(false)}
        onAgreeAndContinue={() => {
          setAgreed(true);
          setAskConsent(false);
          submitAuth();
        }}
      />
      {!officialServer && <Connection notice={notice} />}
    </>
  );
}
export default function Flow() {
  const { view, code, invite, club, mode } = useLocalSearchParams<{
    view: string;
    code?: string;
    invite?: string;
    club?: string;
    mode?: string;
  }>();
  const { me, run, notice, restoringLabel, offline } = useSession();
  if (club || view === "practice" || view === "clubs")
    return <Redirect href="/play" />;
  if (me && view === "signin") return <Redirect href="/profile" />;
  const brawlMode = mode === "brawl" && me?.features?.brawl !== false;
  const title = (
    {
      inbox: "消息中心",
      feedback: "意见反馈",
      create: brawlMode ? "创建大乱斗房" : "创建经典房间",
      join: "找牌桌",
      wallet: "钱包",
      avatar: "更换头像",
      privacy: "隐私与账户",
      signin: "账号",
    } as Record<string, string>
  )[view];
  if (!title) return <Redirect href="/play" />;
  return (
    <Page detail title={title}>
      {restoringLabel ? (
        <><BrandLoading label={restoringLabel} sub="ai好友桌" />{offline && !officialServer && <Connection notice={notice} />}</>
      ) : !me ? (
        <Signin />
      ) : view === "avatar" ? (
        <AvatarPicker />
      ) : view === "inbox" ? (
        <Inbox />
      ) : view === "feedback" ? (
        <FeedbackView />
      ) : view === "join" || view === "create" ? (
        <Lobby
          key={view + (code || "") + (invite || "") + (mode || "")}
          mode={view}
          initialGameMode={brawlMode ? "brawl" : "classic"}
          initialCode={code || ""}
          invitedRoom={invite}
          me={me}
          run={run}
        />
      ) : (
        <Account
          section={view === "privacy" ? "privacy" : "wallet"}
          me={me}
          run={run}
          notice={notice}
        />
      )}
    </Page>
  );
}
