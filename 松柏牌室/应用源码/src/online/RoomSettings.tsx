import type { Run } from "./ui";
import type { Room, Profile } from "./types";
import RoomEditor from "./RoomEditor";

/** 房主点齿轮直接进入纯净编辑态，去掉冗余的只读摘要与二次展开步骤 */
export default function RoomSettings({
  room,
  send,
  me,
  onSaved,
  onCancel,
  onTogglePause,
  onLeaveRoom,
  leaveDisabled,
  leaveLabel,
  onCloseRoom,
  closeRoomLabel,
  onDissolveRoom,
  dissolveRoomLabel,
}: {
  room: Room;
  send: Run;
  me: Profile;
  onSaved?: () => void;
  onCancel?: () => void;
  onTogglePause?: () => void;
  onLeaveRoom?: () => void;
  leaveDisabled?: boolean;
  leaveLabel?: string;
  onCloseRoom?: () => void;
  closeRoomLabel?: string;
  onDissolveRoom?: () => void;
  dissolveRoomLabel?: string;
}) {
  if (!me || me.id !== room.owner) return null;
  return (
    <RoomEditor
      me={me}
      room={room}
      run={send}
      onSaved={onSaved}
      onCancel={onCancel}
      onTogglePause={onTogglePause}
      onLeaveRoom={onLeaveRoom}
      leaveDisabled={leaveDisabled}
      leaveLabel={leaveLabel}
      onCloseRoom={onCloseRoom}
      closeRoomLabel={closeRoomLabel}
      onDissolveRoom={onDissolveRoom}
      dissolveRoomLabel={dissolveRoomLabel}
    />
  );
}
