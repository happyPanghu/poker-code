import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import type { Card } from "../poker/hand";

const SUITS = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANKS: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J" };
export function face(card: Card) {
  return (RANKS[card.rank] ?? card.rank) + SUITS[card.suit];
}

export function PlayingCard({
  card,
  hidden = false,
}: {
  card?: Card;
  hidden?: boolean;
}) {
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    fade.setValue(0);
    const anim = Animated.timing(fade, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [card?.suit, card?.rank, fade]);
  if (!card)
    return (
      <View style={[s.card, hidden ? s.back : s.slot]}>
        <Text style={s.diamond}>{hidden ? "◆" : ""}</Text>
      </View>
    );
  const red = card.suit === "H" || card.suit === "D";
  return (
    <Animated.View
      accessible
      accessibilityLabel={face(card)}
      style={[
        s.card,
        {
          opacity: fade,
          transform: [
            {
              scaleX: fade.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 1],
              }),
            },
          ],
        },
      ]}
    >
      <Text style={[s.rank, red && s.red]}>
        {RANKS[card.rank] ?? card.rank}
      </Text>
      <Text style={[s.suit, red && s.red]}>{SUITS[card.suit]}</Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  card: {
    width: 39,
    height: 54,
    borderRadius: 5,
    padding: 3,
    backgroundColor: "#fffaf0",
    justifyContent: "space-between",
  },
  rank: { fontSize: 16, fontWeight: "800", color: "#121c2d" },
  suit: { fontSize: 17, alignSelf: "flex-end", color: "#121c2d" },
  red: { color: "#d62828" },
  slot: { backgroundColor: "#1d3d73", borderWidth: 1, borderColor: "#5b86cc" },
  back: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#244f9e",
    borderWidth: 2,
    borderColor: "#93b4eb",
  },
  diamond: { color: "#dbeafe" },
});
