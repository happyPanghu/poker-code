/** Keep the game canvas stable while Safari moves its visual viewport for an input. */
export function installAppViewport(win: Window, doc: Document) {
  const root = doc.documentElement;
  const viewport = win.visualViewport;
  let locked = { w: 0, h: 0 };
  let keyboardSession = false;
  let frame = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function editing() {
    const el = doc.activeElement as HTMLElement | null;
    if (!el) return false;
    if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
    return el.tagName === "INPUT" && !["range", "button", "submit", "checkbox", "radio", "file", "color"].includes((el as HTMLInputElement).type);
  }

  function restoreScroll() {
    // Safari can leave the layout viewport panned after Done or an input is unmounted.
    if (win.scrollX || win.scrollY || viewport?.offsetTop) win.scrollTo(0, 0);
    doc.documentElement.scrollTop = 0;
    if (doc.body) doc.body.scrollTop = 0;
  }

  function update(force = false) {
    const focused = editing();
    const scale = viewport?.scale ?? 1;
    if (Math.abs(scale - 1) > 0.01) return; // Preserve intentional pinch zoom.
    const w = Math.max(280, Math.floor(root.clientWidth || win.innerWidth));
    const visibleH = Math.floor(viewport?.height ?? win.innerHeight);
    if (focused) keyboardSession = true;
    const closing = keyboardSession && !focused && visibleH < locked.h - 120;
    // Keyboard height must never be used to infer a device rotation.
    if (!locked.w || (!focused && !closing && (force || Math.abs(w - locked.w) > 40))) {
      locked = { w, h: Math.max(1, Math.min(win.innerHeight, visibleH)) };
      root.style.setProperty("--app-width", locked.w + "px");
      root.style.setProperty("--app-height", locked.h + "px");
    }
    if (!focused && !closing) keyboardSession = false;
    const bottom = visibleH + (viewport?.offsetTop ?? 0);
    const inset = keyboardSession ? Math.max(0, locked.h - bottom) : 0;
    root.style.setProperty("--kb-inset", inset + "px");
    root.style.setProperty("--app-visible-height", Math.min(locked.h, visibleH) + "px");
    root.classList.toggle("app-keyboard-open", keyboardSession && inset > 0);
    if (!focused) restoreScroll();
  }

  function schedule() {
    win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(() => update());
  }
  function later(delay: number, force = false) {
    const timer = setTimeout(() => { timers.delete(timer); update(force); }, delay);
    timers.add(timer);
  }
  function onFocusOut() {
    schedule();
    // Done, tap-outside and unmount have different event ordering in WebKit.
    later(80);
    later(350);
  }
  function onOrientation() { later(250, true); }
  function onPageShow() { update(!editing()); later(350); }
  update();
  win.addEventListener("resize", schedule);
  win.addEventListener("focusin", schedule);
  win.addEventListener("focusout", onFocusOut);
  win.addEventListener("orientationchange", onOrientation);
  win.addEventListener("pageshow", onPageShow);
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  return () => {
    win.cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    win.removeEventListener("resize", schedule);
    win.removeEventListener("focusin", schedule);
    win.removeEventListener("focusout", onFocusOut);
    win.removeEventListener("orientationchange", onOrientation);
    win.removeEventListener("pageshow", onPageShow);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    root.classList.remove("app-keyboard-open");
    for (const name of ["--app-width", "--app-height", "--kb-inset", "--app-visible-height"]) root.style.removeProperty(name);
  };
}
