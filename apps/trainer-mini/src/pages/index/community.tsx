import { useEffect, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Picker, Input, ScrollView } from '@tarojs/components'
import type { Account } from '../../auth'
import {
  levels,
  levelLabel,
  provinces,
  rankLimit,
  rankMin,
  emptyProgress,
  type Progress,
} from '../../league'
import {
  api,
  configured,
  canLocate,
  toast,
  type League,
  type Board,
  type Room,
  type Audience,
} from '../../network'
import { Avatar, Icon } from './shared'
import './community.css'

const signed = (v: number) => (v > 0 ? '+' : '') + v.toLocaleString('en-US')
export function Tiers({
  progress = emptyProgress(),
  selected,
  choose,
  create,
}: {
  progress?: Progress
  selected: number
  choose: (i: number) => void
  create: () => void
}) {
  const current = progress.unlocked,
    rule = levels[current],
    stat = progress.stats[current]
  function pick(i: number) {
    if (i <= current) {
      choose(i)
      return
    }
    const prev = levels[i - 1]
    void Taro.showModal({
      title: '解锁' + levels[i].name + '场',
      content:
        '在' +
        prev.name +
        '场完成 ' +
        prev.hands +
        ' 手，最近 ' +
        prev.window +
        ' 手净胜达到 ' +
        prev.goal +
        ' 分。解锁后永久保留。',
      showCancel: false,
    })
  }
  return (
    <View className="shortcut blue create" onClick={create}>
      <View className="line">
        <Text className="strong">创建对战桌</Text>
        <View className="quick-start">
          选择 AI <Icon name="arrow" />
        </View>
      </View>
      <View className="tier-set">
        {levels.map((l, i) => (
          <View
            key={i}
            className={
              'tier ' +
              (i === selected
                ? 'tier-current'
                : i > current
                ? 'tier-locked'
                : '')
            }
            onClick={(e) => {
              e.stopPropagation()
              pick(i)
            }}
          >
            <View>
              {l.name}场 {i > current && <Text className="lock-mark" />}
            </View>
            <View className="tier-number">
              {l.big / 2} / {l.big}
            </View>
          </View>
        ))}
      </View>
      {current < 2 ? (
        <View
          className="tier-caption"
          onClick={(e) => {
            e.stopPropagation()
            pick(current + 1)
          }}
        >
          <View className="line">
            <Text>解锁{levels[current + 1].name}场</Text>
            <Text>
              {Math.min(stat.hands, rule.hands)}/{rule.hands} 手　净胜{' '}
              {signed(stat.net)}/{rule.goal}
            </Text>
          </View>
          <View className="meter">
            <View
              style={{
                width:
                  Math.max(
                    0,
                    Math.min(1, stat.hands / rule.hands, stat.net / rule.goal),
                  ) *
                    100 +
                  '%',
              }}
            />
          </View>
        </View>
      ) : (
        <View className="tier-caption">全部等级已解锁</View>
      )}
    </View>
  )
}
export function Rooms({
  mine,
  watch,
  visible,
}: {
  mine?: string
  watch: (r: Room) => void
  visible: boolean
}) {
  const [tier, pick] = useState(-1),
    [page, next] = useState(0)
  const [data, show] = useState<{ rows: Room[]; total: number }>()
  const [error, fail] = useState(false)
  const [nonce, refresh] = useState(0)
  useEffect(() => {
    if (!configured || !visible) return
    let alive = true,
      running = false
    async function read(initial = false) {
      if (running) return
      running = true
      try {
        const result = await api<{ rows: Room[]; total: number }>(
          'rooms?page=' + page + (tier < 0 ? '' : '&level=' + tier),
        )
        if (!alive) return
        if (page && result.total <= page * 20) {
          next(0)
          return
        }
        show((previous) => {
          if (!previous || initial) return result
          const existing = new Map(result.rows.map((r) => [r.room, r]))
          const rows: Room[] = []
          for (const r of previous.rows) {
            const fresh = existing.get(r.room)
            if (fresh) {
              rows.push(fresh)
              existing.delete(r.room)
            }
          }
          return { total: result.total, rows: [...rows, ...existing.values()] }
        })
        fail(false)
      } catch {
        if (alive) fail(true)
      } finally {
        running = false
      }
    }
    void read(true)
    const timer = setInterval(() => void read(), 10000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [tier, page, nonce, visible])
  return (
    <>
      <View className="heading line">
        <View>
          正在对战{' '}
          <Text className="muted">
            {data ? ' · ' + data.total + ' 桌' : ''}
          </Text>
        </View>
        <Text className="tiny-link" onClick={() => refresh(nonce + 1)}>
          刷新
        </Text>
      </View>
      <View className="tier-filter">
        {['全部', '入门', '进阶', '高阶'].map((l, i) => (
          <View
            key={l}
            className={tier === i - 1 ? 'picked-tier' : ''}
            onClick={() => {
              if (tier !== i - 1) {
                show(undefined)
                pick(i - 1)
                next(0)
              }
            }}
          >
            {l}
          </View>
        ))}
      </View>
      <View className="group">
        {(!data?.rows.length || error) && (
          <View className="quiet">
            {!configured
              ? '在线服务尚未配置'
              : error
              ? '加载失败，请刷新'
              : !data
              ? '正在获取牌桌…'
              : '暂时没有公开对局'}
          </View>
        )}
        {data?.rows.map((r) => (
          <View
            key={r.room}
            className="row public-room"
            onClick={() => watch(r)}
          >
            <Avatar id={0} src={'/media/portraits/' + r.avatar + '.jpg'} />
            <View className="grow">
              <View className="strong room-title">
                {r.name}{' '}
                <Text className="tiny-level">{levelLabel(r.level)}</Text>
              </View>
              <View className="muted">
                第 {r.number} 手 · {r.bots} 位 AI · {r.count} 人围观
              </View>
            </View>
            <View className="watch-action">
              {mine === r.room ? '返回' : '围观'}
            </View>
          </View>
        ))}
      </View>
      {!!data && data.total > 20 && (
        <Pages page={page} count={Math.ceil(data.total / 20)} change={next} />
      )}
    </>
  )
}
function Pages({
  page,
  count,
  change,
}: {
  page: number
  count: number
  change: (n: number) => void
}) {
  return (
    <View className="line pages">
      <Text onClick={() => page && change(page - 1)}>上一页</Text>
      <Text>
        {page + 1} / {count}
      </Text>
      <Text onClick={() => page + 1 < count && change(page + 1)}>下一页</Text>
    </View>
  )
}
function stamp(ms: number) {
  const d = new Date(ms + 28800000)
  return d.getUTCMonth() + 1 + '月' + d.getUTCDate() + '日'
}
export function Ranking({
  account,
  league,
  visible,
  name,
  login,
  play,
  prompt,
}: {
  account?: Account
  league: League
  visible: boolean
  name: string
  login: () => void
  play: () => void
  prompt: boolean
}) {
  const [board, set] = useState<Board>(),
    [page, next] = useState(0),
    [error, fail] = useState(false)
  const [editing, edit] = useState(prompt),
    [nickname, rename] = useState(
      name === '我' ? '牌友' + (account?.uid.slice(0, 4) || '') : name,
    )
  const [area, select] = useState(''),
    [pending, busy] = useState(false)
  const [rules, toggle] = useState(false),
    [nonce, refresh] = useState(0)
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    [],
  )
  const entry = league.info?.entry
  useEffect(() => {
    if (!configured || !visible) return
    let live = true
    async function read() {
      try {
        const data = await api<Board>('board?page=' + page, account)
        if (live) {
          if (data.week !== league.info?.week && account) void league.refresh()
          if (!data.rows.length && page) next(0)
          set(data)
          fail(false)
        }
      } catch {
        if (live) fail(true)
      }
    }
    void read()
    const timer = setInterval(read, 60000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [account?.token, visible, page, entry?.joined, entry?.hands, nonce])
  async function locate() {
    if (pending) return
    busy(true)
    try {
      const loc = await Taro.getFuzzyLocation({ type: 'gcj02' })
      const { province } = await api<{ province: string }>('game', account, {
        op: 'province',
        lat: loc.latitude,
        lng: loc.longitude,
      })
      const value = provinces.find((v) => province.startsWith(v))
      if (!value) throw Error()
      if (alive.current) select(value)
    } catch {
      if (alive.current) toast('定位未完成，可手动选择或隐藏')
    } finally {
      if (alive.current) busy(false)
    }
  }
  async function enroll() {
    if (!account) {
      login()
      return
    }
    const v = await league.command('join', {
      consent: true,
      name: nickname,
      province: area,
      week: board?.week ?? league.info?.week,
    })
    if (v) {
      edit(false)
      next(0)
      toast('已参与本周榜单')
    }
  }
  async function withdraw() {
    const choice = await Taro.showModal({
      title: '退出本周榜单？',
      content: '公开信息将被撤下，本周重新加入仍保留原成绩和已用手数。',
    })
    if (choice.confirm)
      await league.command('withdraw', { week: league.info?.week })
  }
  const joined = entry?.joined && (!board || league.info?.week === board.week)
  const playing =
    league.info?.session?.settings.ranked &&
    league.info.session.table.street !== 'done'
  const rows = board?.rows ?? []
  return (
    <View>
      <View className="line weekly-head">
        <Text>全国周榜</Text>
        <Text className="tiny-link" onClick={() => toggle(!rules)}>
          {rules ? '收起' : '榜单规则'}
        </Text>
      </View>
      <View className="line muted">
        <Text>
          {board
            ? stamp(board.week) + ' — ' + stamp(board.end - 1)
            : '北京时间每周一更新'}
        </Text>
        <Text onClick={() => refresh(nonce + 1)}>前 500 名 · 刷新</Text>
      </View>
      {rules && (
        <View className="group rule-text">
          每周一零点重置，每周自愿参加。统一 1/2，初始 100 分，固定三名
          AI，不提供局中建议或围观。按发牌时间归周，完成 20 手上榜，最多 100
          手。净胜、手数高者优先，再按达成时间先后排序。同一时刻按稳定账号顺序。掉线仍会结算。仅模拟积分，无奖励。
        </View>
      )}
      {!page && rows.length > 0 && (
        <View className="podium">
          {[1, 0, 2].map((i) => {
            const r = rows[i]
            return (
              <View key={i} className={'podium-place place-' + i}>
                <View className="medal">{i + 1}</View>
                <View className="short-name">{r?.name || '虚位以待'}</View>
                <View className="podium-sub">{r?.province || '—'}</View>
                <View className="podium-points">{r ? signed(r.net) : '—'}</View>
              </View>
            )
          })}
        </View>
      )}
      <View className="group standings">
        <View className="board-row muted">
          <Text>排名</Text>
          <Text>游戏昵称</Text>
          <Text>省份</Text>
          <Text>净胜积分</Text>
        </View>
        {(!rows.length || error) && (
          <View className="quiet">
            {!configured
              ? '在线服务尚未配置'
              : error
              ? '榜单加载失败，请刷新'
              : !board
              ? '正在获取榜单…'
              : '本周还没有达标的玩家'}
          </View>
        )}
        {rows.slice(page ? 0 : 3).map((r) => (
          <View key={r.rank} className={'board-row ' + (r.mine ? 'own' : '')}>
            <Text>{r.rank}</Text>
            <Text className="short-name">{r.name}</Text>
            <Text>{r.province || '—'}</Text>
            <Text>{signed(r.net)}</Text>
          </View>
        ))}
      </View>
      {board && board.total > 50 && (
        <Pages
          page={page}
          count={Math.min(10, Math.ceil(board.total / 50))}
          change={next}
        />
      )}
      {!joined && (
        <View className="footnote">
          每周 {rankLimit} 手 · 满 {rankMin} 手上榜 · 不影响房间等级
        </View>
      )}
      {editing && account && !joined && (
        <View className="shade">
          <View className="dialog enroll">
            <View className="line">
              <Text className="title">参与本周排行榜</Text>
              <Text className="dismiss" onClick={() => edit(false)}>
                ×
              </Text>
            </View>
            <View className="muted">
              本周会公开游戏昵称、所选省份、排名与战绩。可随时退出并撤下展示。省份可隐藏。
            </View>
            <Input
              className="group public-input"
              value={nickname}
              placeholder="游戏昵称"
              maxlength={12}
              onInput={(e) => rename(e.detail.value)}
            />
            <View className="line">
              <Picker
                mode="selector"
                range={['隐藏省份', ...provinces]}
                value={provinces.indexOf(area) + 1}
                onChange={(e) =>
                  select(provinces[Number(e.detail.value) - 1] || '')
                }
              >
                <View className="choice">{area || '隐藏省份'}　⌄</View>
              </Picker>
              {canLocate && (
                <View className="tiny-link" onClick={locate}>
                  {pending ? '识别中…' : '授权识别省份'}
                </View>
              )}
            </View>
            {canLocate && (
              <View className="muted">
                自愿使用一次模糊定位，坐标交由腾讯位置服务解析，不保存在对战数据库。
              </View>
            )}
            <View
              className="primary"
              onClick={() => !pending && !league.busy && enroll()}
            >
              同意公开并参与
            </View>
          </View>
        </View>
      )}
      <View className="weekly-dock">
        {joined && entry ? (
          <>
            <View className="line">
              <Text>
                {board?.rank
                  ? '全国第 ' + board.rank + ' 名'
                  : entry.hands < rankMin
                  ? '还差 ' + (rankMin - entry.hands) + ' 手上榜'
                  : '等待刷新'}{' '}
                · {signed(entry.net)} 分
              </Text>
              <Text className="tiny-link" onClick={withdraw}>
                退出榜单
              </Text>
            </View>
            <View className="muted">
              {entry.hands} / {rankLimit} 手{' '}
              {board?.cut != null
                ? ' · 第 500 名 ' + signed(board.cut) + ' 分'
                : ''}
            </View>
            <View
              className="primary"
              onClick={() => (playing || entry.hands < rankLimit) && play()}
            >
              {playing
                ? '继续排位'
                : entry.hands >= rankLimit
                ? '本周已完成'
                : '开始排位 · 1/2'}
            </View>
          </>
        ) : (
          <View
            className="primary"
            onClick={() => (account ? edit(true) : login())}
          >
            参与本周排行榜
          </View>
        )}
      </View>
    </View>
  )
}
export function People({
  people,
  close,
  muted,
  mute,
}: {
  people: Audience
  close: () => void
  muted: boolean
  mute: () => void
}) {
  return (
    <View className="shade audience-shade" onClick={close}>
      <View className="audience-sheet" onClick={(e) => e.stopPropagation()}>
        <View className="line">
          <Text className="title">正在围观 · {people.count}</Text>
          <Text className="dismiss" onClick={close}>
            ×
          </Text>
        </View>
        <ScrollView scrollY className="audience-scroll">
          {people.list.map((p) => (
            <View key={p.id} className="row">
              <Avatar id={0} src={'/media/portraits/' + p.avatar + '.jpg'} />
              <Text>{p.name}</Text>
            </View>
          ))}
          {!people.count && <View className="quiet">暂时没有人围观</View>}
          {people.count > 50 && <View className="muted">仅展示最近 50 人</View>}
        </ScrollView>
        <View className="choice" onClick={mute}>
          {muted ? '恢复互动' : '屏蔽互动'}
        </View>
      </View>
    </View>
  )
}
