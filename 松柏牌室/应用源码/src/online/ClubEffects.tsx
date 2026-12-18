import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Rect,
  Text as Label,
} from "react-native-svg";
import AllInBurst from "./AllInBurst";
import { ChipDiscSvg, chipPaletteFor, chipStackLayers } from "./ChipVisual";
import type { Room } from "./types";

type Point = [number, number];
type Kind =
  | "check"
  | "fold"
  | "call"
  | "raise"
  | "allIn";
type Effect = {
  kind: Kind;
  seat: Point;
  amount: number;
  start: number;
  duration: number;
  key: string;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (t: number) => 1 - (1 - t) ** 3;
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const duration: Record<Kind, number> = {
  check: 950,
  fold: 840,
  call: 450,
  raise: 760,
  allIn: 1800,
};

function springPop(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 + Math.sin(t * Math.PI * 1.4) * 0.14 * (1 - t);
}

function Sparks({
  x,
  y,
  t,
  color,
  count,
}: {
  x: number;
  y: number;
  t: number;
  color: string;
  count: number;
}) {
  if (t <= 0 || t >= 1) return null;
  return (
    <G opacity={1 - t}>
      {Array.from({ length: count }, (_, i) => {
        const angle = i * 2.4,
          radius = (12 + (i % 5) * 6) * ease(t);
        return (
          <Circle
            key={i}
            cx={x + Math.cos(angle) * radius}
            cy={y + Math.sin(angle) * radius + t * t * 7}
            r={1 + (i % 3) * 0.45}
            fill={i % 4 ? color : "#fff5dc"}
          />
        );
      })}
    </G>
  );
}

function Frame({
  fx,
  t,
  w,
  h,
}: {
  fx: Effect;
  t: number;
  w: number;
  h: number;
}) {
  const { kind, amount } = fx;
  const x = fx.seat[0] * w,
    y = fx.seat[1] * h;
  const cx = w * 0.5,
    pot = h * 0.32,
    deck = h * 0.24;
  const alpha = clamp(t * 10) * clamp((1 - t) * 6);
  if (kind === "fold") {
    return (
      <G opacity={alpha}>
        {[0, 1].map((i) => {
          const p = ease(clamp((t - i * 0.12) / 0.84));
          const seatX = blend(x, cx, 0.12) + (i ? 6 : -6),
            seatY = blend(y, h * 0.46, 0.15);
          const tx = blend(seatX, cx, p),
            ty = blend(seatY, deck, p);
          return (
            <G
              key={i}
              x={tx}
              y={ty - Math.sin(p * Math.PI) * 12}
              rotation={(i ? 10 : -10) * p}
              opacity={1 - p * 0.75}
            >
              <Rect
                x={-8}
                y={-12}
                width={16}
                height={24}
                rx={2}
                fill="#666866"
                stroke="#acb1ab"
              />
              <Rect
                x={-5.5}
                y={-9}
                width={11}
                height={18}
                rx={1.4}
                fill="none"
                stroke="#959996"
              />
            </G>
          );
        })}
        <Sparks x={x} y={y} t={t} color="#a6a9aa" count={16} />
      </G>
    );
  }
  if (kind === "check") {
    return (
      <G opacity={alpha}>
        {[0, 1, 2].map((i) => {
          const p = clamp((t - i * 0.13) / 0.7);
          return (
            <Ellipse
              key={i}
              cx={x}
              cy={y}
              rx={9 + p * 47}
              ry={5 + p * 26}
              opacity={p > 0 ? 1 - p : 0}
              fill="none"
              stroke="#a8d4ff"
              strokeWidth={1.6}
            />
          );
        })}
        <Label
          x={x}
          y={y - 31 - t * 8}
          textAnchor="middle"
          fill="#cfe6ff"
          fontSize={13}
          fontWeight="bold"
        >
          过牌
        </Label>
      </G>
    );
  }
  if (kind === "allIn") return <AllInBurst id={fx.key} t={t} x={x} y={y} w={w} h={h} amount={amount} />;
  const raise = kind === "raise";
  const layers = chipStackLayers(Math.max(20, amount));
  const count = raise ? Math.min(14, Math.max(7, layers.length * 3)) : Math.min(6, Math.max(3, layers.length + 1));
  const primaryPal = chipPaletteFor(amount);
  const trailColor = raise ? "#ffb84d" : primaryPal.core;
  const landingT = clamp((t - 0.5) / 0.5);
  const bannerIn = clamp(t / 0.18);
  const bannerOut = clamp((1 - t) / 0.22);
  const bannerScale = springPop(bannerIn);
  const bannerText = "加注至 " + amount.toLocaleString("zh-CN");
  const bannerW = Math.min(w * 0.72, Math.max(128, bannerText.length * 14 + 34));
  return (
    <G opacity={alpha}>
      {/* 发起座位的双层蓄力波纹 */}
      {raise && (
        <>
          <Ellipse
            cx={x}
            cy={y}
            rx={14 + ease(t) * 62}
            ry={10 + ease(t) * 38}
            fill="none"
            stroke="#ffd66b"
            strokeWidth={2.2 * (1 - t)}
            opacity={(1 - t) * 0.85}
          />
          <Ellipse
            cx={x}
            cy={y}
            rx={10 + ease(clamp((t - 0.1) / 0.9)) * 44}
            ry={7 + ease(clamp((t - 0.1) / 0.9)) * 26}
            fill="none"
            stroke="#ff9f2e"
            strokeWidth={1.6 * (1 - t)}
            opacity={(1 - t) * 0.6}
          />
        </>
      )}
      {/* 3D 多面额筹码依次弧线飞入 */}
      {Array.from({ length: count }, (_, i) => {
        const delayFrac = (i / count) * (raise ? 0.28 : 0.24);
        const p = ease(clamp((t - delayFrac) / (1 - delayFrac - 0.06)));
        const arcPeak = (raise ? 26 : 16) + (i % 3) * 6;
        const spreadX = Math.sin(i * 2.7) * (raise ? 14 : 9);
        const spreadY = Math.cos(i * 2.1) * 5 - (i % 4) * 1.6;
        const dx = blend(x, cx + spreadX, p);
        const dy = blend(y, pot + spreadY, p) - Math.sin(Math.PI * p) * arcPeak;
        const chipPal = i % 3 === 0 ? primaryPal : layers[i % layers.length];
        return (
          <G key={i} opacity={clamp(p * 8)}>
            {raise && p > 0.04 && p < 0.96 && (
              <Line
                x1={dx}
                y1={dy}
                x2={dx - (cx - x) * 0.065 * Math.sin(p * Math.PI)}
                y2={dy - (pot - y) * 0.065 * Math.sin(p * Math.PI) + 3}
                stroke={trailColor}
                strokeWidth={3.5}
                strokeLinecap="round"
                opacity={0.38 * Math.sin(p * Math.PI)}
              />
            )}
            <ChipDiscSvg x={dx} y={dy} rx={raise ? 8.8 : 7.8} ry={raise ? 4.8 : 4.2} palette={chipPal} />
          </G>
        );
      })}
      {/* 落点底池光圈 + 金色星芒 */}
      {landingT > 0 && (
        <>
          <Ellipse
            cx={cx}
            cy={pot}
            rx={10 + ease(landingT) * (raise ? 40 : 24)}
            ry={6 + ease(landingT) * (raise ? 21 : 13)}
            fill="none"
            stroke={trailColor}
            strokeWidth={2 * (1 - landingT)}
            opacity={(1 - landingT) * 0.85}
          />
          <Sparks
            x={cx}
            y={pot}
            t={landingT}
            color={trailColor}
            count={raise ? 22 : 10}
          />
        </>
      )}
      {/* 质感浮层加注横幅（带金边深海蓝胶囊 + 弹性入场） */}
      {raise && (
        <G
          x={cx}
          y={h * 0.56 - (1 - bannerIn) * 8}
          scale={bannerScale}
          opacity={Math.min(bannerIn, bannerOut)}
        >
          <Rect
            x={-bannerW / 2}
            y={-18}
            width={bannerW}
            height={36}
            rx={18}
            fill="#0d1e3d"
            fillOpacity={0.92}
            stroke="#ffd66b"
            strokeWidth={1.6}
          />
          <Label
            x={0}
            y={6}
            textAnchor="middle"
            fontSize={Math.min(18, w * 0.044)}
            fontWeight="bold"
            fill="#ffd66b"
          >
            {bannerText}
          </Label>
        </G>
      )}
    </G>
  );
}

export default function ClubEffects({
  room,
  mine,
  positions,
  w,
  h,
  enabled,
}: {
  room: Room;
  mine: number;
  positions: Point[];
  w: number;
  h: number;
  enabled: boolean;
}) {
  const hand = room.hand,
    seq = room.recentActions?.at(-1)?.seq ?? 0;
  const previous = useRef({ number: room.number, seq, enabled });
  const active = useRef<Effect[]>([]);
  const raf = useRef(0);
  const [snapshot, paint] = useState<{ now: number; effects: Effect[] }>({
    now: 0,
    effects: [],
  });
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      active.current = [];
    },
    [],
  );
  useEffect(() => {
    const old = previous.current;
    previous.current = { number: room.number, seq, enabled };
    if (!enabled || !hand) {
      active.current = [];
      return;
    }
    const time = performance.now(),
      newHand = old.number !== room.number;
    if (newHand) active.current = [];
    function add(
      kind: Kind,
      index: number,
      amount: number,
      delay: number,
      key: string,
    ) {
      const member = room.members.find(
        (m) => (hand?.seats[index]?.id ? m.id === hand.seats[index].id : m.name === hand?.seats[index]?.name),
      );
      if (member?.seatNo == null) return;
      const seat =
        positions[(member.seatNo - mine + room.capacity) % room.capacity];
      if (seat)
        active.current.push({
          kind,
          seat,
          amount,
          start: time + delay,
          duration: duration[kind],
          key: room.number + "-" + key,
        });
    }
    const fresh = (room.recentActions ?? []).filter(
      (a) => newHand || a.seq > old.seq,
    );
    fresh.forEach((a, i) =>
      add(a.allIn ? "allIn" : a.kind, a.seat, a.amount, i * 70, "act" + a.seq),
    );
    if (!active.current.length || raf.current) return;
    let lastFrame = 0;
    function frame() {
      const at = performance.now();
      active.current = active.current.filter((e) => at < e.start + e.duration);
      if (at - lastFrame >= 14 || !active.current.length) {
        paint({ now: at, effects: active.current.slice() });
        lastFrame = at;
      }
      raf.current = active.current.length ? requestAnimationFrame(frame) : 0;
    }
    raf.current = requestAnimationFrame(frame);
  }, [room, hand, seq, enabled, mine, positions]);
  const { now, effects } = snapshot;
  if (!enabled || !effects.length) return null;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={StyleSheet.absoluteFill}
    >
      <Svg width={w} height={h} aria-hidden>
        {effects
          .filter((e) => now >= e.start)
          .map((e) => (
            <G key={e.key} id={"fx-" + e.key + "-" + e.kind}>
              <Frame
                fx={e}
                t={clamp((now - e.start) / e.duration)}
                w={w}
                h={h}
              />
            </G>
          ))}
      </Svg>
    </View>
  );
}
