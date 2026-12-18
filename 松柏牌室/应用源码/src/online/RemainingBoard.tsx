import { StyleSheet, Text } from "react-native";
import { Pressable } from "./HapticPressable";
import type { Card } from "../poker/hand";
import { useSession } from "./Session";
import { palette } from "./TableTheme";

export default function RemainingBoard({
  handId,
  cards,
  onReveal,
}: {
  handId: string;
  cards?: Card[];
  onReveal: (cards: Card[]) => void;
}) {
  const { run, busy, offline } = useSession();
  if (cards?.length) return null;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || offline}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.72 }]}
      onPress={async () => {
        const response = await run("historyRunout", {
          room: handId.slice(0, handId.lastIndexOf("-")),
          hand: handId,
        });
        if (response?.runoutCards) onReveal(response.runoutCards);
      }}
    >
      <Text style={styles.text}>补河牌 · 1豆</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "#edd199",
  },
  text: { color: palette.gold, fontSize: 12, fontWeight: "700" },
});
