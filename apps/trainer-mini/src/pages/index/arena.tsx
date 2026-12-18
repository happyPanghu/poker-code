import { levelLabel, reactions, rankLimit } from '../../league'
import type { League, Stream } from '../../network'
import { People } from './community'
import { tableCode } from '../../history'
import { reaction, readNote, voice } from '../../opponents'
import { playerName, outcomeText } from '../../player-display'
import { type CSSProperties, useRef, useState, useEffect } from 'react'
import { View, Text, ScrollView, type ITouchEvent } from '@tarojs/components'
import {
  type Card,
  type Action,
  type Table,
  currentHandLabel,
  bestFiveKeys,
  betPresets,
  boardTiming,
  options,
  dealDuration,
  holeFlipMs,
  holeStaggerMs,
  holeLaunch,
  sliderTarget,
  evaluateSliderPoint,
  undealtBoard,
  victoryAwards,
} from '../../shared'
import {
  botMove,
  pool,
  price,
  roster,
  step,
  result,
  keyOf,
  type Session,
} from '../../training'
import { Avatar, Icon, Row, logEntry, Report } from './shared'
import { Payout, Victory } from './victory'
import './arena.css'

type Props = {
  online?: League
  stream?: Stream
  watching?: boolean
  privacy?: () => void
  top: number
  s: Session
  visible: boolean
  leave: () => void
  change: (s: Session) => void
  again: () => void
  configure: () => void
  avatar?: string
  name: string
  preferences: (settings: Session['settings']) => void
}
const positions = [
  [],
  [[50, 7]],
  [
    [13, 25],
    [87, 25],
  ],
  [
    [11, 44],
    [50, 7],
    [89, 44],
  ],
  [
    [11, 46],
    [23, 14],
    [77, 14],
    [89, 46],
  ],
  [
    [11, 50],
    [14, 23],
    [50, 7],
    [86, 23],
    [89, 50],
  ],
  [
    [11, 51],
    [12, 29],
    [28, 10],
    [72, 10],
    [88, 29],
    [89, 51],
  ],
]
function Face({
  card,
  delay = 0,
  highlight = false,
}: {
  card: Card
  delay?: number
  highlight?: boolean
}) {
  const red = card.suit === 'H' || card.suit === 'D'
  return (
    <View
      className={'face ' + (red ? 'red ' : '') + (highlight ? 'lit ' : '')}
      style={{ animationDelay: delay + 'ms' }}
    >
      <Text>{card.rank === 10 ? '10' : '23456789TJQKA'[card.rank - 2]}</Text>
      <Text className="suit">
        {{ H: '♥', D: '♦', C: '♣', S: '♠' }[card.suit]}
      </Text>
    </View>
  )
}
function BoardCard({
  card,
  index,
  from,
  highlight,
  extra,
}: {
  card: Card
  index: number
  from: number
  highlight: boolean
  extra: boolean
}) {
  const timing = boardTiming(index)
  const base = index >= 3 ? Math.max(0, index - Math.max(2, from - 1)) * 900 : 0
  const launch = timing.launch + base,
    flip = timing.flip + base
  return (
    <View
      className={'boardCard ' + (extra ? 'extra' : '')}
      style={{ animationDelay: launch + 'ms' }}
    >
      <View className="cardBack" style={{ animationDelay: flip + 'ms' }} />
      <Face card={card} delay={flip} highlight={highlight} />
    </View>
  )
}
function Pocket({
  table,
  id,
  show,
  x,
  y,
}: {
  table: Table
  id: number
  show: boolean
  x: number
  y: number
}) {
  const n = table.seats.length
  const cards = table.seats[id].hole
  return (
    <View
      className={
        'pocket ' +
        (id === 0
          ? show
            ? 'mine'
            : 'mine concealed'
          : show
          ? 'open'
          : 'hidden')
      }
    >
      {[0, 1].map((i) => {
        const c = cards[i]
        const start = holeLaunch(n, table.dealer, id, i)
        const flip =
          table.revision === 0
            ? dealDuration(n) + i * holeStaggerMs
            : i * holeStaggerMs
        return (
          <View className="hole" key={i}>
            <View
              className="fly"
              style={
                {
                  '--dx': 50 - x + 'vw',
                  '--dy': (30 - y) * 0.82 + 'vh',
                  animationDelay: start + 'ms',
                } as CSSProperties
              }
            >
              <View
                className={'cardBack ' + (show ? '' : 'stay')}
                style={{ animationDelay: flip + 'ms' }}
              />
            </View>
            {show && c && <Face card={c} delay={flip} />}
          </View>
        )
      })}
    </View>
  )
}
function Raise({
  table,
  send,
  drag,
}: {
  table: Table
  send: (action: Action) => void
  drag: (value: boolean) => void
}) {
  const point = useRef<{
    pageX: number
    pageY: number
    identifier: number
    slid: boolean
    progress: number | null
  } | null>(null)
  const [progress, set] = useState<number | null>(null)
  const legal = options(table)
  const target = (v: number) =>
    sliderTarget(
      Math.min(legal.min, legal.max),
      legal.max,
      pool(table),
      v,
      table.bigBlind,
    )
  function cancel() {
    point.current = null
    set(null)
    drag(false)
  }
  function move(e: ITouchEvent, end = false) {
    const start = point.current
    if (!start) return
    const p = Array.from(end ? e.changedTouches : e.touches).find(
      (p) => p.identifier === start.identifier,
    )
    if (!p) {
      if (end) cancel()
      return
    }
    const next = evaluateSliderPoint(start, p, 200, start.slid, start.progress)
    if (next.phase === 'cancelled') return cancel()
    if (end) {
      cancel()
      if (next.progress !== null)
        send({ kind: 'raise', to: target(next.progress) })
      return
    }
    start.slid = next.slidUp
    start.progress = next.progress
    set(next.progress)
  }
  return (
    <View
      className="action raise"
      catchMove
      onTouchStart={(e) => {
        const touch = e as ITouchEvent
        if (touch.touches.length !== 1) return cancel()
        const { identifier, pageX, pageY } = touch.touches[0]
        drag(true)
        point.current = {
          identifier,
          pageX,
          pageY,
          slid: false,
          progress: null,
        }
      }}
      onTouchMove={(e) => move(e as ITouchEvent)}
      onTouchCancel={cancel}
      onTouchEnd={(e) => move(e as ITouchEvent, true)}
    >
      <Text>加注</Text>
      <Text className="minor">按住上滑</Text>
      {progress !== null && (
        <View className="rail">
          <View className="fill" style={{ height: progress * 100 + '%' }} />
          <View className="bubble" style={{ bottom: progress * 100 + '%' }}>
            {progress === 1 ? '全下 ' : ''}
            {target(progress)}
          </View>
        </View>
      )}
    </View>
  )
}
function Actions({
  t,
  send,
  hint,
  seconds,
  extend,
}: {
  t: Table
  send: (action: Action) => void
  hint?: () => void
  seconds: number
  extend?: () => void
}) {
  const legal = options(t)
  const presets = betPresets(t.street, t.seats, legal, t.bigBlind).filter(
    (n) => n >= legal.min && n < legal.max,
  )
  const [confirm, setConfirm] = useState(false)
  const [dragging, drag] = useState(false)
  const all = legal.call === t.seats[0].stack
  return (
    <View className="actions">
      {legal.canRaise && !dragging && (
        <View className="presets">
          {presets.map((n) => (
            <View
              className="preset"
              hoverClass="down"
              key={n}
              onClick={() => send({ kind: 'raise', to: n })}
            >
              {n}
            </View>
          ))}
        </View>
      )}
      <View
        className="action fold"
        hoverClass="down"
        onClick={() => send({ kind: 'fold' })}
      >
        <Text>弃牌</Text>
        <Text className="minor">{seconds} 秒</Text>
      </View>
      {extend && (
        <View className="hint extend" onClick={extend}>
          +30s
        </View>
      )}
      {legal.canRaise && <Raise table={t} send={send} drag={drag} />}
      <View
        className={'action call ' + (all ? 'warning' : '')}
        hoverClass="down"
        onClick={() =>
          all && !confirm ? setConfirm(true) : send({ kind: 'call' })
        }
      >
        <Text>
          {all
            ? confirm
              ? '确认全下'
              : '跟注全下'
            : legal.call
            ? '跟注'
            : '过牌'}
        </Text>
        {!!legal.call && <Text className="minor">{legal.call}</Text>}
      </View>
      {hint && (
        <View className="hint" onClick={hint}>
          AI 建议
        </View>
      )}
    </View>
  )
}
function openingDelay(s: Session) {
  if (!s.table.revision)
    return dealDuration(s.table.seats.length) + holeFlipMs + holeStaggerMs
  return boardDelay(s.fromBoard, s.table.board.length)
}
function boardDelay(from: number, n: number) {
  if (n === from) return 0
  return (
    (n > 3 ? 900 * Math.max(0, n - 1 - Math.max(2, from - 1)) : 0) +
    boardTiming(n - 1).flip +
    holeFlipMs +
    50
  )
}
export default function Arena({
  online,
  stream,
  watching,
  privacy,
  top,
  s,
  visible,
  leave,
  change,
  again,
  configure,
  name,
  avatar,
  preferences,
}: Props) {
  const t = s.table,
    hero = t.seats[0],
    done = t.street === 'done',
    n = t.seats.length
  const [people, showPeople] = useState(false)
  const muted = !!stream?.muted
  const audience =
    stream && (watching || s.settings.public) ? stream.people : undefined
  const ranked = s.settings.ranked
  const promotion = online?.info?.promotion
  const rankDone =
    !!ranked &&
    (!online?.info?.entry?.joined || online.info.entry.hands >= rankLimit)
  const [panel, setPanel] = useState('')
  const [ready, setReady] = useState(-1)
  const [extraReveal, showAll] = useState(false)
  const reveal = s.settings.reveal || extraReveal
  const [extraRunout, showRest] = useState(false)
  const runout = s.settings.runout || extraRunout
  const [seconds, clock] = useState(30)
  const [selected, select] = useState(0)
  const submitted = useRef(-1)
  const paused = !!panel || !visible || (people && !watching)
  const open = ready === t.revision,
    ended = done && open
  function send(a: Action, timeout = false) {
    if (
      paused ||
      !open ||
      done ||
      t.actor !== 0 ||
      submitted.current === t.revision
    )
      return
    if (watching) return
    if (online) {
      void online.command('act', {
        hand: s.id,
        revision: t.revision,
        action: a,
      })
      return
    }
    clock(30)
    submitted.current = t.revision
    change(step(s, a, timeout))
  }
  useEffect(() => {
    if (paused) return
    if (!open) {
      const id = setTimeout(() => setReady(t.revision), openingDelay(s))
      return () => clearTimeout(id)
    }
    if (!online && !watching && t.actor > 0) {
      const id = setTimeout(() => change(step(s, botMove(s))), 850)
      return () => clearTimeout(id)
    }
  }, [s, paused, open])
  useEffect(() => {
    if (!open || paused || done || t.actor !== 0) return
    if (watching) return
    if (online) {
      const until = online.info?.deadline
      if (!until) return
      const count = () =>
        clock(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
      count()
      const timer = setInterval(count, 500)
      return () => clearInterval(timer)
    }
    if (seconds <= 0) {
      send({ kind: options(t).call ? 'fold' : 'call' }, true)
      return
    }
    const timer = setTimeout(() => clock((n) => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [open, paused, online ? 0 : seconds, t, online?.info?.deadline])
  useEffect(() => {
    if (
      !ended ||
      paused ||
      watching ||
      rankDone ||
      (online && promotion != null)
    )
      return
    const extra = runout && t.board.length < 5 ? 3200 : 0
    const timer = setTimeout(again, 5500 + extra)
    return () => clearTimeout(timer)
  }, [ended, paused, runout, reveal, s, rankDone, promotion])
  const showAt = (i: number) =>
    done &&
    !!t.seats[i].hole.length &&
    (reveal ||
      (!t.seats[i].folded && t.seats.filter((p) => !p.folded).length > 1))
  const left = ended && runout ? s.remaining ?? undealtBoard(t) : []
  const [winners, setWinners] = useState<Map<number, number>>()
  useEffect(() => {
    if (!ended) return
    const prizes = victoryAwards(t.awards)
    if (!prizes.size) return
    // Arena is keyed by hand. Only the automatic runout delays settlement.
    if (!left.length) {
      setWinners(prizes)
      return
    }
    const delay = boardDelay(t.board.length, t.board.length + left.length)
    const timer = setTimeout(() => setWinners(prizes), delay)
    return () => clearTimeout(timer)
  }, [ended])
  const lost =
    ended &&
    !watching &&
    !hero.folded &&
    t.board.length === 5 &&
    hero.stack < s.settings.stack
  const best = lost ? bestFiveKeys(hero.hole, t.board) : new Set<string>()
  const highlight = t.board.filter((c) => best.has(keyOf(c))).slice(0, 3)
  const paid = (i: number) =>
    t.seats[i].stack -
    (done && !open
      ? t.awards
          .flatMap((a) => a.shares)
          .filter((h) => h.seat === i)
          .reduce((sum, x) => sum + x.amount, 0)
      : 0)
  const balance = (i: number) => {
    const delta = paid(i) - s.settings.stack
    return (
      <View className="balance">
        {(t.big === i || t.small === i) && !ended && (
          <Text className={'blind ' + (t.big === i ? 'big' : '')}>
            {t.big === i ? '大盲' : '小盲'}
          </Text>
        )}
        {paid(i)}
        {ended && !!delta && (
          <Text className={delta > 0 ? 'win' : 'loss'}>
            {delta > 0 ? ' +' : ' '}
            {delta}
          </Text>
        )}
      </View>
    )
  }
  const selectedSeat = t.seats[selected]
  const botId = s.settings.bots[selected - 1]
  const [topic, setTopic] = useState('回应')
  function visit(i: number) {
    if (watching || (done && !ended)) return
    select(i)
    setTopic('回应')
    setPanel('player')
  }
  const firstRaise = s.moves.findIndex(
    (m) => m.kind === 'raise' && m.player !== '我',
  )
  const speaker =
    firstRaise >= 0
      ? t.seats.findIndex((p) => p.name === s.moves[firstRaise].player)
      : -1
  // The header never overlaps the board or the slider. Keep chatter sparse.
  const line = watching
    ? done
      ? '本手结束'
      : t.last
      ? (t.last.seat ? playerName(t.seats[t.last.seat].name) : name) +
        ' · ' +
        { raise: '加注', call: '跟注', check: '过牌', fold: '弃牌' }[
          t.last.kind
        ] +
        (t.last.amount || '')
      : '正在发牌'
    : ended
    ? '点头像看回应 · 复盘可逐步回看'
    : speaker > 0 &&
      s.number % 3 === 1 &&
      open &&
      firstRaise >= s.moves.length - 2
    ? playerName(t.seats[speaker].name) +
      ' · ' +
      voice(s.settings.bots[speaker - 1], 'raise')
    : s.moves.length === 0 || s.number === 1
    ? '点对手头像，聊聊打法'
    : '底池 ' +
      pool(t) +
      ' · ' +
      (open && t.actor >= 0
        ? t.actor === 0
          ? '等待你的操作'
          : playerName(t.seats[t.actor].name) + ' 思考中'
        : '发牌中')

  return (
    <View className="arena" style={{ paddingTop: top + 'px' }}>
      <View className="bar">
        <View
          className="tool menu"
          onClick={() => (watching ? leave() : setPanel('menu'))}
        >
          {watching ? '‹' : '☰'}
        </View>
        <View className="grow table-caption">
          <View>
            {watching ? '围观中 · ' : ''}
            {levelLabel(s.settings.level, ranked)} · 第 {s.number} 手
          </View>
          <View className="table-line">
            {stream?.status && audience ? stream.status : line}
          </View>
        </View>
        {audience ? (
          <View className="live-faces" onClick={() => showPeople(true)}>
            {audience.list.slice(0, 3).map((v) => (
              <Avatar
                key={v.id}
                id={0}
                src={'/media/portraits/' + v.avatar + '.jpg'}
              />
            ))}
            <Text>{audience.count} 人围观</Text>
          </View>
        ) : (
          !watching && (
            <>
              <View
                className="tool log"
                onClick={() => {
                  if (!done || ended) setPanel('history')
                }}
              >
                <Icon name="clock" />
              </View>
              <View className="tool" onClick={() => setPanel('settings')}>
                <Icon name="settings" />
              </View>
            </>
          )
        )}
      </View>
      <View className="field">
        <View className="felt">
          <View className="seam" />
        </View>
        <View className="watermark">AI POKER TABLE</View>
        <View className={winners ? 'pot paid-out' : 'pot'}>
          <View className="chip" />
          底池 <Text>{pool(t)}</Text>
        </View>
        <View className="board">
          {[...t.board, ...left].map((c, i) => (
            <BoardCard
              key={keyOf(c)}
              card={c}
              index={i}
              from={i < t.board.length ? s.fromBoard : t.board.length}
              highlight={highlight.includes(c)}
              extra={i >= t.board.length}
            />
          ))}
        </View>
        {s.settings.bots.map((id, k) => {
          const i = k + 1,
            [x, y] = positions[n - 1][k],
            seat = t.seats[i],
            show = showAt(i)
          return (
            <View
              key={i}
              className={'seat ' + (seat.folded && !show ? 'folded' : '')}
              style={{ left: x + '%', top: y + '%' }}
              onClick={() => visit(i)}
            >
              <Text
                className={
                  playerName(seat.name).length > 8
                    ? 'nickname long-name'
                    : 'nickname'
                }
              >
                {playerName(seat.name)}
              </Text>
              <View
                id={'ring-' + i}
                className={'ring ' + (open && t.actor === i ? 'acting' : '')}
              >
                <Avatar id={id + 1} />
                {winners?.has(i) && <Victory />}
                {t.dealer === i && <View className="dealer">D</View>}
              </View>
              {balance(i)}
              {(!seat.folded || show) && (
                <Pocket table={t} id={i} show={show} x={x} y={y} />
              )}
              {!done &&
                (seat.folded || seat.round > 0 || t.last?.seat === i) && (
                  <View className={'bet ' + (x > 50 ? 'toLeft' : '')}>
                    {seat.folded ? '弃牌' : seat.round || '过牌'}
                  </View>
                )}
            </View>
          )
        })}
        <View className="hero">
          <View className="rank">
            {open &&
              !!hero.hole.length &&
              currentHandLabel(hero.hole, t.board, 'category')}
          </View>
          <View id="ring-0" className="ring" onClick={() => visit(0)}>
            <Avatar id={0} src={avatar} />
            {winners?.has(0) && <Victory />}
            {t.dealer === 0 && <View className="dealer">D</View>}
          </View>
          <Pocket table={t} id={0} show={!!hero.hole.length} x={50} y={92} />
          <Text className="nickname">
            {name}
            {hero.folded ? ' · 已弃牌' : ''}
          </Text>
          {balance(0)}
        </View>
        {!watching && open && !paused && t.actor === 0 && (
          <Actions
            key={t.revision}
            t={t}
            send={send}
            seconds={seconds}
            extend={
              ranked || online?.info?.extended
                ? undefined
                : () =>
                    online
                      ? void online.command('extend', {
                          hand: s.id,
                          revision: t.revision,
                        })
                      : clock((n) => n + 30)
            }
            hint={ranked ? undefined : () => setPanel('hint')}
          />
        )}
        {winners && <Payout winners={winners} />}
        {stream && !muted && (
          <View className="live-burst">
            {Object.entries(stream.counts).map(([id, n]) => (
              <Text key={id}>
                {reactions[Number(id)]} ×{n}{' '}
              </Text>
            ))}
          </View>
        )}
        {watching && stream && (
          <View className="finished">
            {ended && (
              <View className="result">
                {outcomeText(result(t)).replace('我', name)}
              </View>
            )}
            <View className="endBtns">
              {reactions.map((v, i) => (
                <View key={v} onClick={() => stream.react(i)}>
                  {v}
                </View>
              ))}
            </View>
          </View>
        )}
        {ended && !watching && (
          <View className="finished">
            <View className="result">
              {promotion != null
                ? '已解锁' + levelLabel(promotion) + ' 场'
                : rankDone
                ? '本周排位已结束'
                : outcomeText(result(t))}
            </View>
            <View className="endBtns">
              {!reveal && <View onClick={() => showAll(true)}>看全桌手牌</View>}
              {!runout && t.board.length < 5 && (
                <View onClick={() => showRest(true)}>看剩余公牌</View>
              )}
              <View onClick={() => setPanel('history')}>复盘</View>
              <View
                className="next"
                onClick={rankDone || s.settings.level == null ? leave : again}
              >
                {rankDone || s.settings.level == null ? '回大厅' : '下一手'}
              </View>
            </View>
            {!!left.length && (
              <View className="remaining">虚线标记为未发公牌</View>
            )}
          </View>
        )}
      </View>
      {people && audience && (
        <People
          people={audience}
          close={() => showPeople(false)}
          muted={muted}
          mute={() => stream?.mute(!muted)}
        />
      )}
      {!!panel && (
        <View className="shade" onClick={() => setPanel('')}>
          <View className="dialog" onClick={(e) => e.stopPropagation()}>
            <View className="line">
              <Text className="title">
                {
                  {
                    menu: '牌桌菜单',
                    history: '本手记录',
                    settings: '牌桌设置',
                    hint: 'AI 建议',
                    player: '玩家资料',
                  }[panel]
                }
              </Text>
              <View className="dismiss" onClick={() => setPanel('')}>
                ×
              </View>
            </View>
            <ScrollView className="dialogBody" scrollY>
              {panel === 'history' && <Report entry={logEntry(s)} />}
              {panel === 'menu' && (
                <View className="group">
                  {!!audience && (
                    <Row
                      title="牌桌设置"
                      onClick={() => setPanel('settings')}
                    />
                  )}
                  {!!audience && (
                    <Row title="本手记录" onClick={() => setPanel('history')} />
                  )}
                  <Row title="回到牌桌" onClick={() => setPanel('')} />
                  <Row
                    title="返回大厅"
                    sub={
                      done
                        ? '记录已保存在本机'
                        : online
                        ? '离开后仍计时，超时自动过牌或弃牌'
                        : '保留当前进度'
                    }
                    onClick={leave}
                  />
                </View>
              )}
              {panel === 'settings' && (
                <View className="group">
                  <Row
                    title="经典德州"
                    sub={
                      '桌号 ' +
                      tableCode(s.tableId ?? s.id) +
                      ' · ' +
                      levelLabel(s.settings.level, ranked) +
                      ' · 初始积分 ' +
                      s.settings.stack
                    }
                  />
                  {online && !ranked && (
                    <Row
                      title={s.settings.public ? '关闭围观' : '允许围观'}
                      sub="公开游戏昵称、内置头像与桌面行动"
                      onClick={privacy}
                    />
                  )}
                  {s.settings.bots.map((i) => (
                    <Row
                      key={i}
                      title={
                        playerName(roster[i].name) + ' · ' + roster[i].style
                      }
                      sub={roster[i].note}
                    />
                  ))}
                  <Row
                    title={'局末看全桌手牌 · ' + (reveal ? '开' : '关')}
                    onClick={() => {
                      showAll(false)
                      preferences({ ...s.settings, reveal: !reveal })
                    }}
                  />
                  <Row
                    title={'局末看剩余公牌 · ' + (runout ? '开' : '关')}
                    onClick={() => {
                      showRest(false)
                      preferences({ ...s.settings, runout: !runout })
                    }}
                  />
                  {ended && !ranked && (
                    <Row title="重新选择对手" onClick={configure} />
                  )}
                </View>
              )}
              {panel === 'player' && (
                <View className="group">
                  <Row
                    title={selected ? playerName(selectedSeat.name) : name}
                    sub={
                      selected
                        ? roster[s.settings.bots[selected - 1]].note
                        : '本人'
                    }
                  >
                    <Avatar
                      id={selected ? s.settings.bots[selected - 1] + 1 : 0}
                      src={selected ? undefined : avatar}
                    />
                  </Row>
                  {!!selected && (
                    <View className="player-chat">
                      <View className="choices">
                        {['回应', '打个招呼', '怎么看我'].map((item) => (
                          <View
                            key={item}
                            className={
                              'choice ' + (topic === item ? 'selected' : '')
                            }
                            onClick={() => setTopic(item)}
                          >
                            {item}
                          </View>
                        ))}
                      </View>
                      <View className="talk">
                        <View className="muted">
                          AI 模拟 · {roster[botId].style}
                        </View>
                        {topic === '怎么看我'
                          ? readNote(s.reads?.[botId])
                          : topic === '打个招呼'
                          ? voice(botId, 'hello')
                          : reaction(s, selected)}
                      </View>
                    </View>
                  )}
                  {(!selected || showAt(selected)) && (
                    <Row
                      title={currentHandLabel(
                        selectedSeat.hole,
                        open ? t.board : [],
                      )}
                      sub={selectedSeat.folded ? '已弃牌' : ''}
                    />
                  )}
                </View>
              )}
              {panel === 'hint' && !done && t.actor === 0 && (
                <View className="prompt">
                  {options(t).call
                    ? '跟注需要 ' +
                      options(t).call +
                      '，按当前可争夺底池计算，至少需要约 ' +
                      Math.round(price(t) * 1000) / 10 +
                      '% 的摊牌权益。还需考虑后续下注。'
                    : '目前可以免费过牌。主动下注前，先考虑哪些更弱的牌会跟注。'}
                  当前牌型为{currentHandLabel(hero.hole, t.board)}。
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  )
}
