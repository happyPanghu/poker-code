import ActivityKit
import SwiftUI
import WidgetKit

@main
struct PokerLiveActivityBundle: WidgetBundle {
  var body: some Widget {
    PokerLiveActivityWidget()
  }
}

@available(iOS 16.2, *)
private struct MiniCardView: View {
  let token: String
  var compact: Bool = false

  private var isRed: Bool {
    token.contains("♥") || token.contains("♦")
  }

  var body: some View {
    Text(token)
      .font(.system(size: compact ? 11 : 12.5, weight: .heavy, design: .rounded))
      .foregroundStyle(isRed ? Color(red: 0.85, green: 0.13, blue: 0.22) : Color(red: 0.08, green: 0.14, blue: 0.26))
      .padding(.horizontal, compact ? 4.5 : 6)
      .padding(.vertical, compact ? 2 : 3.5)
      .background(Color.white.opacity(0.96), in: RoundedRectangle(cornerRadius: compact ? 4.5 : 6, style: .continuous))
  }
}

@available(iOS 16.2, *)
private func parseCards(_ raw: String) -> [String] {
  raw.split(separator: " ").map(String.init).filter { !$0.isEmpty }
}

@available(iOS 16.2, *)
private func activeCountdownRange(_ deadlineEpoch: Double) -> ClosedRange<Date>? {
  guard deadlineEpoch > 0 else { return nil }
  let target = Date(timeIntervalSince1970: deadlineEpoch)
  let now = Date()
  guard target > now else { return nil }
  return now...target
}

@available(iOS 16.2, *)
private struct CountdownText: View {
  let deadlineEpoch: Double
  let highlight: Bool
  let fallback: String

  var body: some View {
    if let range = activeCountdownRange(deadlineEpoch) {
      Text(timerInterval: range, countsDown: true)
        .monospacedDigit()
        .font(.system(size: 13, weight: .bold, design: .rounded))
        .foregroundStyle(highlight ? Color(red: 1.0, green: 0.82, blue: 0.34) : Color(red: 0.78, green: 0.87, blue: 1.0))
        .multilineTextAlignment(.trailing)
    } else {
      Text(fallback)
        .font(.system(size: 12, weight: .semibold, design: .rounded))
        .foregroundStyle(Color(red: 0.76, green: 0.85, blue: 1.0))
        .lineLimit(1)
    }
  }
}

@available(iOS 16.2, *)
private struct LockScreenCardView: View {
  let state: PokerTableAttributes.ContentState

  var body: some View {
    let holes = parseCards(state.myCards)
    let board = parseCards(state.boardCards)
    let headerLabel = state.handNumber > 0
      ? "第 \(state.handNumber) 手 · \(state.street)"
      : state.street

    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .center) {
        HStack(spacing: 6) {
          Text("♥")
            .font(.system(size: 15, weight: .black))
            .foregroundStyle(Color(red: 0.96, green: 0.25, blue: 0.35))
          Text(headerLabel)
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(Color(red: 0.86, green: 0.92, blue: 1.0))
        }
        Spacer()
        if state.pot > 0 {
          Text("底池 \(state.pot)")
            .font(.system(size: 12.5, weight: .bold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(Color(red: 1.0, green: 0.84, blue: 0.42))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color.white.opacity(0.1), in: Capsule())
        }
        CountdownText(
          deadlineEpoch: state.deadlineEpoch,
          highlight: state.isMyTurn,
          fallback: state.isMyTurn ? "轮到你" : "进行中"
        )
        .frame(maxWidth: 52, alignment: .trailing)
      }

      HStack(alignment: .center, spacing: 10) {
        if !holes.isEmpty {
          HStack(spacing: 4) {
            ForEach(Array(holes.enumerated()), id: \.offset) { _, card in
              MiniCardView(token: card)
            }
          }
        }
        if !board.isEmpty {
          Rectangle()
            .fill(Color.white.opacity(0.2))
            .frame(width: 1, height: 18)
          HStack(spacing: 3.5) {
            ForEach(Array(board.enumerated()), id: \.offset) { _, card in
              MiniCardView(token: card, compact: true)
            }
          }
        }
        Spacer(minLength: 4)
        if state.myStack > 0 {
          VStack(alignment: .trailing, spacing: 1) {
            Text("筹码")
              .font(.system(size: 10, weight: .medium))
              .foregroundStyle(Color.white.opacity(0.55))
            Text("\(state.myStack)")
              .font(.system(size: 13, weight: .bold, design: .rounded))
              .monospacedDigit()
              .foregroundStyle(.white)
          }
        }
      }

      HStack {
        Text(state.isMyTurn ? "⚡ \(state.statusText)" : state.statusText)
          .font(.system(size: 13, weight: .bold))
          .foregroundStyle(state.isMyTurn ? Color(red: 0.08, green: 0.14, blue: 0.28) : Color.white.opacity(0.92))
          .lineLimit(1)
        Spacer()
        Text("回牌桌 ›")
          .font(.system(size: 12, weight: .bold))
          .foregroundStyle(state.isMyTurn ? Color(red: 0.08, green: 0.14, blue: 0.28) : Color(red: 0.72, green: 0.85, blue: 1.0))
      }
      .padding(.horizontal, 12)
      .padding(.vertical, 7)
      .background(
        state.isMyTurn
          ? AnyShapeStyle(LinearGradient(colors: [Color(red: 1.0, green: 0.87, blue: 0.48), Color(red: 0.94, green: 0.69, blue: 0.22)], startPoint: .leading, endPoint: .trailing))
          : AnyShapeStyle(Color.white.opacity(0.11)),
        in: RoundedRectangle(cornerRadius: 12, style: .continuous)
      )
    }
    .padding(14)
    .background(
      LinearGradient(
        colors: [Color(red: 0.07, green: 0.14, blue: 0.29), Color(red: 0.11, green: 0.22, blue: 0.45)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
      )
    )
    .widgetURL(URL(string: "pokerroom://table"))
  }
}

