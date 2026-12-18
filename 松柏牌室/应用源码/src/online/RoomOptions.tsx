import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./HapticPressable";
import { club, palette, useTableTheme } from "./TableTheme";

export function CompactOptions({
  label,
  value,
  values,
  format,
  change,
}: {
  label: string;
  value: number;
  values: number[];
  format: (n: number) => string;
  change: (n: number) => void;
}) {
  const dark = useTableTheme();
  return (
    <View style={s.row}>
      <Text style={[s.label, dark && { color: club.dim }]}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[
          s.segWrap,
          dark && { backgroundColor: club.surface, borderColor: club.line },
        ]}
      >
        {values.map((n) => {
          const active = n === value;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={label + "：" + format(n)}
              accessibilityState={{ checked: active }}
              onPress={() => change(n)}
              style={[
                s.option,
                active && s.active,
                dark && active && { backgroundColor: club.raised },
              ]}
            >
              <Text
                style={[
                  s.text,
                  active && s.activeText,
                  dark && { color: active ? club.gold : club.dim },
                ]}
              >
                {format(n)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 步进器控件：彻底消灭数字选项（机器人/座位/开局人数）在窄屏下的折行孤岛 */
export function StepperOption({
  label,
  value,
  min,
  max,
  format,
  change,
  step = 1,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  format?: (n: number) => string;
  change: (n: number) => void;
  step?: number;
}) {
  const dark = useTableTheme();
  const canDec = value - step >= min;
  const canInc = value + step <= max;
  const text = format ? format(value) : String(value);
  return (
    <View style={s.row}>
      <Text style={[s.label, dark && { color: club.dim }]}>{label}</Text>
      <View
        style={[
          s.stepper,
          dark && { backgroundColor: club.surface, borderColor: club.line },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`减少${label}`}
          accessibilityState={{ disabled: !canDec }}
          disabled={!canDec}
          onPress={() => canDec && change(value - step)}
          style={({ pressed }) => [
            s.stepBtn,
            dark && { backgroundColor: club.inset },
            (!canDec || pressed) && { opacity: 0.4 },
          ]}
        >
          <Text style={[s.stepBtnText, dark && { color: club.text }]}>−</Text>
        </Pressable>
        <Text
          accessibilityLiveRegion="polite"
          style={[s.stepVal, dark && { color: club.text }]}
        >
          {text}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`增加${label}`}
          accessibilityState={{ disabled: !canInc }}
          disabled={!canInc}
          onPress={() => canInc && change(value + step)}
          style={({ pressed }) => [
            s.stepBtn,
            dark && { backgroundColor: club.inset },
            (!canInc || pressed) && { opacity: 0.4 },
          ]}
        >
          <Text style={[s.stepBtnText, dark && { color: club.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 44,
  },
  label: {
    fontSize: 13.5,
    fontWeight: "600",
    color: palette.ink,
    flexShrink: 0,
  },
  segWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    backgroundColor: palette.subtle,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  option: {
    minWidth: 44,
    minHeight: 32,
    paddingHorizontal: 9,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  active: {
    backgroundColor: palette.surface,
    shadowColor: "#121c2d",
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  text: { fontSize: 12.5, fontWeight: "600", color: palette.inkMuted },
  activeText: { color: palette.brand, fontWeight: "800" },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: palette.lineStrong,
    borderRadius: 10,
    backgroundColor: palette.canvas,
    overflow: "hidden",
  },
  stepBtn: {
    width: 38,
    height: 36,
    backgroundColor: palette.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: "700",
    color: palette.ink,
    lineHeight: 20,
  },
  stepVal: {
    minWidth: 58,
    textAlign: "center",
    fontSize: 13.5,
    fontWeight: "800",
    color: palette.ink,
    fontVariant: ["tabular-nums"],
  },
});
