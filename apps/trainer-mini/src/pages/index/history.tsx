import { levelLabel } from '../../league'
import { useMemo, useState } from 'react'
import { View, Text } from '@tarojs/components'
import {
  advice,
  groupTables,
  historyLimit,
  isBigLoss,
  tableCode,
  type Entry,
} from '../../history'
import { playerName, outcomeText } from '../../player-display'
import { roster } from '../../roster'
import { type Card } from '../../shared'
import { ActionsLog, Avatar, ReviewPanel, Row } from './shared'
import './history.css'

function stamp(time: number, date = true) {
  const d = new Date(time)
  const pad = (x: number) => String(x).padStart(2, '0')
  return (
    (date
      ? d.getFullYear() +
        '/' +
        pad(d.getMonth() + 1) +
        '/' +
        pad(d.getDate()) +
        '  '
      : '') +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  )
}
function Score({ amount }: { amount?: number }) {
  if (amount === undefined) return <Text className="muted">未记录盈亏</Text>
  return (
    <Text
      className={'net ' + (amount > 0 ? 'gain' : amount < 0 ? 'deficit' : '')}
    >
      {amount > 0 ? '+' : ''}
      {amount.toLocaleString('en-US')}
    </Text>
  )
}
function Cards({ cards }: { cards: Card[] }) {
  if (!cards.length) return <Text className="muted">未发牌</Text>
  return (
    <View className="history-cards">
      {cards.map((c, i) => (
        <Text
          key={i}
          className={
            c.suit === 'D' || c.suit === 'H'
              ? 'playing-card scarlet'
              : 'playing-card'
          }
        >
          {c.rank === 10 ? '10' : '23456789TJQKA'[c.rank - 2]}
          {{ S: '♠', H: '♥', D: '♦', C: '♣' }[c.suit]}
        </Text>
      ))}
    </View>
  )
}

function HandDetails({ entry }: { entry: Entry }) {
  const [actions, toggle] = useState(false)
  const [analyze, show] = useState(false)
  return (
    <View className="hand-details">
      <View className="hand-result">{outcomeText(entry.outcome)}</View>
      <View className="hand-line">
        <Text>公牌</Text>
        <Cards cards={entry.board} />
      </View>
      <View className="hand-line">
        <Text className="grow">我的手牌</Text>
        <Cards cards={entry.hole} />
        <Score amount={entry.delta} />
      </View>
      {entry.opponents?.map((p, i) => {
        const id = entry.bots![i]
        return (
          <View className="hand-line" key={id}>
            <Avatar id={id + 1} />
            <View className="grow">
              <View className="hand-name">{playerName(roster[id].name)}</View>
              {p.folded && <View className="muted">弃牌</View>}
            </View>
            <Cards cards={p.hole} />
            <Score amount={p.delta} />
          </View>
        )
      })}
      {!entry.opponents && (
        <View className="muted">旧记录未保存对手底牌。</View>
      )}
      <View className="hand-tools">
        <View className="archive-action" onClick={() => toggle(!actions)}>
          {actions ? '收起行动' : '行动记录'}
        </View>
        {isBigLoss(entry.delta, entry.stack) && (
          <View
            className="archive-action analyze-hand"
            onClick={() => show(!analyze)}
          >
            {analyze ? '收起分析' : '分析本手'}
          </View>
        )}
      </View>
      {analyze && <ReviewPanel entry={entry} />}
      {actions && <ActionsLog entry={entry} />}
    </View>
  )
}
export default function History({ history }: { history: Entry[] }) {
  const tables = useMemo(() => groupTables(history), [history])
  const [open, setOpen] = useState<number>()
  const [selected, setSelected] = useState<number>()
  const [analyzing, setAnalyzing] = useState(false)
  return (
    <View className="archive">
      <View className="line archive-title">
        <Text className="muted">共 {tables.length} 桌</Text>
        <Text className="muted">本机保留最近 {historyLimit} 手</Text>
      </View>
      {!tables.length && (
        <View className="group">
          <Row
            title="还没有对局记录"
            sub="完成一手后，可按桌查看手牌、公牌和行动记录"
          />
        </View>
      )}
      {tables.map(({ hands, key }) => {
        const expanded = key === open
        const latest = hands[0],
          oldest = hands[hands.length - 1],
          totals = latest.totals
        const start = latest.tableId ?? oldest.id,
          end = latest.endedAt ?? latest.id
        const canAnalyze =
          !!totals && totals.count > 1 && isBigLoss(totals.net, latest.stack)
        const summary = expanded && analyzing
        function expand(value: boolean) {
          setOpen(value ? key : undefined)
          setSelected(value ? latest.id : undefined)
          setAnalyzing(false)
        }
        return (
          <View
            className={'group session-card' + (expanded ? ' expanded' : '')}
            key={key}
          >
            <View
              className="session-overview"
              hoverClass="down"
              onClick={() => expand(!expanded)}
            >
              <View className="line">
                <View className="session-type">
                  {latest.bots?.length
                    ? latest.bots.length + 1 + ' 人桌'
                    : 'AI 对战'}
                  <Text className="session-id">
                    {latest.tableId
                      ? (latest.level == null
                          ? ''
                          : levelLabel(latest.level, latest.ranked) + ' · ') +
                        '桌号 ' +
                        tableCode(latest.tableId)
                      : '旧记录'}
                  </Text>
                </View>
                <Score amount={totals?.net} />
              </View>
              <View className="muted">
                {stamp(start)} –{' '}
                {stamp(
                  end,
                  new Date(start).toDateString() !==
                    new Date(end).toDateString(),
                )}
              </View>
              <View className="line session-stats">
                <Text>
                  {totals?.count ?? hands.length} 手
                  {totals
                    ? ' · ' +
                      totals.wins +
                      ' 胜 ' +
                      totals.losses +
                      ' 负 ' +
                      (totals.count - totals.wins - totals.losses) +
                      ' 平'
                    : ''}
                </Text>
                <Text className="session-more">
                  {expanded ? '收起牌局  ⌃' : '查看手牌  ⌄'}
                </Text>
              </View>
            </View>
            {canAnalyze && (
              <View className="session-analysis">
                <View
                  className="archive-action analyze-session"
                  onClick={() => {
                    if (!expanded) expand(true)
                    setAnalyzing(!summary)
                  }}
                >
                  {summary ? '收起整局分析' : '分析整局'}
                </View>
                {summary && (
                  <View className="session-tip">{advice(totals)}</View>
                )}
              </View>
            )}
            {expanded && (
              <View className="session-body">
                {totals && totals.count > hands.length && (
                  <View className="muted clipped">
                    本桌共 {totals.count} 手，仅保留最近 {hands.length} 手明细。
                  </View>
                )}
                {hands.map((entry) => (
                  <View key={entry.id} className="history-hand">
                    <View
                      className="hand-overview"
                      onClick={() =>
                        setSelected(
                          selected === entry.id ? undefined : entry.id,
                        )
                      }
                    >
                      <View className="grow">
                        第 {entry.number} 手
                        <Text className="hand-time">
                          {stamp(entry.id, false)}
                        </Text>
                      </View>
                      <Cards cards={entry.hole} />
                      <Score amount={entry.delta} />
                      <Text className="session-more">
                        {selected === entry.id ? '−' : '＋'}
                      </Text>
                    </View>
                    {selected === entry.id && (
                      <HandDetails key={entry.id} entry={entry} />
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}
