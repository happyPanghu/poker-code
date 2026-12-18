import { requireNativeModule } from "expo";
import type { RoomConnection } from "./roomSocket";

type SystemSocket = {
  handshake(): Promise<void>;
  readText(): Promise<string>;
  sendText(text: string): Promise<void>;
  close(): void;
};
const transport = requireNativeModule<{ RoomSocket: new (url: string) => SystemSocket }>("PineRoomSocket");

export function createRoomSocket(url: string): RoomConnection {
  const socket = new transport.RoomSocket(url);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    socket.close();
    connection.onclose?.();
  }
  function fail() {
    if (closed) return;
    connection.onerror?.();
    close();
  }
  const connection: RoomConnection = {
    onopen: null, onmessage: null, onerror: null, onclose: null,
    close,
    send(text) {
      if (closed) throw Error("NETWORK");
      void socket.sendText(text).catch(fail);
    },
  };
  async function listen() {
    await socket.handshake();
    if (closed) return;
    connection.onopen?.();
    while (!closed) {
      const data = await socket.readText();
      if (!closed) connection.onmessage?.({ data });
    }
  }
  void listen().catch(fail);
  return connection;
}
