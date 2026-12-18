import { playerName, outcomeText, portrait } from '../../player-display'
import { useMemo, useState, type ReactNode } from 'react'
import { keyDecision, review } from '../../review'
import { View, Image, Text } from '@tarojs/components'
import { stages } from '../../training'
import type { Entry } from '../../history'
export { logEntry } from '../../history'
import { type Card, currentHandLabel } from '../../shared'
export function Icon({ name }: { name: string }) {
  return <Image className="icon" src={'/media/navigation/' + name + '.png'} />
}
export function Avatar({ id, src }: { id: number; src?: string }) {
  if (src) return <Image mode="aspectFill" className="avatar" src={src} />
  const face = portrait(id)
  if (face.monogram !== undefined)
    return (
      <View className="avatar initials">
        <Text>{face.monogram}</Text>
      </View>
    )
  return <Image mode="aspectFill" className="avatar" src={face.src} />
}
export function Row({
  title,
  sub,
  onClick,
  children,
}: {
  title: string
  sub?: string
  onClick?: () => void
  children?: ReactNode
}) {
  return (
    <View
      className="row"
      onClick={onClick}
      hoverClass={onClick ? 'down' : 'none'}
    >
      <View className="grow">
        <View className="strong">{title}</View>
        {sub && <View className="muted">{sub}</View>}
      </View>
      {children}
      {onClick && <Icon name="arrow" />}
    </View>
  )
}
export function showCards(cards: Card[]) {
  return cards
    .map(
      (c) =>
        ({ S: '♠', H: '♥', D: '♦', C: '♣' })[c.suit] +
        '23456789TJQKA'[c.rank - 2],
    )
    .join('  ')
}
export function ReviewPanel({ entry }: { entry: Entry }) {
  const choices = entry.moves
    .map((m, i) => (m.player === '我' && m.decision ? i : -1))
    .filter((i) => i >= 0)
  const key = keyDecision(entry.moves)
  const [index, select] = useState(key)
  const note = useMemo(() => review(entry, index), [entry.moves, index])
  if (!note) return null
  const cursor = choices.indexOf(index)
  return (
    <View>
      <View className="heading line">
        <Text>{index === key ? '关键决策' : '我的决策'}</Text>
        <Text className="muted">
          {cursor + 1} / {choices.length}
        </Text>
      </View>
      <View className="group decision">
        <View className="line">
          <Text className="strong">{note.title}</Text>
          <Text className="pill">{note.summary}</Text>
        </View>
        <View className="muted">{note.context}</View>
        <View className="review-cards">
          {note.board.length ? showCards(note.board) : '尚未发公牌'} ·{' '}
          {note.hand}
        </View>
        {'equity' in note && (
          <View className="review-values">
            <Text>估算权益 {note.equity}%</Text>
            {note.price !== undefined && <Text>跟注门槛 {note.price}%</Text>}
          </View>
        )}
        <View className="review-tip">{note.tip}</View>
        {'equity' in note && (
          <View className="muted">
            按当时牌面与随机对手手牌模拟 256 次，未计入后续下注。
          </View>
        )}
        {choices.length > 1 && (
          <View className="choices review-nav">
            <View
              className={'choice ' + (!cursor ? 'disabled' : '')}
              onClick={() => {
                if (cursor > 0) select(choices[cursor - 1])
              }}
            >
              上一步
            </View>
            <View
              className={'choice ' + (index === key ? 'selected' : '')}
              onClick={() => select(key)}
            >
              关键决策
            </View>
            <View
              className={
                'choice ' + (cursor === choices.length - 1 ? 'disabled' : '')
              }
              onClick={() => {
                if (cursor < choices.length - 1) select(choices[cursor + 1])
              }}
            >
              下一步
            </View>
          </View>
        )}
      </View>
    </View>
  )
}
export function Report({ entry }: { entry: Entry }) {
  return (
    <View className="report">
      <View className="group">
        <Row
          title={'第 ' + entry.number + ' 手 · ' + outcomeText(entry.outcome)}
          sub={'我的手牌  ' + showCards(entry.hole)}
        />
        {!!entry.board.length && (
          <Row
            title={'公牌  ' + showCards(entry.board)}
            sub={currentHandLabel(entry.hole, entry.board)}
          />
        )}
      </View>
      {entry.complete && <ReviewPanel key={entry.id} entry={entry} />}
      <ActionsLog entry={entry} />
    </View>
  )
}
export function ActionsLog({ entry }: { entry: Entry }) {
  return (
    <View>
      <View className="heading">行动记录</View>
      <View className="group">
        {!entry.moves.length && <Row title="尚未行动" />}
        {entry.moves.map((m, i) => (
          <Row
            key={i}
            title={stages[m.street] + ' · ' + playerName(m.player)}
            sub={
              m.price !== undefined
                ? '当时跟注所需权益约 ' + m.price + '%（不计后续下注）'
                : undefined
            }
          >
            <Text>{m.text}</Text>
          </Row>
        ))}
      </View>
    </View>
  )
}
