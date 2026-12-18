import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";
import { flightMs } from "./dealTiming";
import type { Card } from "../poker/hand";

const marks = { S: "♠︎", H: "♥︎", D: "♦︎", C: "♣︎" };
const suitColors = { S: "#151e2e", H: "#d62828", D: "#d62828", C: "#151e2e" };

export function CardBack({ width = 15 }: { width?: number }) {
  return (
    <View
      style={{
        width,
        height: width * 1.43,
        borderWidth: 1,
        borderColor: "#e6cb8e",
        backgroundColor: "#244f9e",
        borderRadius: 4,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: "69%",
          height: "75%",
          borderWidth: 1,
          borderRadius: 2,
          borderColor: "rgba(247, 220, 156, 0.72)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          allowFontScaling={false}
          style={{ fontSize: width * 0.31, color: "#f7dc9c" }}
        >
          ◆
        </Text>
      </View>
    </View>
  );
}

function rankLabel(card: Card) {
  return (
    ({ 14: "A", 13: "K", 12: "Q", 11: "J" } as Record<number, string>)[
      card.rank
    ] ?? String(card.rank)
  );
}

function Face({
  card,
  width,
  folded = false,
  highlight,
}: {
  card: Card;
  width: number;
  folded?: boolean;
  highlight?: boolean;
}) {
  const suitColor = suitColors[card.suit];
  return (
    <View
      style={{
        width,
        height: width * 1.38,
        backgroundColor: folded ? "#cbd3e0" : "#ffffff",
        borderRadius: 5,
        borderWidth: 0.8,
        borderColor: "#d5deec",
        paddingHorizontal: 3,
        paddingVertical: 1,
        justifyContent: "space-between",
        shadowColor: "#09152b",
        shadowOpacity: 0.24,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <Text
        allowFontScaling={false}
        style={{
          color: suitColor,
          fontWeight: "900",
          fontSize: width * 0.46,
          lineHeight: width * 0.52,
          includeFontPadding: false,
        }}
      >
        {rankLabel(card)}
      </Text>
      <Text
        allowFontScaling={false}
        style={{
          color: suitColor,
          fontSize: width * 0.62,
          lineHeight: width * 0.68,
          alignSelf: "flex-end",
          includeFontPadding: false,
        }}
      >
        {marks[card.suit]}
      </Text>
      {highlight && (
        <View pointerEvents="none" style={styles.boardOutline} />
      )}
    </View>
  );
}

export function StaticTableCard({
  card,
  width,
}: {
  card: Card;
  width: number;
}) {
  return (
    <View accessible accessibilityLabel={rankLabel(card) + marks[card.suit]}>
      <Face card={card} width={width} />
    </View>
  );
}

type Flight = { dx: number; dy: number; launch: number; angle?: number };

// Animate the real card at its destination. Both rounds share a clock, so a
// delayed frame cannot reorder the cards or leave a gap at the handoff.
function flightStyle(clock: Animated.Value, { dx, dy, launch, angle = 0 }: Flight, width: number) {
  const at = (t: number) => launch + t * flightMs;
  const inputRange = [at(0), at(0.28), at(0.6), at(0.84), at(1)];
  const interpolate = (outputRange: number[]) =>
    clock.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
  const startScale = 25 / width;
  return {
    opacity: clock.interpolate({
      inputRange: [at(0), at(0.07)], outputRange: [0, 1], extrapolate: "clamp",
    }),
    transform: [
      { translateX: interpolate([dx, dx * 0.57, dx * 0.18, dx * 0.03, 0]) },
      { translateY: interpolate([dy, dy * 0.57 - 14, dy * 0.18 - 10, dy * 0.03 - 3, 0]) },
      { rotate: clock.interpolate({
        inputRange: [at(0), at(0.62), at(1)],
        outputRange: ["-22deg", "6deg", angle + "deg"], extrapolate: "clamp",
      }) },
      { scale: interpolate([startScale, startScale * 1.08, (startScale + 1) / 2, 1.03, 1]) },
    ],
  };
}

export function DealtBack({ clock, flight, width }: {
  clock: Animated.Value;
  flight: Flight;
  width: number;
}) {
  return (
    <Animated.View pointerEvents="none" style={flightStyle(clock, flight, width)}>
      <CardBack width={width} />
    </Animated.View>
  );
}

export default function TableCard({
  card,
  width = 35,
  delay = 0,
  flight,
  motion = true,
  folded = false,
  highlight,
  flipDurationMs = 210,
  onRevealed,
}: {
  card: Card;
  width?: number;
  delay?: number;
  flight?: Flight;
  motion?: boolean;
  folded?: boolean;
  highlight?: boolean;
  flipDurationMs?: number;
  onRevealed?: () => void;
}) {
  const [progress] = useState(() => new Animated.Value(motion ? 0 : 1));
  const [entry] = useState(() => new Animated.Value(0));
  const [revealed, setRevealed] = useState(!motion);
  if (!motion && !revealed) setRevealed(true);
  const reveal = useRef(onRevealed);
  useEffect(() => {
    reveal.current = onRevealed;
  }, [onRevealed]);

  const launch = flight?.launch;
  useEffect(() => {
    if (!motion) {
      reveal.current?.();
      return;
    }
    if (revealed) return;
    const useNativeDriver = Platform.OS !== "web";
    const flip = Animated.timing(progress, {
      toValue: 1,
      duration: flipDurationMs,
      delay,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver,
    });
    const animation = launch == null ? flip : Animated.parallel([
      Animated.timing(entry, {
        toValue: launch + flightMs,
        duration: flightMs,
        delay: launch,
        easing: Easing.linear,
        useNativeDriver,
      }),
      flip,
    ]);
    if (launch != null) entry.setValue(launch);
    animation.start(({ finished }) => {
      if (finished) {
        setRevealed(true);
        reveal.current?.();
      }
    });
    return () => animation.stop();
  }, [motion, revealed, progress, entry, launch, delay, flipDurationMs]);

  const frame = { width, height: width * 1.38 };
  const face = <Face card={card} width={width} folded={folded} highlight={highlight} />;
  if (revealed || !motion) {
    return (
      <View accessible accessibilityLabel={rankLabel(card) + marks[card.suit]} style={frame}>
        {face}
      </View>
    );
  }
  const rotation = (front: boolean) => ({
    opacity: progress.interpolate({
      inputRange: [0, 0.499, 0.501, 1],
      outputRange: front ? [0, 0, 1, 1] : [1, 1, 0, 0],
    }),
    transform: [
      { perspective: 420 },
      { rotateY: progress.interpolate({
        inputRange: [0, 1],
        outputRange: front ? ["-180deg", "0deg"] : ["0deg", "180deg"],
      }) },
    ],
  });
  return (
    <Animated.View
      style={[frame, flight && flightStyle(entry, flight, width)]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={{
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -5, 0] }) },
          { scale: progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.09, 1] }) },
        ],
      }}>
        <Animated.View style={[StyleSheet.absoluteFill, rotation(false)]}>
          <CardBack width={width} />
        </Animated.View>
        <Animated.View style={rotation(true)}>{face}</Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  boardOutline: { ...StyleSheet.absoluteFill, borderWidth: 1.5, borderColor: "#e6bc69", borderRadius: 4 },
});
