import { createContext, useContext } from "react";

export const TableTheme = createContext(false);
export const useTableTheme = () => useContext(TableTheme);

/** 全站统一设计系统（iOS Liquid Glass 毛玻璃 × 赛事蔚蓝精修版：无纯黑、无绿色结构块、红赢绿输） */
export const palette = {
  canvas: "#eef2f9",
  surface: "rgba(255, 255, 255, 0.74)",
  surfaceSolid: "#ffffff",
  subtle: "rgba(232, 239, 250, 0.78)",
  brand: "#1f56d0",
  brandDark: "#1641a3",
  brandSoft: "rgba(31, 86, 208, 0.11)",
  brandBorder: "rgba(31, 86, 208, 0.24)",
  gold: "#c58e24",
  goldBright: "#f5cf74",
  goldSoft: "rgba(253, 246, 228, 0.85)",
  ink: "#142033",
  inkMuted: "#54657d",
  inkDim: "#8191a8",
  line: "rgba(20, 32, 51, 0.085)",
  glassBorder: "rgba(255, 255, 255, 0.85)",
  lineStrong: "rgba(20, 32, 51, 0.16)",
  win: "#dc3545",
  loss: "#1e9b56",
  danger: "#dc2626",
  dangerSoft: "rgba(254, 236, 236, 0.88)",
  arenaBg: "#0f1d36",
  arenaSurface: "rgba(22, 42, 77, 0.72)",
  arenaBar: "rgba(18, 35, 66, 0.68)",
  arenaLine: "rgba(186, 214, 255, 0.24)",
  arenaText: "#f4f8ff",
  arenaMuted: "#a3b8dc",
} as const;

/** 柔和画布同色系玻璃浮层阴影 */
export const cardShadow = {
  shadowColor: "#162d59",
  shadowOpacity: 0.08,
  shadowRadius: 20,
  shadowOffset: { width: 0, height: 8 },
  elevation: 3,
} as const;

/** 等宽数字排版（筹码/底池/盈亏/倒计时防抖） */
export const tabularNum = {
  fontVariant: ["tabular-nums"] as ("tabular-nums")[],
};

/** 牌桌场馆深蓝系语义色（保留 club 导出名以兼容现有引用，彻底去纯黑与墨绿） */
export const club = {
  surface: "#15284c",
  inset: "#1c335e",
  raised: "#254175",
  line: "rgba(176, 206, 255, 0.2)",
  text: "#f4f8ff",
  dim: "#a3b8dc",
  gold: "#f5cf74",
  green: "#3fd97f",
  red: "#ff5c5c",
  blue: "#2b74f7",
} as const;
