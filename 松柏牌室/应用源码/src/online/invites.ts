import { matchRoomLink } from "../../public/assets/official/room-invites";
import { Platform } from "react-native";

export function inviteLink(code: string) {
  const origin =
    process.env.EXPO_PUBLIC_INVITE_ORIGIN ||
    (Platform.OS === "web" && typeof window !== "undefined"
      ? window.location.origin
      : "");
  return origin
    ? new URL("/join/" + code + "?entry=ip", origin).href
    : "pokerroom://join/" + code;
}

export function inviteCode(value: string) {
  return matchRoomLink(value, [process.env.EXPO_PUBLIC_INVITE_ORIGIN,
    Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : undefined]);
}
