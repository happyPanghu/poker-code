import { Circle, Defs, G, Line, Path, RadialGradient, Rect, Stop, Text } from "react-native-svg";

/** A bounded, decorative effect. It never delays the action controls. */
export default function AllInBurst({ id, t, x, y, w, h, amount }: {
  id: string; t: number; x: number; y: number; w: number; h: number; amount: number;
}) {
  const cx = w / 2, cy = h * .32;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const fade = clamp(t * 12) * clamp((1 - t) * 5);
  const hit = clamp((t - .18) / .65);
  const edgeId = "allin-edge-" + id;
  const fireId = "allin-fire-" + id;
  const scale = 1 + .45 * Math.exp(-t * 20);
  const shake = Math.sin(t * 85) * Math.max(0, 1 - t * 4) * 2;
  return <G opacity={fade}>
    <Defs>
      <RadialGradient id={edgeId} cx="50%" cy="45%" rx="65%" ry="65%">
        <Stop offset=".3" stopColor="#ff2200" stopOpacity="0" />
        <Stop offset="1" stopColor="#ff3300" stopOpacity=".28" />
      </RadialGradient>
      <RadialGradient id={fireId}>
        <Stop offset="0" stopColor="#ffcc00" stopOpacity=".35" />
        <Stop offset=".4" stopColor="#ff5500" stopOpacity=".18" />
        <Stop offset="1" stopColor="#ff2200" stopOpacity="0" />
      </RadialGradient>
    </Defs>
    <Rect width={w} height={h} fill="#050609" opacity={.2 * Math.sin(t * Math.PI)} />
    <Rect width={w} height={h} fill={`url(#${edgeId})`} />
    <G x={shake}>
      <Circle cx={cx} cy={cy} r={w * .4} fill={`url(#${fireId})`} />
      {[0, 1].map(i => {
        const p = clamp((t - .16 - i * .09) / .45);
        return <Circle key={i} cx={cx} cy={cy} r={10 + p * w * (.52 - i * .1)}
          fill="none" stroke={i ? "#ffcc00" : "#ff4400"} strokeWidth={2.5 - p}
          opacity={p > 0 ? (1 - p) * .8 : 0} />;
      })}
      {Array.from({length:24}, (_, i) => {
        const p = clamp((t - i * .009) / .36);
        const ease = 1 - (1 - p) ** 3;
        const dx = x + (cx + Math.sin(i * 2.4) * 26 - x) * ease;
        const dy = y + (cy + Math.cos(i * 2) * 10 - y) * ease - Math.sin(p * Math.PI) * 36;
        return <G key={i} opacity={p > 0 && p < 1 ? 1 : 0}>
          <Line x1={dx} y1={dy} x2={dx - (cx - x) * .07} y2={dy - (cy - y) * .07}
            stroke="#ff7700" strokeWidth={5} opacity={.3} />
          <Circle cx={dx} cy={dy} r={6} fill="#d93520" stroke="#ffe8d6" strokeWidth={1.5} strokeDasharray="3 2" />
          <Circle cx={dx} cy={dy} r={2.5} fill="#ffae00" />
        </G>;
      })}
      {Array.from({length:36}, (_, i) => {
        const angle = i * 2.399, distance = (25 + i % 7 * 14) * hit;
        return <Circle key={i} cx={cx + Math.cos(angle) * distance} cy={cy + Math.sin(angle) * distance - hit * hit * 20}
          r={1.5 + i % 3} fill={["#ff4400", "#ff9900", "#ffcc00", "#fff2d1"][i % 4]}
          opacity={hit > 0 ? (1 - hit) * .9 : 0} />;
      })}
      <Path d={`M${x} ${y} L${x + (cx-x)*.3 + 9} ${y+(cy-y)*.3} L${x+(cx-x)*.48-8} ${y+(cy-y)*.5} L${cx+9} ${cy+25} L${cx} ${cy}`}
        fill="none" stroke="#ff9b6b" strokeWidth={1.5} opacity={Math.max(0, 1 - t * 3) * .7} />
      <G transform={`translate(${cx} ${h * .51}) scale(${scale})`}>
        <Text textAnchor="middle" y={2} fill="#1b0b0b" stroke="#1b0b0b" strokeWidth={4}
          fontFamily="Arial" fontSize={Math.min(38, w * .095)} fontWeight="900" fontStyle="italic">ALL IN</Text>
        <Text textAnchor="middle" fill="#ff6548" fontFamily="Arial" fontSize={Math.min(38, w * .095)} fontWeight="900" fontStyle="italic">ALL IN</Text>
        <Text textAnchor="middle" y={25} fill="#ffe8d6" fontFamily="Arial" fontSize={15} fontWeight="700">全下 · {amount.toLocaleString("zh-CN")}</Text>
      </G>
    </G>
  </G>;
}
