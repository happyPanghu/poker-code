import { useEffect, useRef, useState } from "react";
import { Animated, Easing } from "react-native";
import { ChipStack } from "./ChipVisual";
import type { Room } from "./types";
type Point = [number, number];
type SweepPoint = [number, number, number];
type Capture = { hand: number; street: string; bets: SweepPoint[] };
function SweptChips({
  points,
  w,
  h,
}: {
  points: SweepPoint[];
  w: number;
  h: number;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(progress, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [progress]);
  return (
    <>
      {points.map(([x, y, amt], i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: w * 0.5 - 10,
            top: h * 0.32 - 8,
            opacity: progress.interpolate({
              inputRange: [0, 0.1, 0.85, 1],
              outputRange: [0, 1, 1, 0],
            }),
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [w * (x - 0.5), 0],
                }),
              },
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [h * (y - 0.32), 0],
                }),
              },
              {
                scale: progress.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [1, 1.12, 0.82],
                }),
              },
            ],
          }}
        >
          <ChipStack amount={amt} size={18} />
        </Animated.View>
      ))}
    </>
  );
}
export default function PotSweep({
  room,
  mine,
  positions,
  w,
  h,
  motion,
}: {
  room: Room;
  mine: number;
  positions: Point[];
  w: number;
  h: number;
  motion: boolean;
}) {
  const previous = useRef<Capture | null>(null);
  const [sweep, setSweep] = useState<{ key: string; points: SweepPoint[] } | null>(
    null,
  );
  const t = room.hand,
    key = room.number + "/" + t?.street;
  useEffect(() => {
    if (!t) return;
    const prior = previous.current;
    const bets = room.members.flatMap((m, i) => {
      const idx = t.seats.findIndex((s) => (s.id ? s.id === m.id : s.name === m.name));
      if (idx < 0 || t.seats[idx].round <= 0) return [];
      const p =
        positions[((m.seatNo ?? i) - mine + room.capacity) % room.capacity];
      return [[p[0] * 0.85 + 0.075, p[1] * 0.9 + 0.05, t.seats[idx].round] as SweepPoint];
    });
    previous.current = { hand: room.number, street: t.street, bets };
    if (
      !prior ||
      !motion ||
      prior.hand !== room.number ||
      prior.street === t.street ||
      !prior.bets.length
    )
      return;
    const frame = requestAnimationFrame(() =>
      setSweep({ key, points: prior.bets }),
    );
    return () => cancelAnimationFrame(frame);
  }, [
    key,
    room.version,
    room.number,
    room.members,
    room.capacity,
    t,
    mine,
    positions,
    motion,
  ]);
  return sweep?.key === key && motion ? (
    <SweptChips key={key} points={sweep.points} w={w} h={h} />
  ) : null;
}
