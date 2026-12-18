import React from "react";
import Svg, { Ellipse, G } from "react-native-svg";

export type ChipPalette = {
  top: string;
  side: string;
  edge: string;
  core: string;
};

/** 赛事筹码面额色系（无黑/无赌场绿，与 WePoker 赛事蔚蓝协调） */
export function chipPaletteFor(amount: number): ChipPalette {
  if (amount >= 5000) {
    return {
      top: "#f59e0b",
      side: "#9a5404",
      edge: "#fff4cc",
      core: "#ffe082",
    };
  }
  if (amount >= 2000) {
    return {
      top: "#ea580c",
      side: "#8a2c05",
      edge: "#ffedd5",
      core: "#fdba74",
    };
  }
  if (amount >= 500) {
    return {
      top: "#7c3aed",
      side: "#451a8f",
      edge: "#ede9fe",
      core: "#c4b5fd",
    };
  }
  if (amount >= 100) {
    return {
      top: "#dc2626",
      side: "#7f1414",
      edge: "#fee2e2",
      core: "#fca5a5",
    };
  }
  return {
    top: "#2563eb",
    side: "#15368a",
    edge: "#dbeafe",
    core: "#93c5fd",
  };
}

/** 按下注金额返回 1~5 层的 3D 筹码堆叠层级（高额自动混色） */
export function chipStackLayers(amount: number): ChipPalette[] {
  if (amount >= 5000) {
    return [
      chipPaletteFor(500),
      chipPaletteFor(2000),
      chipPaletteFor(5000),
      chipPaletteFor(5000),
      chipPaletteFor(5000),
    ];
  }
  if (amount >= 2000) {
    return [
      chipPaletteFor(500),
      chipPaletteFor(2000),
      chipPaletteFor(2000),
      chipPaletteFor(2000),
    ];
  }
  if (amount >= 500) {
    return [
      chipPaletteFor(100),
      chipPaletteFor(500),
      chipPaletteFor(500),
      chipPaletteFor(500),
    ];
  }
  if (amount >= 100) {
    return [chipPaletteFor(20), chipPaletteFor(100), chipPaletteFor(100)];
  }
  if (amount >= 40) {
    return [chipPaletteFor(20), chipPaletteFor(20)];
  }
  return [chipPaletteFor(20)];
}

/** 单枚 3D SVG 筹码（供 ClubEffects 与 ChipStack 共用） */
export function ChipDiscSvg({
  x = 0,
  y = 0,
  rx = 8.5,
  ry = 4.6,
  palette,
  shadow = true,
}: {
  x?: number;
  y?: number;
  rx?: number;
  ry?: number;
  palette: ChipPalette;
  shadow?: boolean;
}) {
  const depth = Math.max(2, ry * 0.52);
  return (
    <G x={x} y={y}>
      {shadow && (
        <Ellipse
          cy={depth + 1.4}
          rx={rx + 0.6}
          ry={ry + 0.2}
          fill="#061024"
          fillOpacity={0.48}
        />
      )}
      {/* 筹码立体侧壁 */}
      <Ellipse cy={depth} rx={rx} ry={ry} fill={palette.side} />
      {/* 筹码顶面 + 赌场虚线边纹 */}
      <Ellipse
        rx={rx}
        ry={ry}
        fill={palette.top}
        stroke={palette.edge}
        strokeWidth={1.35}
        strokeDasharray="3.8 2.8"
      />
      {/* 内圈高光环 */}
      <Ellipse
        rx={rx * 0.56}
        ry={ry * 0.54}
        fill="none"
        stroke={palette.core}
        strokeWidth={0.85}
        strokeOpacity={0.9}
      />
    </G>
  );
}

/** 桌面/底池/加注预览用 3D 筹码堆 */
export function ChipStack({
  amount,
  size = 18,
}: {
  amount: number;
  size?: number;
}) {
  const layers = chipStackLayers(amount);
  const rx = size * 0.44;
  const ry = rx * 0.54;
  const step = Math.max(2.3, ry * 0.62);
  const h = Math.ceil(ry * 2 + step * (layers.length - 1) + 5);
  const w = Math.ceil(rx * 2 + 4);
  const baseY = h - ry - 3.5;

  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {layers.map((pal, i) => (
        <ChipDiscSvg
          key={i}
          x={w / 2}
          y={baseY - i * step}
          rx={rx}
          ry={ry}
          palette={pal}
          shadow={i === 0}
        />
      ))}
    </Svg>
  );
}
