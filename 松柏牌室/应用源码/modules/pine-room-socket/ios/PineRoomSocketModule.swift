import ExpoModulesCore
import Foundation

final class RoomSocket: SharedObject {
  let task: URLSessionWebSocketTask

  init(url: URL) {
    task = URLSession.shared.webSocketTask(with: url)
    super.init()
    task.resume()
  }

  func close() {
    task.cancel(with: .goingAway, reason: nil)
  }

  override func sharedObjectWillRelease() {
    close()
  }
}

public final class PineRoomSocketModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PineRoomSocket")

    Class(RoomSocket.self) {
      Constructor { (url: URL) in RoomSocket(url: url) }

      AsyncFunction("handshake") { (socket: RoomSocket) async throws in
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
          socket.task.sendPing { error in
            if let error {
              continuation.resume(throwing: error)
            } else {
              continuation.resume()
            }
          }
        }
      }
      AsyncFunction("readText") { (socket: RoomSocket) async throws -> String in
        guard case let .string(text) = try await socket.task.receive() else {
          throw URLError(.cannotDecodeContentData)
        }
        return text
      }
      AsyncFunction("sendText") { (socket: RoomSocket, text: String) async throws in
        try await socket.task.send(.string(text))
      }
      Function("close") { (socket: RoomSocket) in socket.close() }
    }
  }
}
