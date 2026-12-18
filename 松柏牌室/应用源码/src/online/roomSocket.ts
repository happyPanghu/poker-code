export interface RoomConnection {
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  send(text: string): void;
  close(): void;
}

export function createRoomSocket(url: string): RoomConnection {
  const socket = new WebSocket(url);
  const connection: RoomConnection = {
    onopen: null, onmessage: null, onerror: null, onclose: null,
    send: text => socket.send(text),
    close: () => socket.close(),
  };
  socket.onopen = () => connection.onopen?.();
  socket.onmessage = event => connection.onmessage?.({ data: String(event.data) });
  socket.onerror = () => connection.onerror?.();
  socket.onclose = () => connection.onclose?.();
  return connection;
}
