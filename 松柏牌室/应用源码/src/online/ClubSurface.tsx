import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

/** WePoker / WPT 赛事蔚蓝牌桌表面：通透海洋蓝景深 + 金属银蓝立体框 + 经典蓝布 + 桌心淡水印 */
export default memo(function ClubSurface({
  w,
  h,
  cardsTop,
}: {
  w: number;
  h: number;
  cardsTop?: number;
}) {
  const top = h * 0.105;
  const bottom = Math.min(h * 0.87, cardsTop === undefined ? h * 0.88 : cardsTop - 16);
  const cx = w / 2;
  const cy = (top + bottom) / 2;
  const rx = Math.min(w * 0.445, 220);
  const ry = Math.max(1, (bottom - top) / 2);
  const rail = Math.min(14, w * 0.024, h * 0.028);

  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Svg width={w} height={h} aria-hidden>
        <Defs>
          <RadialGradient id="arenaBg" cx="50%" cy="36%" rx="72%" ry="72%">
            <Stop offset="0" stopColor="#234273" />
            <Stop offset=".62" stopColor="#172c52" />
            <Stop offset="1" stopColor="#11213f" />
          </RadialGradient>
          <RadialGradient id="cloth" cx="50%" cy="38%" rx="64%" ry="72%">
            <Stop offset="0" stopColor="#2e72c4" />
            <Stop offset=".58" stopColor="#1d5196" />
            <Stop offset="1" stopColor="#153c73" />
          </RadialGradient>
          <LinearGradient id="rail" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor="#d7e1ef" />
            <Stop offset=".45" stopColor="#8fa2be" />
            <Stop offset="1" stopColor="#586c8a" />
          </LinearGradient>
          <Pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse">
            <Path
              d="M0 1 L2 0 M3 5 L6 4"
              stroke="#dbeafe"
              strokeOpacity=".045"
              strokeWidth=".7"
            />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#arenaBg)" />
        <Ellipse cx={cx} cy={cy + 8} rx={rx + 4} ry={ry + 4} fill="#09152b" fillOpacity=".46" />
        <Ellipse
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill="url(#rail)"
          stroke="#e8f0fc"
          strokeOpacity=".55"
          strokeWidth="1.2"
        />
        <Ellipse cx={cx} cy={cy} rx={rx - rail} ry={ry - rail} fill="url(#cloth)" />
        <Ellipse cx={cx} cy={cy} rx={rx - rail} ry={ry - rail} fill="url(#weave)" />
        <Ellipse
          cx={cx}
          cy={cy}
          rx={Math.max(1, rx - rail * 1.9)}
          ry={Math.max(1, ry - rail * 1.75)}
          fill="none"
          stroke="#ffffff"
          strokeOpacity=".22"
          strokeWidth="1.2"
        />
        <SvgText
          x={cx}
          y={cy - ry * 0.34}
          fill="#ffffff"
          fillOpacity=".11"
          fontSize={Math.max(10, Math.min(12, rx * 0.075))}
          fontWeight="800"
          letterSpacing="3"
          textAnchor="middle"
        >
          AI FRIENDS TABLE
        </SvgText>
      </Svg>
    </View>
  );
});
