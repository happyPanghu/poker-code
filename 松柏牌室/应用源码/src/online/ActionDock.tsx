import { raisePresetLayout } from "./raisePresetLayout";
import TableAdvice from "./TableAdvice";
import React, { useEffect, useRef, useState } from "react";
import Svg, { Rect } from "react-native-svg";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import ButtonSurface, { type ButtonTone } from "./ButtonSurface";
import type { useActionFeedback } from "./useActionFeedback";
import type { SoundAction } from "./actionSounds";
import RaiseSlider from "./RaiseSlider";
import { useSession } from "./Session";
import { serverNow } from "./client";
import type { Room } from "./types";
import { betPresets } from "../poker/betPresets";
import { resolveAdvanceChoice, type AdvanceChoice } from "./advanceChoice";

export function PlayKey({
  title,
  sub,
  onPress,
  tone = "#252b38",
  disabled = false,
}: {
  title: string;
  sub?: string;
  onPress: () => void;
  tone?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? title + " " + sub : title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        d.key,
        {
          backgroundColor: tone,
          opacity: disabled ? 0.43 : pressed ? 0.77 : 1,
        },
      ]}
    >
      <ButtonSurface />
      <Text adjustsFontSizeToFit numberOfLines={1} style={d.keyText}>
        {title}
      </Text>
      {sub && <Text style={d.keySub}>{sub}</Text>}
    </Pressable>
  );
}

function CountdownRing({ size, deadline, duration, pausedMs }: {
  size: number; deadline: number | null; duration: number; pausedMs: number | null;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (deadline == null) return;
    let frame: number;
    const draw = () => {
      const time = serverNow();
      setNow(time);
      if (time < deadline) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [deadline]);
  const ms = deadline == null ? pausedMs ?? 0 : deadline - now;
  const progress = Math.max(0, Math.min(1, ms / (duration * 1000)));
  const radius = 13;
  const circumference = 4 * (size - 5 - 2 * radius) + 2 * Math.PI * radius;
  return <View pointerEvents="none" style={{position:"absolute",top:0,left:0}}>
    <Svg width={size} height={size}>
      <Rect x={2.5} y={2.5} width={size-5} height={size-5} rx={radius} stroke="#ffffff12" strokeWidth={2} fill="none"/>
      {progress > 0 && <Rect x={2.5} y={2.5} width={size-5} height={size-5} rx={radius} strokeWidth={2} fill="none"
        stroke={ms <= 5000 ? "#ff7968" : "#f3c65f"} strokeDasharray={[circumference,circumference]}
        strokeDashoffset={circumference * (1-progress)}/>} 
    </Svg>
  </View>;
}
function RoundKey({
  title,
  sub,
  tone,
  size,
  disabled,
  press,
}: {
  title: string;
  sub?: string;
  tone: ButtonTone;
  size: number;
  disabled: boolean;
  press: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, sub].filter(Boolean).join(" ")}
      accessibilityState={{disabled}}
      disabled={disabled}
      onPress={press}
      style={({pressed}) => [
        d.round,
        {
          width: size,
          height: size,
          borderRadius: 14,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
          transform: [{translateY: pressed ? 1 : 0}],
        },
      ]}
    >
      <ButtonSurface tone={tone} radius={14} />
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[
          d.keyText,
          { fontSize: 18 },
          title.length > 2 && {
            fontSize: Math.floor((size - 9) / title.length),
          },
        ]}
      >
        {title}
      </Text>
      {!!sub && <Text style={[d.keySub, {fontSize: Math.min(11, (size - 8) / Math.max(1, sub.length) / 0.65)}]}>{sub}</Text>}
    </Pressable>
  );
}
type DockProps = {
  room: Room;
  width: number;
  height?: number;
  cardsTop: number;
  feedback: ReturnType<typeof useActionFeedback>;
  seconds: number | null;
  canLock: boolean;
  onHeroAct?: (sound: SoundAction) => void;
};

export function actionLayout(width: number, cardsTop: number, height?: number) {
  const area = Math.min(width * 0.8, 400);
  const maxKeyByH = height ? Math.max(40, height * 0.084) : 54;
  const keySize = Math.min(54, maxKeyByH, Math.max(40, area * 0.17));
  const actionSize = keySize + 8;
  const sideTop = cardsTop - keySize * 0.8;
  const sideInset = (width - area) / 2 + area * 0.08 - 7;
  return { area, keySize, actionSize, sideTop, sideInset, adviceTop: sideTop + actionSize + 4 };
}

