import { useCallback } from "react";
import { router } from "expo-router";
import { useSession } from "./Session";
import { openFlow } from "./Shell";

export type RoomTarget = { room: string } | { code: string };

/** 点击房间直接以旁观态进入牌桌，无中间确认步骤；进桌后由空座 ＋ 引导带入入座 */
export function useEnterRoom() {
  const { me, run, notice, setActiveRoom } = useSession();

  return useCallback(
    async (target: RoomTarget, replace = false): Promise<"entered" | "pending" | "failed"> => {
      if (!me) {
        openFlow("signin");
        return "failed";
      }
      const existing = (me.myRooms ?? (me.room ? [{ id: me.room.id, code: me.room.code }] : [])).find(
        (r) => ("room" in target ? r.id === target.room : r.code.toUpperCase() === target.code.toUpperCase()),
      );
      if (existing) {
        setActiveRoom(existing.id);
        const dest = { pathname: "/table" as const, params: { tableId: existing.id } };
        if (replace) router.replace(dest);
        else router.push(dest);
        return "entered";
      }
      if (!me.member) {
        const activated = await run("activate");
        if (!activated) return "failed";
      }
      const res = await run("join", { ...target, watch: true, acceptPeek: true });
      if (!res) return "failed";
      if (res.pending) {
        notice("入房申请已送达房主和管理员，同意后即可进入");
        return "pending";
      }
      const joinedId = res.me?.room?.id || ("room" in target ? target.room : undefined);
      if (joinedId) setActiveRoom(joinedId);
      const dest = { pathname: "/table" as const, params: joinedId ? { tableId: joinedId } : undefined };
      if (replace) router.replace(dest);
      else router.push(dest);
      return "entered";
    },
    [me, run, notice, setActiveRoom],
  );
}
