import { useBoardReveal } from "./useBoardReveal";
import ClubSurface from "./ClubSurface";
import ButtonSurface from "./ButtonSurface";
import { warnTurnEnding, useActionFeedback } from "./useActionFeedback";
import { audioPrefs, opponentVoicePack, type SoundAction } from "./actionSounds";
import { showdownBoardHint } from "./showdown";
import BrawlOverlay from "../brawl/BrawlOverlay";
import { BrawlSeatTags } from "../brawl/BrawlSeatTags";
import { useSession } from "./Session";
import ActionDock, { actionLayout } from "./ActionDock";
import { useWarmAdvice } from "./TableAdvice";
import { isNextToAct } from "./advanceChoice";
import ClubEffects from "./ClubEffects";
import type { useOpeningDeal } from "./useOpeningDeal";
import PotSweep from "./PotSweep";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { serverNow } from "./client";
import Portrait from "./Portrait";
import TableCard, { CardBack, DealtBack } from "./TableCard";
import { boardTiming, holeFlipMs, holeLaunch, holeStaggerMs } from "./dealTiming";
import { actionName } from "./ui";
import type { Member, Profile, Room } from "./types";
import { currentHandLabel } from "../poker/hand";
import { runoutCardFlipMs } from "../poker/runoutTiming";
import Victory, { PotChips } from "./Victory";
import { victoryAwards } from "./victoryAwards";
import { ChipStack } from "./ChipVisual";
import { formatTableName } from "./nicknames";
type Point = [number, number];
const layout: Record<number, Point[]> = {
  2: [
    [0.5, 0.85],
    [0.5, 0.13],
  ],
  3: [
    [0.5, 0.85],
    [0.12, 0.27],
    [0.88, 0.27],
  ],
  4: [
    [0.5, 0.85],
    [0.105, 0.44],
    [0.5, 0.13],
    [0.895, 0.44],
  ],
  5: [
    [0.5, 0.85],
    [0.105, 0.56],
    [0.15, 0.22],
    [0.85, 0.22],
    [0.895, 0.56],
  ],
  6: [
    [0.5, 0.85],
    [0.105, 0.55],
    [0.105, 0.24],
    [0.5, 0.11],
    [0.895, 0.24],
    [0.895, 0.55],
  ],
  7: [
    [0.5, 0.85],
    [0.105, 0.58],
    [0.1, 0.37],
    [0.19, 0.15],
    [0.81, 0.15],
    [0.9, 0.37],
    [0.895, 0.58],
  ],
  8: [
    [0.5, 0.85],
    [0.105, 0.58],
    [0.1, 0.38],
    [0.11, 0.17],
    [0.5, 0.105],
    [0.89, 0.17],
    [0.9, 0.38],
    [0.895, 0.58],
  ],
  9: [
    [0.5, 0.85],
    [0.105, 0.59],
    [0.1, 0.385],
    [0.105, 0.175],
    [0.335, 0.105],
    [0.665, 0.105],
    [0.895, 0.175],
    [0.9, 0.385],
    [0.895, 0.59],
  ],
};
function Chips({ amount }: { amount: number }) {
  return (
    <View style={f.chips}>
      <ChipStack amount={amount} size={17} />
      <Text numberOfLines={1} style={f.chipValue}>
        {amount.toLocaleString("zh-CN")}
      </Text>
    </View>
  );
}
export default function Felt({
  room: r,
  statusHeight,
  opening,
  me,
  onSeat,
  onPerson,
  onInvite,
  motion,
}: {
  room: Room;
  statusHeight: number;
  opening: ReturnType<typeof useOpeningDeal>;
  me: Profile;
  onInvite?: () => void;
  onSeat: (n: number) => void;
  onPerson: (id: string) => void;
  motion: boolean;
}) {
  const feedback = useActionFeedback();
  useWarmAdvice(r);
  const {run, busy, offline} = useSession();
  const [size, resize] = useState({ w: 0, h: 0 }),
    [active, setActive] = useState(AppState.currentState === "active"),
    [now, clock] = useState(serverNow);
  const { w } = size,
    t = r.hand,
    dealing = opening.phase === "dealing",
    myTurn = opening.phase === "ready" && !!t?.legal && (r.status === "playing" || r.status === "closing"),
    h = size.h,
    viewer = r.members.find((m) => m.id === me.id),
    mine = t?.seats[t.pos]?.reviewSeat?.seatNo ?? viewer?.seatNo ?? 0;
  const inHand = (t?.pos ?? -1) >= 0;
  const positions = useMemo(() => {
    return layout[r.capacity] || layout[6];
  }, [r.capacity]);
  const board = useBoardReveal(
    r.number,
    t?.board.length ?? 0,
    t?.street,
    r.runoutReveal,
  );
  const settled = t?.street === "done" && !board.settling;
  // A reconnect during an all-in only skips the cards already on the felt.
  const [startBoard] = useState(() => ({ number: r.number, count: board.count }));
  const last = r.recentActions?.at(-1);
  // 房内净盈利最高（net > 0）的在座玩家获得金色 MVP 徽标
  let mvpId = "";
  let bestNet = 0;
  let bestStack = -1;
  for (const m of r.members) {
    if (m.watching || settled) continue;
    const n = m.net ?? 0;
    if (n > 0 && (n > bestNet || (n === bestNet && m.stack > bestStack))) {
      bestNet = n;
      bestStack = m.stack;
      mvpId = m.id;
    }
  }
  const [revealed, setRevealed] = useState(startBoard);
  const faceCount = revealed.number === r.number ? Math.min(revealed.count, board.count) : 0;
  const heroLabel = useMemo(() => {
    if (!active || !t || t.pos < 0 || settled) return "";
    return currentHandLabel(t.seats[t.pos].hole, t.board.slice(0, faceCount), "category");
  }, [active, t, faceCount, settled]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) =>
      setActive(s === "active"),
    );
    const timer = setInterval(() => clock(serverNow()), 200);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  const denseTable = r.capacity >= 7;
  const baseDiam = Math.max(32, Math.min(58, w * 0.12, h * 0.102)),
    diameter = denseTable ? Math.max(28, Math.round(baseDiam * 0.84)) : baseDiam,
    seatW = Math.min(denseTable ? 92 : 104, w * (denseTable ? 0.195 : 0.205)),
    innerCorridor = w - (seatW + 10) * 2,
    boardW = Math.max(22, Math.min(54, (innerCorridor - 20) / 5)),
    heroW = Math.max(28, Math.min(48, w * 0.102, h * 0.068)),
    heroAvatarSize = Math.min(40, Math.max(32, Math.round(baseDiam * 0.78))),
    heroAvatarRing = heroAvatarSize + 4,
    cardsTop = h - 49 - heroW * 1.43,
    heroAvatarTop = cardsTop - heroAvatarRing - 4,
    heroTop = heroAvatarTop - 19,
    actionAnchorTop = inHand ? heroTop + 3 : cardsTop;
  const { keySize, sideTop } = actionLayout(w, actionAnchorTop, h);
  const middleTop = sideTop - keySize * 0.44;
  const startCountdownActive =
    r.number === 0 && r.status === "waiting" && !t && r.startCountdownUntil != null;
  const startLeftMs = startCountdownActive
    ? Math.max(0, r.startCountdownUntil! - now)
    : null;
  const startSec = startLeftMs == null ? null : Math.ceil(startLeftMs / 1000);
  const topSeatBottom = 4 + diameter + (denseTable ? 48 : 52);
  const potTop = inHand
    ? Math.max(topSeatBottom + 4, h * 0.24 - 8)
    : Math.max(topSeatBottom + 6, h * 0.29 - 10);
  const boardTop = inHand
    ? Math.max(
        potTop + 32,
        Math.min(middleTop - 46 - (boardW * 1.43 + 36) - 6, h * 0.35 - boardW * 0.55),
      )
    : Math.max(potTop + 36, h * 0.41 - boardW * 0.6);
  const deckX = w / 2 - boardW * 1.8;
  const deckY = boardTop - boardW * 1.6;
  const boardBottom = boardTop + boardW * 1.43 + 34;
  const leftMs =
      r.remaining ?? (r.deadline ? Math.max(0, r.deadline - now) : null),
    seconds = leftMs == null ? null : Math.ceil(leftMs / 1000);
  const deadline = r.deadline;
  const warn = active && !offline && !busy && myTurn && seconds != null && seconds > 0 && seconds <= 5;
  const feedbackRef = useRef(feedback);
  useEffect(() => {
    feedbackRef.current = feedback;
  }, [feedback]);
  const prevBoardRef = useRef({ hand: r.number, count: r.hand?.board.length ?? 0 });
  const prevSettledHand = useRef(r.hand?.street === "done" ? r.number : 0);
  const prevActionRef = useRef({ hand: r.number, seq: r.recentActions?.at(-1)?.seq ?? 0 });
  const lastManualHeroAct = useRef<{ hand: number; sound: SoundAction; at: number } | null>(null);

  // 开局发牌音效
  useEffect(() => {
    if (opening.running && active) {
      feedbackRef.current.prepare("deal");
      feedbackRef.current.play("deal", false, { haptic: false });
    }
  }, [opening.running, active]);

  // 对手行动（使用与本人不同的声线）及服务端自动替本人行动的语音音效
  useEffect(() => {
    const actions = r.recentActions ?? [];
    const latestSeq = actions.at(-1)?.seq ?? 0;
    const prev = prevActionRef.current;
    if (r.number !== prev.hand) {
      prevActionRef.current = { hand: r.number, seq: latestSeq };
    } else if (latestSeq > prev.seq) {
      prevActionRef.current = { hand: r.number, seq: latestSeq };
    } else {
      return;
    }
    if (!active || !actions.length) return;
    const fresh = r.number !== prev.hand ? actions : actions.filter((a) => a.seq > prev.seq);
    if (!fresh.length) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const heroPos = t?.pos ?? -1;
    // 只播最近两条新增动作，避免一次性补发造成声音叠音
    const queue = fresh.slice(-2);
    queue.forEach((a, idx) => {
      const sound: SoundAction = a.allIn ? "allin" : a.kind;
      const isHero = heroPos >= 0 && a.seat === heroPos;
      if (isHero) {
        const manual = lastManualHeroAct.current;
        if (manual && manual.hand === r.number && manual.sound === sound && Date.now() - manual.at < 3500) {
          lastManualHeroAct.current = null;
          return;
        }
        const fire = () => {
          feedbackRef.current.prepare(sound);
          feedbackRef.current.play(sound, false, { haptic: false });
        };
        if (idx === 0) fire();
        else timers.push(setTimeout(fire, idx * 420));
        return;
      }
      const oppPack = opponentVoicePack(audioPrefs.voice);
      const fire = () => {
        feedbackRef.current.prepare(sound, oppPack);
        feedbackRef.current.play(sound, false, { voicePack: oppPack, haptic: false });
      };
      if (idx === 0) fire();
      else timers.push(setTimeout(fire, idx * 420));
    });
    return () => timers.forEach(clearTimeout);
  }, [r.number, r.recentActions, t?.pos, active]);

  useEffect(() => {
    const cnt = board.count;
    const prev = prevBoardRef.current;
    prevBoardRef.current = { hand: r.number, count: cnt };
    if (cnt > 0 && prev.hand === r.number && cnt > prev.count && active) {
      feedbackRef.current.prepare("flip");
      feedbackRef.current.play("flip", false, { haptic: false });
    }
  }, [board.count, r.number, active]);

  const boardHint = useMemo(() => settled && t ? showdownBoardHint(t) : null, [settled, t]);
  const potAnchor = React.useId();
  const [joinedSettled] = useState(() => settled ? r.number : null);
  const winnings = useMemo(() => settled && t ? victoryAwards(t.awards) : null, [settled, t]);
  const heroWon = !!t && winnings?.has(t.pos);
  const payoutMotion = motion && active && joinedSettled !== r.number;

  useEffect(() => {
    if (settled && r.number !== prevSettledHand.current && active) {
      prevSettledHand.current = r.number;
      if (heroWon) {
        feedbackRef.current.prepare("pot");
        feedbackRef.current.play("pot");
      }
    }
  }, [settled, r.number, active, heroWon]);

  const lastStartTickRef = useRef(-1);
  useEffect(() => {
    if (!startCountdownActive || !active || startSec == null) {
      lastStartTickRef.current = -1;
      return;
    }
    if (startSec > 0 && startSec <= 3 && startSec !== lastStartTickRef.current) {
      lastStartTickRef.current = startSec;
      feedbackRef.current.prepare("tick");
      feedbackRef.current.play("tick", false, { haptic: false });
    }
  }, [startCountdownActive, active, startSec]);

  useEffect(() => {
    if (!warn || !deadline) return;
    let timer: ReturnType<typeof setTimeout>;
    let lastSec = -1;
    function pulse() {
      const remaining = deadline! - serverNow();
      if (remaining <= 0 || remaining > 5000) return;
      const sec = Math.ceil(remaining / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        feedbackRef.current.prepare("tick");
        feedbackRef.current.play("tick");
      }
      const urgent = remaining <= 3000;
      warnTurnEnding(urgent);
      timer = setTimeout(pulse, urgent ? 200 : Math.min(400, remaining - 3000));
    }
    pulse();
    return () => clearTimeout(timer);
  }, [warn, deadline]);
  const total = t?.seats.reduce((sum, s) => sum + s.total, 0) || 0;
  const reviewTop = Math.min(
    boardTop + boardW * 1.43 + 16,
    inHand ? heroTop - 52 : h - 52,
  );
  const canReview = active && r.reviewAvailable && settled && !!t;
  const showBoardReview = canReview && t.board.length + (r.runoutCards?.length ?? 0) < 5;
  const showHoleReview = canReview && !r.reviewed && t.seats.some((seat, i) => i !== t.pos && seat.hole.length < 2);
  // Each raise sets a higher street total, even when it is a short all-in.
  const raiser = t?.seats.reduce<(typeof t.seats)[number] | undefined>((latest, seat) =>
    seat.wager?.kind === "raise" && seat.round > (latest?.round ?? 0) ? seat : latest, undefined);
  const seatNet = useMemo(() => {
    if (!settled || !t) return [];
    const net = t.seats.map(seat => -seat.total);
    for (const award of t.awards) {
      for (const { seat, amount } of award.shares) net[seat] += amount;
    }
    return net;
  }, [settled, t]);
  return (
    <View
      style={{ flex: 1, minHeight: 100 }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        resize((s) =>
          s.w === width && s.h === height ? s : { w: width, h: height },
        );
      }}
    >
      {w > 0 && (
        <>
          <ClubSurface w={w} h={h} cardsTop={inHand ? heroAvatarTop + 8 : undefined} />
          {!startCountdownActive && (
            <View pointerEvents="none" style={[f.center, { top: potTop }]}>
              <View style={f.pot}>
                {total > 0 && (
                  <PotChips anchor={potAnchor} amount={total} paid={!!winnings?.size} motion={payoutMotion} />
                )}
                <Text style={f.potLabel}>底池</Text>
                <Text style={f.potNum}>{total.toLocaleString("zh-CN")}</Text>
              </View>
              {!settled && raiser?.wager && <Text style={f.latestRaise}>最近加注 +{raiser.wager.paid.toLocaleString("zh-CN")}</Text>}
            </View>
          )}
          <View
            pointerEvents="box-none"
            style={[f.center, { top: boardTop }]}
          >
            {startCountdownActive && startSec != null && (
              <View
                pointerEvents="none"
                accessibilityRole="text"
                accessibilityLabel={startSec > 0 ? `开局倒计时 ${startSec} 秒` : "即将开始"}
                style={f.startCountdown}
              >
                <Text style={f.startCountdownEyebrow}>
                  {r.gameMode === "brawl" ? "⚡ 海克斯大乱斗 · 准备开局" : "牌局即将开始"}
                </Text>
                <View
                  style={[
                    f.startCountdownRing,
                    startSec <= 3 && startSec > 0 && f.startCountdownRingUrgent,
                    startSec === 0 && f.startCountdownRingGo,
                  ]}
                >
                  <Text
                    style={[
                      f.startCountdownNum,
                      startSec <= 3 && startSec > 0 && f.startCountdownNumUrgent,
                      startSec === 0 && f.startCountdownNumGo,
                    ]}
                  >
                    {startSec > 0 ? String(startSec) : "开始"}
                  </Text>
                </View>
                <Text style={f.startCountdownSub}>
                  {startSec > 0 ? `${startSec}s 后自动发牌` : "正在发牌…"}
                </Text>
              </View>
            )}
            <View nativeID={potAnchor + "-board"} style={{ flexDirection: "row", gap: 3 }}>
              {t?.board.slice(0, board.count).map((c, i) => {
                const isRunoutCard = Boolean(
                  r.runoutReveal &&
                    r.runoutReveal.hand === r.number &&
                    i >= board.runoutFrom,
                );
                const timing = boardTiming(i);
                const fresh = r.number !== startBoard.number || i >= startBoard.count;
                const boardX = w / 2 + (i - (board.count - 1) / 2) * (boardW + 3);
                return (
                  <TableCard
                    key={r.number + "-" + i + "-" + c.rank + c.suit}
                    card={c}
                    width={boardW}
                    highlight={boardHint?.has(i)}
                    flipDurationMs={isRunoutCard ? runoutCardFlipMs(i) : 360}
                    onRevealed={i < 2 ? undefined : () => setRevealed(old =>
                      old.number === r.number && old.count >= i + 1 ? old : { number: r.number, count: i + 1 })}
                    motion={motion && active && fresh}
                    flight={{
                      dx: deckX - boardX,
                      dy: deckY - (boardTop + boardW * 0.69),
                      launch: isRunoutCard ? 0 : timing.launch,
                    }}
                    delay={isRunoutCard ? 0 : timing.flip}
                  />
                );
              })}
              {settled && t && Array.from({length:5-t.board.length}, (_,i) => {
                const card = r.runoutCards?.[i];
                const key = `${r.id}-${r.number}-runout-${i}`;
                return card
                  ? <TableCard key={key} card={card} width={boardW} motion={motion && active}/>
                  : <CardBack key={key} width={boardW}/>;
              })}
            </View>
            {onInvite && !board.settling && <Pressable accessibilityRole="button" accessibilityLabel="邀请好友"
              onPress={onInvite} style={({ pressed }) => [f.invite, (showBoardReview || showHoleReview) && { marginTop: 68 }, pressed && { opacity: 0.8 }]}>
              <Text style={f.inviteText}>邀请好友</Text>
            </Pressable>}
          </View>
          {positions.map(([px, py], i) => {
            const seat = (mine + i) % r.capacity;
            const original = t?.seats.find(p => p.reviewSeat?.seatNo === seat);
            const occupant = r.members.find((v, index) => !v.watching && (v.seatNo ?? index) === seat);
            const reviewedChair = occupant && t?.seats.find(p => p.reviewSeat?.id === occupant.id)?.reviewSeat?.seatNo;
            const previous = original?.reviewSeat;
            const departed = previous && occupant?.id !== previous.id;
            const m: Member | undefined = original && previous && departed
              ? {...previous, name:original.name, stack:original.stack, watching:true, ready:false, admin:false, leaving:false}
              : reviewedChair == null || reviewedChair === seat ? occupant : undefined;
            const idx = t?.seats.findIndex((v) => (v.id && m?.id ? v.id === m.id : v.name === m?.name)) ?? -1,
              p = t?.seats[idx],
              hero = m?.id === me.id && !departed,
              done = settled,
              acting = opening.phase === "ready" && !!p && t?.street !== "done" && idx === t?.actor;
            const showSeatCards = !dealing && active && !!p?.hole.length && (done || r.reviewed || (board.settling && !p.folded) || (r.gameMode === "brawl" && !hero));
            const revealBelow = showSeatCards && !hero;
            const reviewWidth = Math.min(37, seatW * 0.44);
            const settledShares =
              board.settling && t
                ? t.awards.reduce(
                    (sum, award) =>
                      sum +
                      (award.shares.find((share) => share.seat === idx)
                        ?.amount || 0),
                    0,
                  )
                : 0;
            const stack =
              p && !done
                ? Math.max(0, p.stack - settledShares)
                : (m?.stack ?? 0);
            const busted = !!m && !m.watching && !departed && !!m.rebuyUntil && stack === 0 && (done || !p);
            const rebuyLeft = busted ? Math.max(0, Math.min(60, Math.ceil((m.rebuyUntil! - now) / 1000))) : 0;
            const amount = p && !done && !board.settling ? p.round : 0;
            const wager = amount && !p?.folded ? p?.wager : undefined;
            const wagerLabel = wager
              ? (wager.allIn ? "全下" : wager.kind === "raise" ? "加注" : "跟注") + " +" + wager.paid.toLocaleString("zh-CN")
              : "";
            const strongWager = wager && (wager.kind === "raise" || wager.allIn);
            const recent =
              last && last.street === t?.street && last.seat === idx && !done ? last : undefined;
            const role =
              t && idx >= 0
                ? [
                    idx === t.dealer ? "庄位" : "",
                    idx === t.small ? "小盲" : "",
                    idx === t.big ? "大盲" : "",
                  ]
                    .filter(Boolean)
                    .join("·")
                : "";
            const label = m?.offlineUntil ? "离线 "+Math.max(0, Math.min(120, Math.ceil((m.offlineUntil-now)/1000)))+"s"
              : busted ? "待补码 " + rebuyLeft + "s"
              : m?.leaving
              ? "将离开"
              : p?.folded
                ? "弃牌"
                : p && stack === 0 && !done
                  ? "全下"
                  : recent
                    ? actionName(recent.kind)
                    : r.status === "waiting" && m && !m.watching && m.stack > 0
                      ? "已入座"
                      : "";
            const turnColor =
              seconds != null && seconds <= 5 ? "#ff785b" : "#f6d77c";
            const cx = px * w,
              cy = py * h;
            const allIn = p && !p.folded && !done && stack === 0;
            const reaction = m && r.reaction?.to === m.id && now-r.reaction.at < 3200 ? r.reaction.emoji : "";
            const hasHole = !!(hero && p?.hole.length);
            const left = Math.max(4, Math.min(w - seatW - 4, cx - seatW / 2));
            const seatTop = py <= 0.14
              ? 4
              : revealBelow
                ? Math.max(statusHeight + 4, Math.min(cy - diameter * 0.53 - 12, h - diameter - reviewWidth * 1.43 - 44))
                : Math.max(4, cy - diameter * 0.53 - 12);
            const seatDisplayName = m ? formatTableName(m.name, 12) : "";
            const heroClusterW = Math.max(seatW, heroW * 2 + 12);
            const heroCardsLeft = (w - (heroW * 2 + 3)) / 2;
            const prize = winnings?.get(idx);
            const victory = prize && (
              <Victory key={r.number} anchor={potAnchor} amount={prize} hero={hasHole}
                motion={payoutMotion} />
            );
            const net = seatNet[idx] ?? 0;
            const balance = (
              <Text numberOfLines={1} adjustsFontSizeToFit style={f.walletText}>
                {stack}
                {net !== 0 && <Text style={net > 0 ? f.netWin : f.netLoss}>{net > 0 ? " +" : " "}{net}</Text>}
              </Text>
            );
            // 对手筹码避开公牌区与底池区；本人筹码放在底牌左侧空档（操作区下方、不撞大乱斗右下角浮标）
            const chipLeft = hasHole
              ? Math.max(8, heroCardsLeft - 56)
              : px < 0.3
                ? left + seatW + 2
                : px > 0.7
                  ? Math.max(4, left - 46)
                  : cx + diameter * 0.68;
            const chipTop = hasHole
              ? cardsTop + 10
              : py <= 0.16
                ? seatTop + diameter * 0.52
                : py < 0.3
                  ? Math.min(boardTop - 22, seatTop + diameter + 10)
                  : py <= 0.45
                    ? Math.max(boardBottom + 4, seatTop + diameter + 20)
                    : seatTop - 18;
            return (
              <React.Fragment key={seat}>
                {m && !hasHole ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={[m.name, role, "剩余筹码 " + stack, label, wagerLabel].filter(v => v !== "").join(" ")}
                    disabled={!!departed}
                    onPress={() => onPerson(m.id)}
                    style={[
                      f.seat,
                      {
                        width: seatW,
                        left,
                        opacity: busted && !done ? 0.62 : 1,
                        top: seatTop,
                        zIndex: 2,
                      },
                    ]}
                  >
                    {m.id === mvpId ? (
                      <View pointerEvents="none" style={f.mvpBadge}>
                        <Text
                          allowFontScaling={false}
                          numberOfLines={1}
                          style={f.mvpText}
                        >
                          ★ MVP
                        </Text>
                      </View>
                    ) : null}
                    <Text style={f.nick} numberOfLines={1}>
                      {seatDisplayName}
                    </Text>
                    <View
                      style={{
                        alignItems: "center",
                        justifyContent: "center",
                        height: diameter + 3,
                        width: diameter + 3,
                        borderRadius: diameter,
                        borderWidth: acting ? 2.5 : m.id === mvpId ? 2 : 1.5,
                        borderColor: acting
                          ? turnColor
                          : m.id === mvpId
                            ? "#ffd66b"
                            : "#948675",
                        backgroundColor: "#181c24",
                      }}
                    >
                      <View style={{ opacity: done ? 1 : p?.folded || busted ? 0.58 : 1 }}>
                        <Portrait folded={done ? false : p?.folded || busted} id={m.id} choice={m.avatar} size={diameter - 2} />
                      </View>
                      {victory}
                      {acting && seconds !== null && (
                        <View style={f.clock}>
                          <Text numberOfLines={1} style={f.clockText}>{seconds}秒</Text>
                        </View>
                      )}
                      {allIn && !showSeatCards && <View style={[f.allIn, {width:diameter+4,height:diameter+4,borderRadius:diameter}]}><Text style={f.allInText}>All In</Text></View>}
                      {p && !hero && !p.folded && !done && !showSeatCards && (
                        <View style={[f.backs, px > .5 ? { right: -6 } : { left: -6 }]}>
                          {[0, 1].map(j => {
                            // The stacked backs sit on the outer bottom edge of the avatar.
                            const x = left + seatW / 2 + (px > .5 ? diameter / 2 - 8 : -diameter / 2 + 1) + j * 7;
                            const y = seatTop + (m.id === mvpId ? 18 : 0) + 15 + diameter - 8;
                            return (
                              <View key={j} style={j ? { marginLeft: -7 } : opening.clock ? undefined : { transform: [{ rotate: "-12deg" }] }}>
                                {opening.clock && t ? (
                                  <DealtBack width={14} clock={opening.clock} flight={{
                                    dx: deckX - x, dy: deckY - y, angle: j ? 0 : -12,
                                    launch: holeLaunch(t.seats.length, t.dealer, idx, j),
                                  }} />
                                ) : <CardBack width={14} />}
                              </View>
                            );
                          })}
                        </View>
                      )}
                      {idx === t?.dealer && !showSeatCards && (
                        <View pointerEvents="none" style={[f.roles, hero || px > 0.7 ? { left: -7 } : { right: -7 }]}>
                          <Text style={[f.role, f.dealer]}>D</Text>
                        </View>
                      )}
                    </View>
                    <View style={f.wallet}>
                      {!done && idx === t?.small && <Text numberOfLines={1} style={[f.blindMini, f.smallBlind]}>小盲</Text>}
                      {!done && idx === t?.big && <Text numberOfLines={1} style={[f.blindMini, f.bigBlind]}>大盲</Text>}
                      {balance}
                    </View>
                    {revealBelow && p && (
                      <View style={{ alignItems: "center", marginTop: 3 }}>
                        <View style={{ flexDirection: "row", gap: 2 }}>
                          {p.hole.map((card, j) => (
                            <TableCard
                              key={j}
                              card={card}
                              width={reviewWidth}
                              motion={false}
                            />
                          ))}
                        </View>
                      </View>
                    )}
                    {r.gameMode === "brawl" && r.brawl && <BrawlSeatTags info={r.brawl.seats[m.id]} />}
                    {!!wagerLabel ? (
                      <View style={[f.wager, strongWager && f.wagerStrong]}>
                        <Text adjustsFontSizeToFit numberOfLines={1} style={[f.wagerText, strongWager && f.wagerStrongText]}>{wagerLabel}</Text>
                      </View>
                    ) : busted ? (
                      <View style={[f.wager, f.wagerBusted]}>
                        <Text numberOfLines={1} style={f.wagerBustedText}>{label}</Text>
                      </View>
                    ) : !!label && !acting && !allIn && !showSeatCards ? (
                      <View style={[f.wager, p?.folded && f.wagerFold]}>
                        <Text numberOfLines={1} style={[f.wagerText, p?.folded && { color: "#9db4d8", fontSize: 11 }]}>{label}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                ) : !m && viewer?.watching ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"空座 " + (seat + 1) + "，点击入座"}
                    disabled={!["waiting", "playing"].includes(r.status)}
                    onPress={() => onSeat(seat)}
                    style={({ pressed }) => [
                      f.emptySeat,
                      { left: cx - 22, top: cy - 22 },
                      pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
                    ]}
                  >
                    <Text style={f.emptySeatPlus}>＋</Text>
                    <Text style={f.emptySeatSub}>入座</Text>
                  </Pressable>
                ) : null}
                {!!reaction && <Text pointerEvents="none" style={[f.reaction,{left:cx-15,top:hasHole ? heroTop-34 : cy-diameter*.5-38}]}>{reaction}</Text>}
                {hasHole && allIn && <View pointerEvents="none" style={[f.allIn,{width:heroAvatarRing,height:heroAvatarRing,borderRadius:heroAvatarRing/2,left:w/2-heroAvatarRing/2,top:heroAvatarTop}]}><Text style={f.allInText}>All In</Text></View>}
                {!!amount && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: chipLeft,
                      top: chipTop,
                      zIndex: 3,
                    }}
                  >
                    <Chips amount={amount} />
                  </View>
                )}
                {hasHole && (
                  <View style={{ position:"absolute",alignItems:"center",
                      width:heroClusterW,left:(w-heroClusterW)/2,top:heroTop,zIndex:3 }}>
                    <View style={{ height: 19, marginBottom: 2, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: 4 }}>
                      {opening.phase === "ready" && !!heroLabel && (
                        <Text numberOfLines={1} adjustsFontSizeToFit style={f.handRank}>
                          {heroLabel}
                        </Text>
                      )}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="我的头像与资料"
                      onPress={() => onPerson(me.id)}
                      style={{
                        alignItems: "center",
                        justifyContent: "center",
                        width: heroAvatarRing,
                        height: heroAvatarRing,
                        borderRadius: heroAvatarRing,
                        borderWidth: acting ? 2.5 : me.id === mvpId ? 2 : 1.5,
                        borderColor: acting
                          ? turnColor
                          : me.id === mvpId
                            ? "#ffd66b"
                            : "rgba(210, 230, 255, 0.62)",
                        backgroundColor: "#181c24",
                        marginBottom: 4,
                      }}
                    >
                      <View style={{ opacity: done ? 1 : p.folded || busted ? 0.58 : 1 }}>
                        <Portrait id={me.id} choice={m?.avatar} folded={done ? false : p.folded || busted} size={heroAvatarSize} />
                      </View>
                      {victory}
                      {idx === t?.dealer && (
                        <View pointerEvents="none" style={[f.roles, { left: -7, top: -3 }]}>
                          <Text style={[f.role, f.dealer]}>D</Text>
                        </View>
                      )}
                    </Pressable>
                    <View style={{flexDirection:"row",gap:3,minHeight:heroW*1.38}}>
                      {p.hole.map((card,j) => {
                        if (opening.clock && t) {
                          const x = w / 2 + (j - 0.5) * (heroW + 3);
                          return <DealtBack key={j} width={heroW} clock={opening.clock} flight={{
                            dx: deckX - x, dy: deckY - (cardsTop + 2 + heroW * 0.715),
                            launch: holeLaunch(t.seats.length, t.dealer, idx, j),
                          }} />;
                        }
                        const marked = !done && !!((r.showMask ?? 0) & (1 << j));
                        return <Pressable key={r.number + "-" + j} accessibilityRole="button"
                          accessibilityLabel={`第${j+1}张底牌，${marked ? "已选局末亮牌" : "点选局末亮牌"}`}
                          accessibilityState={{selected:marked}} disabled={opening.phase !== "ready" || busy || offline || t?.street === "done"}
                          onPress={() => void run("showCard",{room:r.id,number:r.number,index:j,enabled:!marked})}>
                          {active ? <TableCard card={card} folded={done ? false : p.folded} width={heroW} motion={opening.phase === "revealing"} delay={j * holeStaggerMs} flipDurationMs={holeFlipMs}
                            onRevealed={j === p.hole.length-1 && opening.phase === "revealing" ? opening.finishReveal : undefined} /> : <CardBack width={heroW}/>}
                          {marked && <View pointerEvents="none" style={f.eye}><View style={f.pupil}/></View>}
                        </Pressable>;
                      })}
                    </View>
                    <Pressable accessibilityLabel="我的玩家资料" accessibilityRole="button" onPress={()=>onPerson(me.id)} style={{alignItems:"center",marginTop:2}}>
                      <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
                        {me.id === mvpId && (
                          <View style={f.mvpInline}>
                            <Text allowFontScaling={false} style={f.mvpText}>★ MVP</Text>
                          </View>
                        )}
                        <Text numberOfLines={1} style={f.nick}>{[role, label].filter(Boolean).join(" · ") || seatDisplayName}</Text>
                      </View>
                      {balance}
                      {r.gameMode === "brawl" && r.brawl && <BrawlSeatTags info={r.brawl.seats[me.id]} />}
                    </Pressable>
                  </View>
                )}
              </React.Fragment>
            );
          })}
          {!settled && (
            <>
              <PotSweep room={r} mine={mine} positions={positions} w={w} h={h} motion={motion && active} />
              <ClubEffects room={r} mine={mine} positions={positions} w={w} h={h} enabled={motion && active} />
            </>
          )}
          {r.gameMode === "brawl" && r.brawl && <BrawlOverlay room={r} me={me} now={now} />}
          {(showBoardReview || showHoleReview) && (
            <View pointerEvents="box-none" style={[f.center, f.reviewActions, {top: reviewTop, left: seatW + 6, right: seatW + 6}]}>
              {showBoardReview && <Pressable accessibilityRole="button" accessibilityLabel="看剩余公共牌 · 1 金豆" disabled={busy || offline}
                onPress={()=>void run("historyRunout",{room:r.id,hand:r.id+"-"+r.number})} style={f.reviewKey}>
                <ButtonSurface />
                <Text style={f.reviewKeyText}>看剩余公共牌{"\n"}1 金豆</Text>
              </Pressable>}
              {showHoleReview && <Pressable accessibilityRole="button" accessibilityLabel="看全桌手牌 · 1 金豆" disabled={busy || offline}
                onPress={()=>void run("reviewTable",{room:r.id,number:r.number})} style={[f.reviewKey,f.reviewHoleKey]}>
                <ButtonSurface tone="gold" />
                <Text style={f.reviewKeyText}>看全桌手牌{"\n"}1 金豆</Text>
              </Pressable>}
            </View>
          )}
          {active && !offline && opening.phase === "ready" && t && (myTurn || isNextToAct(t)) &&
            <ActionDock key={[me.id,r.id,r.number,t.street,t.pos].join("/")} room={r}
              feedback={feedback} width={w} height={h} cardsTop={actionAnchorTop} seconds={seconds}
              onHeroAct={(sound) => { lastManualHeroAct.current = { hand: r.number, sound, at: Date.now() }; }}
              canLock={!viewer?.leaving && !viewer?.standAfter && !viewer?.watching && !viewer?.offlineUntil} />}
        </>
      )}
    </View>
  );
}
const f = StyleSheet.create({
  handRank: { color: "#ffe09d", fontSize: 13, lineHeight: 17, fontWeight: "800" },
  center: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 5,
  },
  reviewActions: {flexDirection:"row",justifyContent:"center",gap:6,zIndex:8},
  reviewKey: {minHeight:46,flexShrink:1,minWidth:0,paddingHorizontal:6,justifyContent:"center",alignItems:"center",backgroundColor:"#132445",borderRadius:12,borderWidth:1,borderColor:"rgba(176,206,255,0.22)"},
  reviewHoleKey: {backgroundColor:"#7d580d",borderColor:"rgba(245,207,116,0.4)"},
  reviewKeyText: {color:"#fff6e5",fontSize:13,fontWeight:"700",textAlign:"center"},
  invite: {
    minHeight: 46, paddingHorizontal: 22, justifyContent: "center",
    backgroundColor: "#f3c65f", borderRadius: 12,
  },
  inviteText: { color: "#272217", fontSize: 15.5, fontWeight: "800" },
  pot: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(9, 18, 38, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(245, 207, 116, 0.36)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  latestRaise: { fontSize: 12, fontWeight: "700", color: "#ffe08a", fontVariant: ["tabular-nums"] },
  potLabel: { fontSize: 11, color: "#c2d6f4", fontWeight: "700" },
  potNum: {
    color: "#ffd66b",
    fontWeight: "800",
    fontSize: 17,
    fontVariant: ["tabular-nums"],
  },
  stage: {
    fontSize: 10.5,
    color: "rgba(235, 244, 255, 0.74)",
  },
  adviceNote: {
    fontSize: 10,
    color: "rgba(205, 220, 245, 0.56)",
    marginTop: -2,
  },
  seat: { position: "absolute", alignItems: "center" },
  nick: {
    maxWidth: "100%",
    fontSize: 11,
    color: "#f4f8ff",
    fontWeight: "700",
    textShadowColor: "#08142b",
    textShadowRadius: 4,
    lineHeight: 15,
  },
  wager: {
    maxWidth: "100%", marginTop: 3, paddingHorizontal: 6, paddingVertical: 1.5,
    borderRadius: 6, backgroundColor: "rgba(14, 28, 56, 0.9)",
    borderWidth: 1, borderColor: "rgba(180, 208, 255, 0.25)",
  },
  wagerFold: { backgroundColor: "rgba(24, 38, 64, 0.65)", borderColor: "transparent" },
  wagerBusted: { backgroundColor: "rgba(56, 30, 34, 0.92)", borderColor: "rgba(255, 132, 124, 0.55)" },
  wagerBustedText: { color: "#ffd2ce", fontSize: 11, lineHeight: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  wagerStrong: { backgroundColor: "#f0ad2e", borderColor: "#ffd67c" },
  wagerText: { color: "#e6f0ff", fontSize: 12, lineHeight: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  wagerStrongText: { color: "#2b1903", fontWeight: "900" },
  wallet: {
    marginTop: -6,
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: "rgba(190, 215, 255, 0.35)",
    borderRadius: 11,
    backgroundColor: "rgba(10, 20, 42, 0.92)",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    minWidth: 50,
    justifyContent: "center",
  },
  blindMini: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "800",
    paddingHorizontal: 4,
    paddingVertical: 0.5,
    borderRadius: 4,
    overflow: "hidden",
    color: "#ffffff",
    flexShrink: 0,
  },
  walletText: {
    flexShrink: 1,
    color: "#fff6db",
    fontSize: 11.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  tag: {
    position: "absolute",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 5,
    top: "43%",
  },
  tagText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  clock: {
    position: "absolute",
    minWidth: 32,
    alignItems: "center",
    bottom: 0,
    backgroundColor: "rgba(15, 29, 54, 0.92)",
    borderRadius: 12,
    paddingHorizontal: 5,
  },
  clockText: { color: "#fff2c6", fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  mvpBadge: {
    marginBottom: 2,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: "#3a2404",
    borderWidth: 1,
    borderColor: "#ffd66b",
    shadowColor: "#ffd66b",
    shadowOpacity: 0.45,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    alignSelf: "center",
  },
  mvpInline: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: "#3a2404",
    borderWidth: 1,
    borderColor: "#ffd66b",
  },
  mvpText: {
    color: "#ffd66b",
    fontSize: 8.5,
    lineHeight: 11,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  eye:{position:"absolute",top:2,right:2,width:18,height:12,borderRadius:8,borderWidth:1.5,borderColor:"#624919",backgroundColor:"#ffe095",alignItems:"center",justifyContent:"center"},
  pupil:{width:6,height:6,borderRadius:3,backgroundColor:"#362b18"},
  reaction: {position:"absolute",fontSize:26,zIndex:5},
  allIn: {position:"absolute",borderWidth:2,borderColor:"#ff5e4d",backgroundColor:"#73120b",alignItems:"center",justifyContent:"center",shadowColor:"#ff4422",shadowOpacity:0.45,shadowRadius:10,shadowOffset:{width:0,height:0}},
  allInText: {color:"#ffe8d6",fontSize:13,fontWeight:"900",fontStyle:"italic"},
  roles: { position: "absolute", top: -2, alignItems: "center", gap: 1 },
  role: {
    overflow: "hidden", borderWidth: 1.5, borderColor: "#17201b",
    textAlign: "center", fontSize: 12, lineHeight: 18, fontWeight: "900",
    paddingHorizontal: 4, borderRadius: 6, color: "#101814",
  },
  dealer: { width: 20, height: 20, lineHeight: 17, borderRadius: 10, backgroundColor: "#ffd66b" },
  smallBlind: { backgroundColor: "#2563eb" },
  bigBlind: { backgroundColor: "#d97706" },
  backs: { position: "absolute", bottom: -1, flexDirection: "row" },
  chips: { flexDirection: "row", alignItems: "center", gap: 4 },
  chipValue: {
    color: "#fff2c2",
    fontSize: 11,
    fontWeight: "700",
    textShadowColor: "#00182c",
    textShadowRadius: 2,
  },
  emptySeat: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(18, 36, 70, 0.86)",
    borderColor: "rgba(163, 198, 255, 0.55)",
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  emptySeatPlus: { color: "#dbeafe", fontSize: 17, lineHeight: 18, fontWeight: "800" },
  emptySeatSub: { color: "#93c5fd", fontSize: 9, lineHeight: 11, fontWeight: "700" },
  netWin: { color: "#f6d784", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  netLoss: { color: "#ffb3a6", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  startCountdown: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginBottom: 4,
    borderRadius: 18,
    backgroundColor: "rgba(9, 20, 44, 0.88)",
    borderWidth: 1.5,
    borderColor: "rgba(245, 207, 116, 0.55)",
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  startCountdownEyebrow: {
    color: "#dbeafe",
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  startCountdownRing: {
    minWidth: 56,
    height: 56,
    paddingHorizontal: 10,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(24, 52, 102, 0.92)",
    borderWidth: 2,
    borderColor: "#ffd66b",
  },
  startCountdownRingUrgent: {
    backgroundColor: "rgba(116, 28, 22, 0.92)",
    borderColor: "#ff7a66",
  },
  startCountdownRingGo: {
    backgroundColor: "rgba(18, 92, 62, 0.94)",
    borderColor: "#5ef2a8",
  },
  startCountdownNum: {
    color: "#ffe49e",
    fontSize: 26,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  startCountdownNumUrgent: {
    color: "#ffb4a2",
    fontSize: 28,
  },
  startCountdownNumGo: {
    color: "#d8ffeb",
    fontSize: 19,
  },
  startCountdownSub: {
    color: "#ffe08a",
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
