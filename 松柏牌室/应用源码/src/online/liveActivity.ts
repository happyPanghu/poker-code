import { createLiveActivityQueue } from "./liveActivityQueue";
import { useEffect } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { Card } from "../poker/hand";
import type { Profile, Room } from "./types";
import { serverNow } from "./client";

type NativeLiveActivity = {
  isSupported(): boolean;
  startOrUpdate(payload: LiveActivityPayload): Promise<boolean>;
  end(): Promise<void>;
};

export type LiveActivityPayload = {
  isMyTurn: boolean;
  statusText: string;
  street: string;
  handNumber: number;
  pot: number;
  myCards: string;
  boardCards: string;
  myStack: number;
  deadlineEpoch: number;
};

const nativeLive: NativeLiveActivity | null =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<NativeLiveActivity>("PineLiveActivity")
    : null;

const SUIT_GLYPH: Record<Card["suit"], string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};

const STREET_LABEL: Record<string, string> = {
  preflop: "翻牌前",
  flop: "翻牌",
  turn: "转牌",
  river: "河牌",
  done: "结算",
};

function formatCard(card: Card): string {
  const rank =
    ({ 10: "T", 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>)[
      card.rank
    ] ?? String(card.rank);
  return `${rank}${SUIT_GLYPH[card.suit] ?? ""}`;
}

function formatCards(cards: Card[] | undefined): string {
  if (!cards?.length) return "";
  return cards.map(formatCard).join(" ");
}

export function buildTableLiveActivityPayload(
  room: Room,
  me: Profile,
): LiveActivityPayload {
  const hand = room.hand;
  const selfMember = room.members.find((m) => m.id === me.id);
  const mySeat =
    hand && hand.pos >= 0 && hand.pos < hand.seats.length
      ? hand.seats[hand.pos]
      : null;

  const myStack = mySeat?.stack ?? selfMember?.stack ?? 0;
  const pot = hand
    ? hand.seats.reduce((sum, s) => sum + (s.total ?? 0), 0)
    : 0;
  const isPlaying = room.status === "playing" && !!hand && hand.street !== "done";
  const isMyTurn = isPlaying && hand.actor === hand.pos && hand.pos >= 0;

  let deadlineEpoch = 0;
  if (isPlaying && room.deadline) {
    const remainingMs = room.deadline - serverNow();
    if (remainingMs > 500) {
      deadlineEpoch = Math.round((Date.now() + remainingMs) / 1000);
    }
  }

  let street = "候场";
  if (room.status === "paused") {
    street = "已暂停";
  } else if (hand) {
    street = STREET_LABEL[hand.street] ?? "对局中";
  }

  let statusText = "对局进行中";
  if (room.status === "paused") {
    statusText = "牌局已暂停";
  } else if (!hand || room.status === "waiting") {
    const seated = room.members.filter((m) => !m.watching).length;
    const needed = room.startCount ?? 2;
    statusText = seated < needed ? `候场中 · ${seated}/${needed} 人开局` : "准备发牌";
  } else if (hand.street === "done") {
    statusText = "本手已结算 · 准备下一手";
  } else if (isMyTurn) {
    const callAmt = hand.legal?.call ?? 0;
    statusText = callAmt > 0 ? `轮到你 · 需跟注 ${callAmt}` : "轮到你 · 可过牌或加注";
  } else {
    const actorSeat =
      hand.actor >= 0 && hand.actor < hand.seats.length
        ? hand.seats[hand.actor]
        : null;
    statusText = actorSeat ? `等待 ${actorSeat.name} 行动` : "等待对手行动";
  }

  return {
    isMyTurn,
    statusText,
    street,
    handNumber: room.number ?? 0,
    pot,
    myCards: formatCards(mySeat?.hole),
    boardCards: formatCards(hand?.board),
    myStack,
    deadlineEpoch,
  };
}

const activityQueue = nativeLive ? createLiveActivityQueue(nativeLive) : null;
// Reconcile leftovers from an earlier process before creating a new activity.
if (activityQueue) void activityQueue.end();

export function endTableLiveActivity() {
  void activityQueue?.end();
}

export function useTableLiveActivity(room: Room | null, me: Profile | null) {
  useEffect(() => () => endTableLiveActivity(), []);
  useEffect(() => {
    if (!activityQueue) return;
    if (!room || !me || !room.members.some(member => member.id === me.id) || room.status === "closed") {
      endTableLiveActivity();
      return;
    }
    const payload = buildTableLiveActivityPayload(room, me);
    const sig = JSON.stringify({ ...payload, room: room.id, deadlineEpoch: Math.round(payload.deadlineEpoch / 2) });
    void activityQueue.update(payload, sig);
  }, [room, me]);
}
