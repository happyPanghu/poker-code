import { useState } from "react";
import { View } from "react-native";
import type { Card } from "../poker/hand";
import TableCard, { CardBack, StaticTableCard } from "./TableCard";

function Slot({ card, width }: { card?: Card; width: number }) {
  const [flip, setFlip] = useState(!card);
  if (!card) return <CardBack width={width} />;
  if (flip)
    return (
      <TableCard card={card} width={width} onRevealed={() => setFlip(false)} />
    );
  return <StaticTableCard card={card} width={width} />;
}

export default function HistoryCards({
  cards,
  width,
  slots,
  gap,
}: {
  cards: Card[];
  width: number;
  slots: number;
  gap?: number;
}) {
  return (
    <View style={{ flexDirection: "row", height: Math.ceil(width * 1.43) }}>
      {Array.from({ length: slots }, (_, i) => (
        <View
          key={i}
          style={{ marginLeft: i ? (gap !== undefined ? gap : -8) : 0 }}
        >
          <Slot card={cards[i]} width={width} />
        </View>
      ))}
    </View>
  );
}
