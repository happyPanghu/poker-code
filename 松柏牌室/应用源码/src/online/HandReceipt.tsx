import { Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { Icon, ink, muted, mint } from "./Shell";
import { palette } from "./TableTheme";
import TableCard from "./TableCard";
import type { History } from "./types";

export default function HandReceipt({
  hand,
  open,
  showRoom = false,
  expanded,
}: {
  hand: History;
  open: () => void;
  showRoom?: boolean;
  expanded: boolean;
}) {
  const won = new Set<string>();
  let pot = 0;
  for (const award of hand.awards) {
    if (award.kind === "refund") continue;
    pot += award.amount;
    for (const share of award.shares) won.add(hand.seats[share.seat].name);
  }
  const number = hand.id.split("-").pop();
  return (
    <Pressable
      accessibilityRole="button"
      aria-expanded={expanded}
      accessibilityLabel={"回看第 " + number + " 手，底池 " + pot}
      onPress={open}
      style={({ pressed }) => ({
        backgroundColor: pressed ? palette.brandSoft : palette.surface,
        borderBottomWidth: 1,
        borderColor: palette.line,
        paddingHorizontal: 13,
        paddingVertical: 12,
        gap: 7,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text
          numberOfLines={1}
          style={{ flex: 1, color: ink, fontSize: 15, fontWeight: "700" }}
        >
          {showRoom ? hand.room + "  ·  " : ""}第 {number} 手
        </Text>
        <Text style={{ color: mint, fontWeight: "700" }}>
          底池 {pot.toLocaleString("zh-CN")}
        </Text>
        <View style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}>
          <Icon name="arrow" size={15} color={palette.inkDim} />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
        {hand.board.map((card, i) => (
          <TableCard key={i} card={card} width={22} motion={false} />
        ))}
        <Text
          numberOfLines={2}
          style={{
            flex: 1,
            textAlign: "right",
            color: muted,
            fontSize: 12,
          }}
        >
          {Array.from(won).join(" / ")}
        </Text>
      </View>
    </Pressable>
  );
}
