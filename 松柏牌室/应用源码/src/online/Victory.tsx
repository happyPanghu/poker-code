import { ChipStack } from "./ChipVisual";

export type VictoryProps = {
  anchor: string;
  amount: number;
  motion: boolean;
  hero: boolean;
};

export type PotChipsProps = Omit<VictoryProps, "hero"> & { paid: boolean };

export function PotChips({ amount }: PotChipsProps) {
  return <ChipStack amount={amount} size={18} />;
}

// Native keeps its existing settlement presentation.
export default function Victory(_props: VictoryProps) {
  return null;
}