@available(iOS 16.2, *)
struct PokerLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PokerTableAttributes.self) { context in
      LockScreenCardView(state: context.state)
        .activityBackgroundTint(Color(red: 0.08, green: 0.16, blue: 0.33))
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let st = context.state
      let holes = parseCards(st.myCards)
      let board = parseCards(st.boardCards)

      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 5) {
            Text("♥")
              .font(.system(size: 14, weight: .black))
              .foregroundStyle(Color(red: 0.98, green: 0.28, blue: 0.38))
            Text(st.handNumber > 0 ? "第\(st.handNumber)手 · \(st.street)" : st.street)
              .font(.system(size: 12.5, weight: .bold))
              .foregroundStyle(.white)
              .lineLimit(1)
          }
          .padding(.leading, 4)
        }

        DynamicIslandExpandedRegion(.trailing) {
          CountdownText(
            deadlineEpoch: st.deadlineEpoch,
            highlight: st.isMyTurn,
            fallback: st.pot > 0 ? "底池 \(st.pot)" : "候场"
          )
          .frame(maxWidth: 64, alignment: .trailing)
          .padding(.trailing, 4)
        }

        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
              if !holes.isEmpty {
                HStack(spacing: 4) {
                  ForEach(Array(holes.enumerated()), id: \.offset) { _, card in
                    MiniCardView(token: card)
                  }
                }
              }
              if !board.isEmpty {
                HStack(spacing: 3) {
                  ForEach(Array(board.enumerated()), id: \.offset) { _, card in
                    MiniCardView(token: card, compact: true)
                  }
                }
              }
              Spacer(minLength: 4)
              if st.pot > 0 {
                Text("底池 \(st.pot)")
                  .font(.system(size: 12.5, weight: .bold, design: .rounded))
                  .monospacedDigit()
                  .foregroundStyle(Color(red: 1.0, green: 0.84, blue: 0.42))
              }
            }

            HStack {
              Text(st.isMyTurn ? "⚡ \(st.statusText)" : st.statusText)
                .font(.system(size: 12.5, weight: .bold))
                .foregroundStyle(st.isMyTurn ? Color(red: 0.08, green: 0.14, blue: 0.28) : Color.white.opacity(0.92))
                .lineLimit(1)
              Spacer()
              if st.myStack > 0 {
                Text("筹码 \(st.myStack)")
                  .font(.system(size: 11.5, weight: .bold, design: .rounded))
                  .monospacedDigit()
                  .foregroundStyle(st.isMyTurn ? Color(red: 0.12, green: 0.20, blue: 0.38) : Color(red: 0.72, green: 0.85, blue: 1.0))
              }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(
              st.isMyTurn
                ? AnyShapeStyle(LinearGradient(colors: [Color(red: 1.0, green: 0.87, blue: 0.48), Color(red: 0.94, green: 0.69, blue: 0.22)], startPoint: .leading, endPoint: .trailing))
                : AnyShapeStyle(Color.white.opacity(0.14)),
              in: RoundedRectangle(cornerRadius: 10, style: .continuous)
            )
          }
          .padding(.horizontal, 4)
          .padding(.top, 2)
        }
      } compactLeading: {
        if st.isMyTurn {
          HStack(spacing: 3.5) {
            Text("♥")
              .font(.system(size: 12, weight: .black))
              .foregroundStyle(Color(red: 0.98, green: 0.28, blue: 0.38))
            Text("轮到你")
              .font(.system(size: 12, weight: .heavy))
              .foregroundStyle(Color(red: 1.0, green: 0.84, blue: 0.38))
          }
        } else if !st.myCards.isEmpty {
          Text(st.myCards.replacingOccurrences(of: " ", with: ""))
            .font(.system(size: 12, weight: .bold, design: .rounded))
            .foregroundStyle(.white)
            .lineLimit(1)
        } else {
          HStack(spacing: 3.5) {
            Text("♥")
              .font(.system(size: 12, weight: .black))
              .foregroundStyle(Color(red: 0.98, green: 0.28, blue: 0.38))
            Text(st.handNumber > 0 ? "第\(st.handNumber)手" : "候场")
              .font(.system(size: 12, weight: .bold))
              .foregroundStyle(.white)
          }
        }
      } compactTrailing: {
        CountdownText(
          deadlineEpoch: st.deadlineEpoch,
          highlight: st.isMyTurn,
          fallback: st.pot > 0 ? "池\(st.pot)" : "等待"
        )
        .frame(maxWidth: 44, alignment: .trailing)
      } minimal: {
        ZStack {
          if st.isMyTurn {
            Circle()
              .stroke(Color(red: 1.0, green: 0.82, blue: 0.34), lineWidth: 1.8)
              .padding(1)
          }
          Text("♥")
            .font(.system(size: 12, weight: .black))
            .foregroundStyle(Color(red: 0.98, green: 0.28, blue: 0.38))
        }
      }
      .widgetURL(URL(string: "pokerroom://table"))
      .keylineTint(st.isMyTurn ? Color(red: 1.0, green: 0.82, blue: 0.34) : Color(red: 0.28, green: 0.56, blue: 1.0))
    }
  }
}
