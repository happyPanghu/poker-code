/// <reference types="expo/types" />
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import type { SliderPoint, SliderSurfaceProps } from "./RaiseSliderSurface";
import "./RaiseSlider.web.css";

export default function RaiseSliderSurface({ disabled, label, range, begin, move, release, cancel }: SliderSurfaceProps) {
  const gesture = useRef<(SliderPoint & { pointerId: number; touchId?: number }) | null>(null);
  const abort = useCallback(() => {
    if (!gesture.current) return;
    gesture.current = null;
    cancel();
  }, [cancel]);
  function update(point: SliderPoint) {
    // Browsers may deliver either stream, or both for the same movement.
    const current = gesture.current;
    if (!current || (current.pageX === point.pageX && current.pageY === point.pageY)) return;
    current.pageX = point.pageX;
    current.pageY = point.pageY;
    move(point);
  }

  function finish(point: SliderPoint) {
    if (!gesture.current) return;
    gesture.current = null;
    release(point);
  }

  // Keep tracking outside the button even when the browser cannot capture the pointer.
  const track = useEffectEvent((event: PointerEvent) => {
    if (gesture.current?.pointerId !== event.pointerId) return;
    if (event.type === "pointerup") {
      finish(event);
    } else if (event.type === "pointercancel" || (event.pointerType === "mouse" && !event.buttons)) {
      abort();
    } else {
      update(event);
    }
  });
  useEffect(() => {
    const onVisibility = () => { if (document.hidden) abort(); };
    const onPointer = (event: PointerEvent) => track(event);
    window.addEventListener("pointermove", onPointer, true);
    window.addEventListener("pointerup", onPointer, true);
    window.addEventListener("pointercancel", onPointer, true);
    window.addEventListener("blur", abort);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointermove", onPointer, true);
      window.removeEventListener("pointerup", onPointer, true);
      window.removeEventListener("pointercancel", onPointer, true);
      window.removeEventListener("blur", abort);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [abort]);

  return (
    <div className="raise-slider-touch" role="slider" aria-label={label} aria-disabled={disabled}
      aria-orientation="vertical" aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={range.now}
      draggable={false}
      onContextMenu={event => event.preventDefault()}
      onDragStart={event => event.preventDefault()}
      onClick={event => { event.preventDefault(); event.stopPropagation(); }}
      onPointerDown={event => {
        if (disabled || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        abort();
        const target = event.currentTarget;
        const rect = target.getBoundingClientRect();
        try {
          target.setPointerCapture(event.pointerId);
        } catch {
          // Window listeners still receive the gesture inside the page.
        }
        gesture.current = { pointerId: event.pointerId, pageX: event.pageX, pageY: event.pageY };
        begin({ pageX: event.pageX, pageY: event.pageY, x: event.clientX - rect.left, y: event.clientY - rect.top });
      }}
      // A touch keeps its original target outside the button, even after capture
      // is lost. The first valid end consumes both streams, including touch ID 0.
      onTouchStart={event => {
        if (gesture.current && event.touches.length === 1) {
          gesture.current.touchId = event.touches[0].identifier;
        }
      }}
      onTouchMove={event => {
        const finger = Array.from(event.changedTouches).find(t => t.identifier === gesture.current?.touchId);
        if (finger) update(finger);
      }}
      onTouchEnd={event => {
        const finger = Array.from(event.changedTouches).find(t => t.identifier === gesture.current?.touchId);
        if (finger) finish(finger);
      }}
      onTouchCancel={abort}
      onLostPointerCapture={event => {
        if (gesture.current?.pointerId === event.pointerId && gesture.current.touchId == null) abort();
      }}
    />
  );
}
