import React, { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { palette } from "./TableTheme";
import { webGlass } from "./GlassSurface";

export type PolicyKey = "terms" | "privacy" | "fairplay";

type PolicySection = {
  heading: string;
  body: string;
};

type PolicyDoc = {
  key: PolicyKey;
  shortTitle: string;
  title: string;
  updated: string;
  summary: string;
  sections: PolicySection[];
};

export const POLICY_DOCS: Record<PolicyKey, PolicyDoc> = {
  terms: {
    key: "terms",
    shortTitle: "用户协议",
    title: "ai好友桌用户服务协议",
    updated: "更新日期：2026 年 12 月 11 日",
    summary:
      "本软件仅供年满 18 周岁的用户用于休闲娱乐与德州扑克策略练习。软件内所有金币、金豆、筹码均为虚拟道具，严禁任何形式的赌博及线下资金结算。",
    sections: [
      {
        heading: "一、总则与适用范围",
        body: "欢迎使用「ai好友桌」（以下简称“本平台”）。在注册、登录或使用本平台任何服务前，请您务必审慎阅读并充分理解本协议全部内容。您勾选同意并完成注册或登录，即视为您已年满 18 周岁、具备完全民事行为能力，并同意受本协议约束。",
      },
      {
        heading: "二、严禁赌博与行为红线（核心条款）",
        body: "1. 本平台为纯娱乐与牌技练习工具，坚决抵制并严厉禁止任何形式的赌博及变相赌博行为。\n2. 严禁用户利用本平台房间、战绩排行或牌谱功能，在线下或通过微信、支付宝、银行转账等任何第三方渠道进行现金输赢结算、代打抽水、组织赌局、代理返佣或筹码借贷。\n3. 严禁使用外挂、自动化脚本、多账号伙牌串通、恶意刷分、辱骂骚扰、传播违法违规信息或诱导他人前往站外涉赌平台。\n4. 一经核实存在涉赌、作弊或违规行为，本平台有权不经事先通知直接采取警告、禁言、移出房间、清空异常虚拟道具、永久封禁账号等处罚，并依法配合公安及监管机关调查取证。",
      },
      {
        heading: "三、虚拟道具规则（金币、金豆与筹码）",
        body: "1. 本平台内的金币、金豆、桌上筹码、互动道具等均属于虚拟娱乐道具（练习积分），仅限在本平台指定功能场景下消耗与展示，不具备任何法定货币价值或财产属性。\n2. 本平台绝不提供任何形式的现金提现、官方回购、实物兑换或虚拟道具交易撮合服务；严禁用户之间私下有偿买卖、倒卖账号或虚拟道具，因私下交易引发的一切纠纷与损失由用户自行承担。\n3. 新用户注册赠送或活动发放的虚拟道具仅作体验练习使用；消耗类虚拟服务（如 AI 打法建议、AI 陪练、发牌偏好解锁、牌谱查看等）一经使用原则上不支持退还。",
      },
      {
        heading: "四、AI 功能与服务说明",
        body: "本平台提供的 AI 陪练与 AI 打法建议均基于公开牌面与概率算法生成，仅供休闲体验与策略学习参考，不构成任何胜率保证或决策承诺。因网络波动、设备故障或系统维护导致的服务中断，我们将尽力保障已提交的牌局状态可恢复。",
      },
      {
        heading: "五、账号安全与注销",
        body: "您应妥善保管账号密码及一次性找回码，不得将账号出租、出借或转让他人使用。如不再使用本服务，您可在离开所有房间后，通过「我的 → 隐私与账户 → 注销账号」随时申请永久注销。",
      },
      {
        heading: "六、健康游戏忠告",
        body: "抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。",
      },
    ],
  },
  privacy: {
    key: "privacy",
    shortTitle: "隐私政策",
    title: "ai好友桌隐私保护政策",
    updated: "更新日期：2026 年 12 月 11 日",
    summary:
      "我们坚持最小必要原则收集信息，所有账号与牌局通信均经过端到端加密传输，不向无关第三方出售您的个人数据。",
    sections: [
      {
        heading: "一、我们收集的信息范围",
        body: "1. 账号注册与登录信息：您主动填写的昵称、密码（服务端采用 scrypt 加盐单向散列存储，不留存明文密码）及自选头像编号。\n2. 对局与虚拟资产记录：房间成员状态、对局手牌历史、虚拟金币/金豆变动流水及您主动提交的举报反馈，用于多端同步牌桌、展示生涯战绩与维护对局公平。\n3. 本地缓存数据：为优化加载体验，我们会在您设备本地缓存登录会话令牌及基础资料（昵称、头像、虚拟余额与战绩摘要），退出登录或注销时立即清除。",
      },
      {
        heading: "二、设备权限调用说明（均非强制）",
        body: "1. 剪贴板权限：仅在您打开应用或从后台切回时，于本机检测剪贴板是否包含好友桌邀请码，便于弹窗提示一键入房；不会采集、上传与邀请码无关的剪贴板内容。\n2. 粗略位置权限：默认不开启；仅在您进入「我的 → 隐私与账户」并主动点击「查看本机粗略位置」时调用，不会在后台持续追踪您的位置。",
      },
      {
        heading: "三、数据加密与安全保护",
        body: "1. 传输安全：客户端与服务端之间采用 HTTPS/WSS 及 NaCl 认证加密通道，账号凭据、私牌与操作指令均加密传输。\n2. 存储安全：服务端数据库敏感状态与密钥隔离保护，仅授权运维通道可访问。",
      },
      {
        heading: "四、信息共享与第三方服务",
        body: "我们不会向任何第三方出售或出租您的个人信息。当您主动使用 AI 建议或 AI 陪练功能时，系统仅向推理服务发送脱敏后的公开牌面、位置与风格参数，不会传输您的账号密码、联系方式或真实身份信息。",
      },
      {
        heading: "五、您的隐私权利与注销",
        body: "您有权随时查询与更正个人资料（更换头像、修改密码）、管理举报记录，或在离开房间后通过「我的 → 隐私与账户 → 注销账号」永久清除您的账号资料与活跃会话。历史已结算牌谱中可能保留当时的匿名对局记录以保证其他参与者战绩完整。",
      },
      {
        heading: "六、未成年人保护",
        body: "本平台仅面向年满 18 周岁的成年人提供服务。如您为未成年人，请勿注册或使用本软件；如监护人发现未成年人误用，请通过举报入口或联系管理员及时注销清理。",
      },
    ],
  },
  fairplay: {
    key: "fairplay",
    shortTitle: "反赌博声明",
    title: "反赌博与虚拟道具合规声明",
    updated: "更新日期：2026 年 12 月 11 日",
    summary:
      "零容忍赌博红线：金币、金豆、筹码纯属虚拟练习道具，严禁提现、严禁私下资金结算、严禁伙牌作弊。",
    sections: [
      {
        heading: "一、纯虚拟道具声明",
        body: "「ai好友桌」内的全部金币、金豆、桌上筹码及互动礼物均仅为平台内虚拟娱乐道具，仅用于记录对局练习成绩与体验 AI 功能。\n• 无任何法定货币价值；\n• 不支持提现、不提供回购、不兑换任何实物或有价权益；\n• 官方未授权任何“银商”“币商”“代理”进行虚拟道具收售。",
      },
      {
        heading: "二、严禁赌博与局外结算",
        body: "任何用户均不得利用本软件建房、战绩截图或盈亏榜单组织或参与以下行为：\n• 以任何比例在站外（如微信群、支付宝、银行卡、红包等）折算现金结账；\n• 收取房费抽水、组织盈利性牌局或拉人返利；\n• 在房间名称、简介或举报栏发布涉赌群号、联系方式及导流广告。",
      },
      {
        heading: "三、公平竞技与反作弊",
        body: "本平台采用服务端加密洗牌与私牌隔离机制。严禁多人串通伙牌、同桌共享底牌信息、使用外挂脚本或恶意拖延卡顿破坏他人体验。",
      },
      {
        heading: "四、违规举报与处置",
        body: "如您在对局中发现疑似赌博组织、线下结算诱导、伙牌作弊或恶意骚扰行为，请立即通过「我的 → 隐私与账户 → 提交举报」反馈。核实后我们将从严封禁涉事账号，情节严重者依法移交有关部门处理。",
      },
    ],
  },
};

const POLICY_TABS: PolicyKey[] = ["terms", "privacy", "fairplay"];

export function LegalModal({
  visible,
  initialTab = "terms",
  onClose,
  onAgree,
}: {
  visible: boolean;
  initialTab?: PolicyKey;
  onClose: () => void;
  onAgree?: () => void;
}) {
  const [picked, setPicked] = useState<{ base: PolicyKey; tab: PolicyKey }>({
    base: initialTab,
    tab: initialTab,
  });
  const tab = picked.base === initialTab ? picked.tab : initialTab;
  const setTab = (next: PolicyKey) => setPicked({ base: initialTab, tab: next });

  const doc = POLICY_DOCS[tab];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.sheet}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{doc.title}</Text>
              <Text style={s.updated}>{doc.updated}</Text>
            </View>

          </View>

          <View style={s.tabRow} accessibilityRole="tablist">
            {POLICY_TABS.map((k) => {
              const active = k === tab;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(k)}
                  style={[s.tabBtn, active && s.tabBtnActive]}
                >
                  <Text style={[s.tabText, active && s.tabTextActive]}>
                    {POLICY_DOCS[k].shortTitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            style={s.body}
            contentContainerStyle={s.bodyContent}
            showsVerticalScrollIndicator
          >
            <View style={s.summaryBox}>
              <Text style={s.summaryLabel}>核心提示</Text>
              <Text style={s.summaryText}>{doc.summary}</Text>
            </View>
            {doc.sections.map((sec) => (
              <View key={sec.heading} style={s.secBlock}>
                <Text style={s.secHeading}>{sec.heading}</Text>
                <Text style={s.secBody}>{sec.body}</Text>
              </View>
            ))}
          </ScrollView>

          <View style={s.footer}>
            {onAgree ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={onClose}
                  style={s.secondaryBtn}
                >
                  <Text style={s.secondaryText}>暂不同意</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onAgree();
                    onClose();
                  }}
                  style={s.primaryBtn}
                >
                  <Text style={s.primaryText}>已阅读并同意</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={[s.primaryBtn, { flex: 1 }]}
              >
                <Text style={s.primaryText}>我知道了</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** 未勾选协议时点击登录/注册弹出的二次确认弹层（符合主流 App 规范） */
export function ConsentPromptModal({
  visible,
  actionLabel,
  onOpenPolicy,
  onCancel,
  onAgreeAndContinue,
}: {
  visible: boolean;
  actionLabel: string;
  onOpenPolicy: (tab: PolicyKey) => void;
  onCancel: () => void;
  onAgreeAndContinue: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={s.promptCard}>
          <Text style={s.promptTitle}>用户协议与合规提示</Text>
          <Text style={s.promptDesc}>
            为了保障您的合法权益并维护绿色健康的游戏环境，请您先阅读并同意以下协议：
          </Text>
          <View style={s.promptHighlights}>
            <Text style={s.highlightItem}>• 仅限年满 18 周岁成年用户用于休闲娱乐与牌技练习</Text>
            <Text style={s.highlightItem}>• 金币、金豆、筹码均为虚拟道具，不可提现、不可回购</Text>
            <Text style={s.highlightItem}>• 严禁任何形式的赌博、局外资金结算及伙牌作弊行为</Text>
          </View>
          <View style={s.linkWrap}>
            {POLICY_TABS.map((k) => (
              <Pressable
                key={k}
                accessibilityRole="link"
                onPress={() => onOpenPolicy(k)}
                style={s.linkPill}
              >
                <Text style={s.linkPillText}>《{POLICY_DOCS[k].shortTitle}》</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.promptFooter}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={s.secondaryBtn}
            >
              <Text style={s.secondaryText}>不同意</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onAgreeAndContinue}
              style={s.primaryBtn}
            >
              <Text style={s.primaryText}>同意并{actionLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(12, 24, 48, 0.44)",
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    ...webGlass(true, 10),
  },
  sheet: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "86%",
    backgroundColor: "rgba(255, 255, 255, 0.86)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    overflow: "hidden",
    ...webGlass(false, 28),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: palette.line,
    gap: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    color: palette.ink,
  },
  updated: {
    fontSize: 12,
    color: palette.inkDim,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: palette.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    fontSize: 15,
    fontWeight: "700",
    color: palette.inkMuted,
  },
  tabRow: {
    flexDirection: "row",
    padding: 8,
    gap: 6,
    backgroundColor: palette.canvas,
    borderBottomWidth: 1,
    borderColor: palette.line,
  },
  tabBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  tabBtnActive: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.brandBorder,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  tabTextActive: {
    color: palette.brand,
    fontWeight: "700",
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  summaryBox: {
    backgroundColor: palette.brandSoft,
    borderWidth: 1,
    borderColor: palette.brandBorder,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: palette.brand,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 20,
    color: palette.ink,
  },
  secBlock: {
    gap: 5,
  },
  secHeading: {
    fontSize: 14.5,
    fontWeight: "800",
    color: palette.ink,
  },
  secBody: {
    fontSize: 13.5,
    lineHeight: 21,
    color: palette.inkMuted,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.canvas,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "600",
    color: palette.inkMuted,
  },
  primaryBtn: {
    flex: 1.4,
    minHeight: 44,
    borderRadius: 11,
    backgroundColor: palette.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primaryText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#ffffff",
  },
  promptCard: {
    width: "100%",
    maxWidth: 370,
    backgroundColor: "rgba(255, 255, 255, 0.88)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.glassBorder,
    padding: 20,
    gap: 12,
    ...webGlass(false, 28),
  },
  promptTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: palette.ink,
    textAlign: "center",
  },
  promptDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    color: palette.inkMuted,
  },
  promptHighlights: {
    backgroundColor: "#f4f7fc",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.brandBorder,
    padding: 11,
    gap: 6,
  },
  highlightItem: {
    fontSize: 12.5,
    lineHeight: 18,
    color: palette.ink,
    fontWeight: "600",
  },
  linkWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  linkPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: palette.brandSoft,
  },
  linkPillText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: palette.brand,
  },
  promptFooter: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
});
