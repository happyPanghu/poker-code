import { useRef } from "react";
import { StyleSheet, View, type GestureResponderEvent, type NativeTouchEvent } from "react-native";

export type SliderPoint = { pageX: number; pageY: number };
export type SliderOrigin = SliderPoint & { x: number; y: number };
export type SliderSurfaceProps = {
  disabled: boolean;
  label: string;
  range: { min: number; max: number; now: number };
  begin: (origin: SliderOrigin) => void;
  move: (point: SliderPoint) => void;
  release: (point: SliderPoint) => void;
  cancel: () => void;
};

export default function RaiseSliderSurface({ disabled, label, range, begin, move, release, cancel }: SliderSurfaceProps) {
  const finger = useRef<NativeTouchEvent["identifier"] | null>(null);

  function abort() {
    if (finger.current === null) return;
    finger.current = null;
    cancel();
  }

  // The original finger may lift before RN releases the responder (multi-touch).
  // Consume that finger's end once, never another finger's release coordinates.
  function end({ nativeEvent }: GestureResponderEvent) {
    if (finger.current === null) return;
    const point = nativeEvent.changedTouches.find(t => t.identifier === finger.current);
    if (point) {
      finger.current = null;
      release(point);
    } else if (!nativeEvent.touches.some(t => t.identifier === finger.current)) {
      abort();
    }
  }

  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityState={{ disabled }} accessibilityValue={range} style={StyleSheet.absoluteFill}
      onStartShouldSetResponder={() => !disabled}
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent }) => {
        if (disabled) return;
        finger.current = nativeEvent.identifier;
        begin({
          pageX: nativeEvent.pageX, pageY: nativeEvent.pageY,
          x: nativeEvent.locationX, y: nativeEvent.locationY,
        });
      }}
      onResponderMove={({ nativeEvent }) => {
        const point = nativeEvent.touches.find(t => t.identifier === finger.current);
        if (point) move(point);
      }}
      onTouchEnd={end}
      onResponderRelease={end}
      onTouchCancel={abort}
      onResponderTerminate={abort}
    />
  );
}
