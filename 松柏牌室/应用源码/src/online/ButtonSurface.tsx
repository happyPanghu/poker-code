import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

const colors = {
  slate: ["#4b5a73", "#374459", "rgba(255,255,255,0.22)"],
  blue: ["#2b74f7", "#1952c7", "rgba(147,197,253,0.55)"],
  gold: ["#f7b83c", "#de8c16", "#ffd67c"],
  red: ["#e03131", "#a81c1c", "#ff7a7a"],
} as const;
export type ButtonTone = keyof typeof colors;

/** Decorative only: the parent retains its touch target and accessibility. */
export default function ButtonSurface({
  tone = "slate",
  radius = 12,
}: {
  tone?: ButtonTone;
  radius?: number;
}) {
  const id = "button-" + useId().replace(/[^a-zA-Z0-9-]/g, "");
  const [top, bottom, edge] = colors[tone];
  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" aria-hidden>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
        </Defs>
        <Rect
          x="0.5"
          y="0.5"
          width="99%"
          height="98%"
          rx={radius}
          fill={`url(#${id})`}
          stroke={edge}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}
