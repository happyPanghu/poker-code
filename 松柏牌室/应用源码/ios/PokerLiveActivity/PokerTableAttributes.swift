import Foundation
import ActivityKit

@available(iOS 16.2, *)
public struct PokerTableAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var isMyTurn: Bool
    public var statusText: String
    public var street: String
    public var handNumber: Int
    public var pot: Int
    public var myCards: String
    public var boardCards: String
    public var myStack: Int
    public var deadlineEpoch: Double

    public init(
      isMyTurn: Bool,
      statusText: String,
      street: String,
      handNumber: Int,
      pot: Int,
      myCards: String,
      boardCards: String,
      myStack: Int,
      deadlineEpoch: Double
    ) {
      self.isMyTurn = isMyTurn
      self.statusText = statusText
      self.street = street
      self.handNumber = handNumber
      self.pot = pot
      self.myCards = myCards
      self.boardCards = boardCards
      self.myStack = myStack
      self.deadlineEpoch = deadlineEpoch
    }
  }

  public var appTitle: String

  public init(appTitle: String = "ai好友桌") {
    self.appTitle = appTitle
  }
}
