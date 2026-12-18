import type { Room } from "./types";

type DealRule = Pick<Room,"dealMode"|"dealStrength"|"pendingRoomOptions"> & {pendingDealMode?:"standard"|"favored"};
export function dealRuleText(room:DealRule) {
  const current=room.dealMode==="favored"
    ? "优质起手牌 · "+({light:"轻度",medium:"中度",strong:"强"}[room.dealStrength??"medium"])+" · 2–4 人生效，5 人起正常随机"
    : "正常随机发牌";
  const pending=room.pendingRoomOptions?.dealMode ?? room.pendingDealMode;
  return current+(pending ? "；下一手"+(pending==="favored"?"启用优质起手牌偏好":"正常随机") : "");
}
