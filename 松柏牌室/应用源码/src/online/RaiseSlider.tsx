import { useCallback, useRef, useState } from "react";
import { sliderTarget } from "../poker/betPresets";
import { raiseSliderImpact } from "./useActionFeedback";
import { StyleSheet, Text, View } from "react-native";
import ButtonSurface from "./ButtonSurface";
import { ChipStack } from "./ChipVisual";
import RaiseSliderSurface, { type SliderOrigin, type SliderPoint } from "./RaiseSliderSurface";
import {
  SLIDER_HALF_WIDTH,
  evaluateSliderPoint,
  type SliderPhase,
} from "./raiseSliderLogic";

const halfWidth = SLIDER_HALF_WIDTH;
const endPadding = 14;
const tickIntervalMs = 75;

export default function RaiseSlider({ min, max, pot, disabled, top, size, commit, onActive }: {
  min: number;
  max: number;
  pot: number;
  disabled: boolean;
  top: number;
  size: number;
  commit: (amount: number) => void;
  onActive: (active: boolean) => void;
}) {
  const origin = useRef<SliderOrigin | null>(null);
  const lastPreview = useRef<number | null>(null);
  const hasSlidUp = useRef(false);
  const lastPulse = useRef({ amount: -1, time: 0 });
  const [touch, setTouch] = useState<SliderOrigin | null>(null);
  const [phase, setPhase] = useState<SliderPhase>("armed");
  const [progress, setProgress] = useState<number | null>(null);

  function travelFrom(start: SliderOrigin) {
    return Math.max(40, Math.min(200, top + start.y - endPadding));
  }

  const travel = touch ? travelFrom(touch) : 0;

  function amountAt(position: number) {
    return sliderTarget(min, max, pot, position);
  }

  const amount = phase === "active" && progress !== null ? amountAt(progress) : null;
  const isAllIn = amount !== null && amount === max;
  const ratioLabel =
    amount == null || isAllIn || pot <= 0
      ? ""
      : `${(amount / pot).toFixed(amount / pot >= 2 ? 0 : 1)}×底池`;

  function evaluatePoint(point: SliderPoint): { phase: SliderPhase; progress: number | null } {
    const start = origin.current;
    if (!start) return { phase: "cancelled", progress: null };
    const result = evaluateSliderPoint(start, point, travelFrom(start), hasSlidUp.current, lastPreview.current);
    hasSlidUp.current = result.slidUp;
    return { phase: result.phase, progress: result.progress };
  }

  const clear = useCallback(() => {
    origin.current = null;
    lastPreview.current = null;
    hasSlidUp.current = false;
    setTouch(null);
    setPhase("armed");
    setProgress(null);
    onActive(false);
  }, [onActive]);

  return (
    <>
      {touch && (
        <View pointerEvents="none" style={styles.preview}>
          <View
            style={[
              styles.amountPanel,
              isAllIn && styles.allInPanel,
              phase === "cancelled" && styles.cancelPanel,
              phase === "armed" && styles.armedPanel,
            ]}
          >
            {phase === "armed" ? (
              <View style={styles.armedWrap}>
                <Text style={styles.armedTitle}>向上滑动选择加注</Text>
                <Text style={styles.armedSub}>滑到顶端即全下 · 左右滑或松手取消</Text>
              </View>
            ) : phase === "cancelled" || amount === null ? (
              <View style={styles.armedWrap}>
                <Text style={styles.cancelText}>松手取消加注</Text>
                <Text style={styles.cancelSub}>向上滑回轨道可继续调整</Text>
              </View>
            ) : isAllIn ? (
              <View style={styles.allInWrap}>
                <View style={styles.allInBadge}>
                  <Text style={styles.allInBadgeText}>ALL IN · 全部筹码</Text>
                </View>
                <View style={styles.previewRow}>
                  <ChipStack amount={amount} size={26} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      styles.amount,
                      styles.allInAmount,
                      { fontSize: Math.min(34, 240 / Math.max(1, String(amount).length) / 0.65) },
                    ]}
                  >
                    {amount.toLocaleString("zh-CN")}
                  </Text>
                </View>
                <Text style={styles.allInHint}>松手确认全下 · 左右滑或滑回底部取消</Text>
              </View>
            ) : (
              <View style={styles.previewRow}>
                <ChipStack amount={amount} size={26} />
                <View style={styles.previewDigits}>
                  <View style={styles.previewHead}>
                    <Text style={styles.amountLabel}>加注至</Text>
                    {!!ratioLabel && <Text style={styles.ratioPill}>{ratioLabel}</Text>}
                  </View>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      styles.amount,
                      { fontSize: Math.min(32, 260 / Math.max(1, String(amount).length) / 0.65) },
                    ]}
                  >
                    {amount.toLocaleString("zh-CN")}
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>
      )}
      <View
        style={[
          styles.button,
          { top, width: size, height: size, borderRadius: 14, opacity: disabled ? 0.45 : 1 },
        ]}
      >
        <ButtonSurface tone={min === max || isAllIn ? "red" : "gold"} radius={14} />
        <View pointerEvents="none" style={{ width: "100%", alignItems: "center", gap: 1 }}>
          <Text style={[styles.label, !(min === max || isAllIn) && { color: "#2b1903" }]}>
            {min === max || isAllIn ? "全下" : "加注"}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.hint, !(min === max || isAllIn) && { color: "#523206" }]}
          >
            {isAllIn ? "松手确认" : min === max ? "上滑全下" : "按住上滑"}
          </Text>
        </View>
        {touch && (
          <View
            pointerEvents="none"
            style={[
              styles.track,
              {
                left: touch.x - halfWidth,
                top: touch.y - travel - endPadding,
                height: travel + endPadding * 2,
                width: halfWidth * 2,
                borderColor:
                  phase === "cancelled"
                    ? "#ff7968"
                    : isAllIn
                      ? "#ff5e4d"
                      : phase === "active"
                        ? "#ffd66b"
                        : "rgba(190, 215, 255, 0.42)",
              },
            ]}
          >
            {/* 顶端 ALL IN 标尺提示 */}
            <View style={[styles.topCap, isAllIn && styles.topCapActive]}>
              <Text style={[styles.topCapText, isAllIn && styles.topCapTextActive]}>
                ALL IN
              </Text>
            </View>
            <View style={[styles.rail, { height: travel }]} />
            {phase === "active" && progress !== null ? (
              <>
                <View
                  style={[
                    styles.railFill,
                    {
                      height: Math.max(4, progress * travel),
                      backgroundColor: isAllIn ? "#ff5e4d" : "#ffd66b",
                    },
                  ]}
                />
                <View
                  style={[
                    styles.thumbChip,
                    isAllIn && styles.thumbChipAllIn,
                    { bottom: endPadding - 11 + progress * travel },
                  ]}
                >
                  <View style={[styles.thumbChipInner, isAllIn && { borderColor: "#ffd6c9" }]} />
                </View>
              </>
            ) : (
              <View style={[styles.thumbChip, styles.thumbChipIdle, { bottom: endPadding - 11 }]}>
                <View style={styles.thumbChipInner} />
              </View>
            )}
          </View>
        )}
        <RaiseSliderSurface
          label="按住上滑加注，滑到顶端全下，左右滑或滑回起点取消"
          disabled={disabled}
          range={{ min, max, now: amount ?? min }}
          begin={(start) => {
            if (disabled) return;
            origin.current = start;
            lastPreview.current = null;
            hasSlidUp.current = false;
            setTouch(start);
            setPhase("armed");
            setProgress(null);
            lastPulse.current = { amount: -1, time: performance.now() };
            raiseSliderImpact(false);
            onActive(true);
          }}
          move={(point) => {
            const next = evaluatePoint(point);
            lastPreview.current = next.progress;
            setPhase(next.phase);
            setProgress(next.progress);
            if (disabled || next.phase !== "active" || next.progress === null) return;
            const value = amountAt(next.progress);
            const now = performance.now();
            if (
              value !== lastPulse.current.amount &&
              (value === max || now - lastPulse.current.time >= tickIntervalMs)
            ) {
              raiseSliderImpact(value === max);
              lastPulse.current = { amount: value, time: now };
            }
          }}
          release={(point) => {
            const finalState = evaluatePoint(point);
            clear();
            if (!disabled && finalState.phase === "active" && finalState.progress !== null) {
              commit(amountAt(finalState.progress));
            }
          }}
          cancel={clear}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#172c52",
    zIndex: 2,
  },
  track: {
    position: "absolute",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: endPadding,
    backgroundColor: "rgba(17, 33, 63, 0.96)",
  },
  topCap: {
    position: "absolute",
    top: -12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#243b66",
    borderWidth: 1,
    borderColor: "rgba(255, 214, 107, 0.35)",
  },
  topCapActive: {
    backgroundColor: "#e03131",
    borderColor: "#ffd6c9",
  },
  topCapText: {
    fontSize: 9.5,
    fontWeight: "900",
    color: "#c8d9f5",
    letterSpacing: 0.6,
  },
  topCapTextActive: {
    color: "#ffffff",
  },
  rail: {
    position: "absolute",
    bottom: endPadding,
    width: 6,
    borderRadius: 3,
    backgroundColor: "#2d4570",
  },
  railFill: {
    position: "absolute",
    bottom: endPadding,
    width: 6,
    borderRadius: 3,
  },
  thumbChip: {
    position: "absolute",
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#f59e0b",
    borderWidth: 2,
    borderColor: "#fff4cc",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#ffd66b",
    shadowOpacity: 0.55,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  thumbChipIdle: {
    backgroundColor: "#3b5998",
    borderColor: "#c9dcff",
    shadowOpacity: 0.2,
  },
  thumbChipAllIn: {
    backgroundColor: "#e03131",
    borderColor: "#ffd6c9",
    shadowColor: "#ff5e4d",
    shadowOpacity: 0.85,
    shadowRadius: 10,
  },
  thumbChipInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#fff4cc",
  },
  preview: {
    position: "absolute",
    top: "14%",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 3,
  },
  amountPanel: {
    minWidth: 184,
    maxWidth: "88%",
    minHeight: 74,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#ffd66b",
    backgroundColor: "rgba(13, 30, 61, 0.96)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#061024",
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  armedPanel: {
    borderColor: "rgba(180, 210, 255, 0.5)",
  },
  armedWrap: {
    alignItems: "center",
    gap: 4,
  },
  armedTitle: {
    color: "#e6f0ff",
    fontSize: 16,
    fontWeight: "800",
  },
  armedSub: {
    color: "#9db4d8",
    fontSize: 11.5,
    fontWeight: "600",
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    maxWidth: "100%",
  },
  previewDigits: {
    alignItems: "flex-start",
    flexShrink: 1,
    minWidth: 0,
  },
  previewHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  ratioPill: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#2b1903",
    backgroundColor: "#ffd66b",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    overflow: "hidden",
  },
  amountLabel: {
    color: "#fce3a7",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
  },
  amount: {
    color: "#fff7e0",
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  allInPanel: {
    borderWidth: 2,
    borderColor: "#ff5e4d",
    backgroundColor: "rgba(74, 15, 12, 0.97)",
    shadowColor: "#ff4422",
    shadowOpacity: 0.55,
    shadowRadius: 20,
  },
  allInWrap: {
    alignItems: "center",
    gap: 6,
  },
  allInBadge: {
    backgroundColor: "#e03131",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#ffd6c9",
  },
  allInBadgeText: {
    color: "#ffffff",
    fontSize: 11.5,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  allInAmount: {
    color: "#ffe39f",
  },
  allInHint: {
    color: "#ffc9bf",
    fontSize: 11,
    fontWeight: "700",
  },
  hint: {
    color: "#f3c65f",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "600",
  },
  cancelPanel: {
    borderColor: "#ff7968",
    backgroundColor: "rgba(42, 20, 26, 0.96)",
  },
  cancelText: {
    color: "#ffb9a9",
    fontSize: 19,
    fontWeight: "800",
  },
  cancelSub: {
    color: "#d4a6a0",
    fontSize: 11,
    fontWeight: "600",
  },
  label: {
    color: "#fff5df",
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
  },
});
