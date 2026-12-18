import { useEffect, useMemo, useRef } from "react";
import { request } from "./client";
import { PlayerCardCache } from "./playerCardCache";
import type { Room } from "./types";

export function usePlayerCards(room: Room, token: string) {
  const cache = useMemo(() => new PlayerCardCache(async id => {
    const result = await request("playerCard", { room: room.id, to: id }, token);
    return result.playerCard;
  }), [room.id, token]);
  const ids = JSON.stringify(room.members.map(member => member.id).sort());
  const previous = useRef({ cache, hand: room.number });
  useEffect(() => {
    const refresh = previous.current.cache === cache && previous.current.hand !== room.number;
    previous.current = { cache, hand: room.number };
    // Prefetch on entry, membership change and next hand, never on opening a card.
    for (const id of JSON.parse(ids) as string[]) void cache.load(id, refresh);
  }, [cache, ids, room.number]);
  return cache;
}
