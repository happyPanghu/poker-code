import Foundation
import ExpoModulesCore
import ActivityKit
import UIKit

public final class PineLiveActivityModule: Module {
  private var terminationObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("PineLiveActivity")

    OnCreate {
      self.terminationObserver = NotificationCenter.default.addObserver(
        forName: UIApplication.willTerminateNotification, object: nil, queue: nil
      ) { _ in
        // Best effort: iOS does not send this when a suspended process is killed.
        guard #available(iOS 16.2, *) else { return }
        let finished = DispatchSemaphore(value: 0)
        Task.detached {
          for activity in Activity<PokerTableAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
          }
          finished.signal()
        }
        _ = finished.wait(timeout: .now() + 1)
      }
    }
    OnDestroy {
      if let observer = self.terminationObserver {
        NotificationCenter.default.removeObserver(observer)
        self.terminationObserver = nil
      }
    }

    Function("isSupported") { () -> Bool in
      if #available(iOS 16.2, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }

    AsyncFunction("startOrUpdate") { (payload: [String: Any]) -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }

      let state = PokerTableAttributes.ContentState(
        isMyTurn: (payload["isMyTurn"] as? Bool) ?? false,
        statusText: (payload["statusText"] as? String) ?? "对局中",
        street: (payload["street"] as? String) ?? "候场",
        handNumber: (payload["handNumber"] as? Int) ?? 0,
        pot: (payload["pot"] as? Int) ?? 0,
        myCards: (payload["myCards"] as? String) ?? "",
        boardCards: (payload["boardCards"] as? String) ?? "",
        myStack: (payload["myStack"] as? Int) ?? 0,
        deadlineEpoch: (payload["deadlineEpoch"] as? Double) ?? 0
      )

      let staleDate: Date? = state.deadlineEpoch > 0
        ? Date(timeIntervalSince1970: state.deadlineEpoch + 120)
        : Date().addingTimeInterval(600)
      let content = ActivityContent(state: state, staleDate: staleDate)

      if let existing = Activity<PokerTableAttributes>.activities.first {
        await existing.update(content)
        return true
      }

      do {
        _ = try Activity.request(
          attributes: PokerTableAttributes(appTitle: "ai好友桌"),
          content: content,
          pushType: nil
        )
        return true
      } catch {
        return false
      }
    }

    AsyncFunction("end") { () -> Void in
      guard #available(iOS 16.2, *) else { return }
      for activity in Activity<PokerTableAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}
