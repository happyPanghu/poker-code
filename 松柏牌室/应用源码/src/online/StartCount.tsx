import { Button, Copy, Row } from "./ui";

export default function StartCount({ value, capacity, change }: {
  value: number;
  capacity: number;
  change: (n: number) => void;
}) {
  return (
    <Row>
      <Button title="−" disabled={value <= 2} press={() => change(value - 1)} />
      <Copy>{value} 人入座自动开局</Copy>
      <Button title="+" disabled={value >= capacity} press={() => change(value + 1)} />
    </Row>
  );
}