export default function ActionDock(props: DockProps) {
  const {room, canLock} = props;
  const [lock, setLock] = useState<{choice: AdvanceChoice; after: number} | null>(null);
  const hand = room.hand;
  if (!hand) return null;
  const recent = room.recentActions ?? [];
  const seq = recent.at(-1)?.seq ?? 0;
  const canCheck = hand.legal ? hand.legal.call === 0 : hand.preselect?.canCheck;
  let choice = lock?.choice ?? null;
  if (lock && (!canLock || (choice === "check" && !canCheck) ||
      (recent[0]?.seq ?? 0) > lock.after + 1 ||
      recent.some(a => a.seat === hand.pos && a.seq > lock.after))) {
    choice = null;
    setLock(null);
  }
  return <ActionControls key={hand.legal ? "turn-" + seq : "waiting"} {...props} choice={choice}
    toggle={next => setLock(current => current?.choice === next ? null : {choice:next, after:seq})}
    consume={() => setLock(null)} />;
}

function ActionControls({
  room, width, height, cardsTop, feedback, seconds, choice, toggle, consume, canLock, onHeroAct,
}: DockProps & {
  choice: AdvanceChoice | null;
  toggle: (next: AdvanceChoice) => void;
  consume: () => void;
}) {
  const { run, busy, offline } = useSession();
  const [custom, setCustom] = useState(false);
  const [confirmCall, setConfirmCall] = useState(false);
  const sending = useRef(false);
  const [actionSubmitted, setActionSubmitted] = useState(false);
  const [extendedAtTurnStart] = useState(room.extended);
  const hand = room.hand,
    legal = hand?.legal;
  const min = legal ? Math.min(legal.min, legal.max) : 0;
  const callAll = !!legal && legal.call > 0 && legal.call === hand?.seats[hand.pos]?.stack;
  const disabled = offline || busy || seconds === 0;
  const {keySize,actionSize,sideTop,sideInset}=actionLayout(width,cardsTop,height);
  const extensionSeconds = room.extensionSeconds ?? 10;
  const duration = room.seconds + (room.extended && !extendedAtTurnStart ? extensionSeconds : 0);
  const extendDisabled = disabled || room.extended;
  const middleTop = sideTop - keySize * 0.44;
  const args = { room: room.id, version: room.version };
  function act(kind: "fold" | "call" | "raise", to?: number, source: "button" | "slider" | "lock" = "button") {
    if (!legal || sending.current || disabled || (room.deadline !== null && serverNow() >= room.deadline))
      return;
    sending.current = true;
    setActionSubmitted(true);
    const isAllInAction =
      (kind === "raise" && to !== undefined && to >= legal.max) ||
      (kind === "call" && callAll);
    const sound = isAllInAction
      ? "allin"
      : kind === "call" && !legal?.call
        ? "check"
        : kind;
    void run("act", {
      ...args,
      locked: source === "lock" ? (kind === "fold" ? "fold" : "check") : undefined,
      action: to === undefined ? { kind } : { kind, to },
    }).then(result => {
      if (!result) {
        sending.current = false;
        setActionSubmitted(false);
      }
    });
    onHeroAct?.(sound);
    feedback.prepare(sound);
    feedback.play(sound, source === "slider");
  }
  const preselectedAction =
    choice && legal ? resolveAdvanceChoice(choice, legal.call) : null;
  useEffect(() => {
    if (!choice || !legal || busy) return;
    consume();
    const action = resolveAdvanceChoice(choice, legal.call);
    if (action) act(action, undefined, "lock");
  });
  if (!hand || (!legal && !hand.preselect)) return null;
  if (!legal) {
    if (!canLock || offline) return null;
    return <View pointerEvents="box-none" style={[d.advanceRow, {top: cardsTop - 55}]}>
      <View style={d.advanceGroup}>
        {(["fold","check"] as const).map(option => {
          const selected = choice === option;
          const unavailable = option === "check" && !hand.preselect?.canCheck;
          const label = option === "check" ? "提前过牌" : "提前弃牌";
          return <Pressable key={option} accessibilityRole="button" accessibilityLabel={label}
            accessibilityHint={option === "fold" ? "轮到你时直接弃牌，再点一次可取消" : "遇到加注时由你决定"}
            aria-pressed={selected} accessibilityState={{selected, disabled:unavailable}}
            disabled={unavailable} onPress={() => toggle(option)}
            style={[d.advanceKey, selected && d.advanceSelected, unavailable && {opacity:0.4}]}>
            <Text style={[d.advanceText, selected && d.advanceSelectedText]}>{label}</Text>
          </Pressable>;
        })}
      </View>
    </View>;
  }
  // 已预设弃牌或合法预设过牌时直接执行，不闪现加注/弃牌/跟注操作区
  if (actionSubmitted || preselectedAction !== null) return null;
  const presets = betPresets(hand.street, hand.seats, legal);
  const validPresets = legal?.canRaise
    ? presets.filter((target) => target >= min && target < legal.max)
    : [];
  const presetLayout = raisePresetLayout(width, validPresets);

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 10 }, Platform.OS === "web" && webTouchStyle, actionSubmitted && {display:"none"}]}>
      {legal?.canRaise &&
        !custom &&
        validPresets.map((target, i) => (
          <Pressable
            key={target}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={"加注到 " + target}
            onPress={() => act("raise", target)}
            style={[
              d.preset,
              {
                minHeight: 44,
                width: presetLayout.cellWidth,
                left: (width - presetLayout.width) / 2 + (i % presetLayout.columns) * presetLayout.cellWidth,
                top: middleTop - (presetLayout.rows - Math.floor(i / presetLayout.columns)) * 46 - 4,
                opacity: disabled ? 0.45 : 1,
              },
            ]}
          >
            <View
              style={{
                width: presetLayout.cellWidth - 4,
                height: 32,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 9,
                backgroundColor: "rgba(17, 33, 63, 0.92)",
                borderWidth: 1,
                borderColor: "rgba(255, 214, 107, 0.48)",
              }}
            >
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[d.keyText, { color: "#ffd66b", fontSize: presetLayout.fontSize, fontVariant: ["tabular-nums"] }]}
              >
                {target}
              </Text>
            </View>
          </Pressable>
        ))}
      <View
        style={{
          position: "absolute",
          left: sideInset,
          top: sideTop,
        }}
      >
        <RoundKey
          title="弃牌"
          sub={seconds == null ? "—" : seconds + " 秒"}
          tone="slate"
          size={actionSize}
          disabled={disabled}
          press={() => act("fold")}
        />
        <CountdownRing size={actionSize} duration={duration} deadline={room.deadline} pausedMs={room.remaining} />
        <Pressable
          accessibilityLabel={`加时 ${extensionSeconds} 秒，消耗 1 金豆`}
          accessibilityHint="使用一次消耗 1 金豆"
          accessibilityRole="button"
          disabled={extendDisabled}
          hitSlop={4}
          onPress={() => void run("extend", args)}
          style={[d.time, extendDisabled && { opacity: 0.45 }]}
        >
          <Text numberOfLines={1} style={d.amount}>+{extensionSeconds}s</Text>
          <Text numberOfLines={1} style={d.timeFee}>1豆</Text>
        </Pressable>
      </View>
      {legal?.canRaise && (
        <RaiseSlider min={min} max={legal.max} pot={hand.seats.reduce((sum, seat) => sum + seat.total, 0)} disabled={disabled} top={middleTop} size={keySize + 6}
          onActive={setCustom} commit={amount => act("raise", amount, "slider")} />
      )}
      <View
        style={{
          position: "absolute",
          right: sideInset,
          top: sideTop,
        }}
      >
        <RoundKey
          title={
            callAll
              ? confirmCall
                ? "确认全下"
                : "跟注全下"
              : legal?.call
                ? "跟注"
                : "过牌"
          }
          sub={legal?.call ? String(legal.call) : undefined}
          size={actionSize}
          tone={callAll ? "red" : "blue"}
          disabled={disabled}
          press={() => {
            if (callAll && !confirmCall) setConfirmCall(true);
            else act("call");
          }}
        />
        <View style={{minWidth:Math.max(actionSize + 14, 82),alignSelf:"center",marginTop:4}}>
          <TableAdvice room={room} execute={a=>act(a.kind,a.kind==="raise" ? a.to : undefined)}/>
        </View>
      </View>
    </View>
  );
}
const webTouchStyle = { WebkitTapHighlightColor: "transparent", backgroundColor: "transparent" };
const d = StyleSheet.create({
  advanceRow: {position:"absolute", left:0, right:0, alignItems:"center"},
  advanceGroup: {flexDirection:"row", padding:2, borderWidth:1, borderRadius:24,
    borderColor:"#ffffff26", backgroundColor:"#181c24f2"},
  advanceKey: {minHeight:40, minWidth:86, alignItems:"center", justifyContent:"center", borderRadius:20},
  advanceText: {color:"#b6bdc9", fontSize:13, fontWeight:"500"},
  advanceSelected: {backgroundColor:"#f3c65f"},
  advanceSelectedText: {color:"#14171e", fontWeight:"700"},
  preset: { position: "absolute", alignItems: "center", gap: 2 },
  round: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.35,
    shadowRadius: 8,
    paddingHorizontal: 2,
  },
  amount: {
    color: "#fff5df",
    fontWeight: "700",
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  time: {
    alignSelf: "center",
    marginTop: 5,
    minWidth: 52,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "rgba(17, 33, 63, 0.92)",
    borderColor: "rgba(255, 214, 107, 0.45)",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  timeFee: {
    color: "#ffd66b",
    fontSize: 9,
    fontWeight: "700",
    lineHeight: 11,
  },
  key: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    borderColor: "#ffffff26",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  keyText: { color: "#f4f5f8", fontSize: 15, fontWeight: "700" },
  keySub: { color: "#f4e7cc", fontSize: 11, fontWeight: "600" },
});
