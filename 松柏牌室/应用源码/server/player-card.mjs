import { roomReport } from "./room-report.mjs";

const props = ["👏", "🌹", "🎉", "❤️", "🍅", "🥚"];
const localDay = (now) => Math.floor((now + 8 * 3600000) / 86400000);
const remaining = (p, now) =>
  3 - (p.propDay === localDay(now) ? p.propCount || 0 : 0);

export function playerCard(state, room, viewer, target, now) {
  const hands = roomReport(state, room, viewer).hands;
  let played = 0,
    voluntary = 0,
    raised = 0;
  for (const hand of hands) {
    const seat = hand.seats.findIndex((m) => m.uid === target.id);
    if (seat < 0) continue;
    played++;
    const actions = hand.actions.filter(
      (a) => a.seat === seat && a.street === "preflop",
    );
    if (actions.some((a) => a.kind === "call" || a.kind === "raise"))
      voluntary++;
    if (actions.some((a) => a.kind === "raise")) raised++;
  }
  const pref = viewer.playerPrefs?.[target.id];
  return {
    played,
    voluntary,
    raised,
    likes: target.likedBy?.length || 0,
    liked: !!target.likedBy?.includes(viewer.id),
    note: pref?.note || "",
    muted: !!pref?.muted,
    remaining: remaining(viewer, now),
  };
}

export function interact(room, viewer, target, args, now) {
  if (viewer.id === target.id) throw Error("ROLE");
  const prefs = (viewer.playerPrefs ??= {});
  const pref = (prefs[target.id] ??= {});
  switch (args.action) {
    case "like":
      if (!(target.likedBy ??= []).includes(viewer.id))
        target.likedBy.push(viewer.id);
      break;
    case "note":
      if (typeof args.note !== "string" || args.note.length > 80)
        throw Error("INPUT");
      pref.note = args.note.trim();
      break;
    case "mute":
      if (typeof args.muted !== "boolean") throw Error("INPUT");
      pref.muted = args.muted;
      break;
    case "prop":
      if (!props.includes(args.emoji)) throw Error("INPUT");
      if (remaining(viewer, now) <= 0) throw Error("LIMIT");
      if (viewer.propDay !== localDay(now)) viewer.propCount = 0;
      viewer.propDay = localDay(now);
      viewer.propCount++;
      room.reaction = {
        from: viewer.id,
        to: target.id,
        emoji: args.emoji,
        at: now,
      };
      break;
    default:
      throw Error("INPUT");
  }
}
