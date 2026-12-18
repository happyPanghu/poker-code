/// <reference types="expo/types" />
import { useLayoutEffect, useRef, useState } from "react";
import { ChipStack } from "./ChipVisual";
import type { PotChipsProps, VictoryProps } from "./Victory";
import "./Victory.web.css";

export function PotChips({ amount, anchor, paid, motion }: PotChipsProps) {
  if (paid && !motion) return null;
  return (
    <div id={anchor} className={paid ? "pot-paid" : undefined} style={{ display: "flex" }}>
      <ChipStack amount={amount} size={18} />
    </div>
  );
}

export default function Victory({ anchor, amount, motion, hero }: VictoryProps) {
  const target = useRef<HTMLDivElement>(null);
  const [play] = useState(motion);
  useLayoutEffect(() => {
    const root = target.current;
    const pot = document.getElementById(anchor);
    if (!root || !pot || !play || !root.animate) return;
    const from = pot.getBoundingClientRect();
    const to = root.getBoundingClientRect();
    const x = from.left + from.width / 2 - to.left - to.width / 2;
    const y = from.top + from.height / 2 - to.top - to.height / 2;
    // Leave the pot horizontally, then turn down the near edge of the board.
    const board = document.getElementById(anchor + "-board")?.getBoundingClientRect();
    const below = board && board.width && to.top > board.bottom;
    const side = board && to.left + to.width / 2 > board.right ? 1 : -1;
    const edge = board && (side > 0 ? board.right + 11 : board.left - 11);
    const via = below && edge !== undefined ? edge - to.left - to.width / 2 : null;
    const exit = board ? board.bottom + 10 - to.top - to.height / 2 : 0;
    const flights = Array.from(root.querySelectorAll(".pot-flight"), (chip, i) => {
      const frames = Array.from({ length: 25 }, (_, step) => {
        const t = step / 24;
        const arc = Math.sin(t * Math.PI);
        let dx, dy;
        if (via !== null) {
          const turn = Math.min(1, t / 0.30);
          const across = Math.max(0, Math.min(1, (t - 0.20) / 0.35));
          const finish = Math.max(0, (t - 0.55) / 0.45);
          dx = (via + (x - via) * (1 - turn) ** 2) * (1 - finish ** 1.45);
          dy = y + (exit - y) * across ** 1.35 - exit * finish;
        } else {
          dx = x * (1 - t) - (Math.abs(x) < 72 ? 47 : 0) * arc;
          dy = y * (1 - t) - (Math.abs(x) < 72 ? 0 : 32) * arc;
        }
        return {
          transform: `translate3d(${dx}px,${dy}px,0) scale(${0.68 + arc * 0.48})`,
          opacity: Math.min(1, 10 * t, (1 - t) * 6),
        };
      });
      return chip.animate(frames, {
        duration: 570, delay: 230 + i * 92, easing: "cubic-bezier(.34,.03,.32,1)",
      });
    });
    return () => flights.forEach((flight) => flight.cancel());
  }, [anchor, play]);

  return (
    <div ref={target} className={play ? "pot-victory entering" : "pot-victory"} role="img" aria-label={`获胜，赢得底池 ${amount}`}>
      <div className="victory-rim" />
      <div className="victory-wings" style={hero ? {bottom: -1} : undefined}>
        {[-1, 1].map((side) => (
          <svg key={side} width="22" height="20" viewBox="0 0 22 20" aria-hidden="true">
            <path fill="#bf6b0c" stroke="#753708" d="M21 8 Q12 8 1 1 Q2 7 5 9 L4 9 Q6 14 10 15 Q12 19 21 19Z" />
            <path fill="#fff6ad" d="M21 8 Q12 8 1 1 Q3 8 12 10 L21 12Z" />
            <path fill="#ffce46" d="M5 9 L21 13 V16 Q8 14 5 9 M10 15 L21 17 V19 Q14 19 10 15" />
          </svg>
        ))}
        <span>胜利</span>
      </div>
      {play && [0, 1, 2].map((i) => (
        <div key={i} className="pot-flight" aria-hidden="true">
          <ChipStack amount={amount} size={19} />
        </div>
      ))}
    </div>
  );
}
