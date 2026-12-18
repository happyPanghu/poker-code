/** @param {string} value @param {(string | undefined)[]} extraOrigins */
export function matchRoomLink(value, extraOrigins = []) {
  const links = value.match(/(?:https?:\/\/|pokerroom:\/\/)[^\s<>"，。；、）)]+/gi) ?? [];
  for (const link of links) {
    try {
      const url = new URL(link);
      if (url.username || url.password) continue;
      const origins = ["https://47.102.46.194", ...extraOrigins];
      let code;
      if (url.protocol === "pokerroom:" && url.host === "join") code = url.pathname.slice(1);
      else if (origins.includes(url.origin))
        code = url.pathname === "/" ? url.searchParams.get("code") : url.pathname.match(/^\/join\/([a-f0-9]{8})\/?$/i)?.[1];
      if (code && /^[a-f0-9]{8}$/i.test(code)) return code.toUpperCase();
    } catch {
      continue;
    }
  }
  return undefined;
}

/** @param {(code: string | undefined) => void} receive @param {(string | undefined)[]} extraOrigins */
export function watchWebInvites(receive, extraOrigins = []) {
  function paste(event) {
    const value = event.clipboardData?.getData("text/plain");
    if (value) receive(matchRoomLink(value, [location.origin, ...extraOrigins]));
  }
  document.addEventListener("paste", paste);
  return () => document.removeEventListener("paste", paste);
}
