import { playerName, previewing } from '../../player-display'
import { useEffect, useRef, useState } from 'react'
import { View, Text, ScrollView, Switch } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { defaults, roster, type Session, type Settings } from '../../training'
import { Avatar, Row, Icon } from './shared'
import Profile, { type Identity } from './profile'
import { type Entry, recordHand } from '../../history'
import History from './history'
import { choices, groups, maxBots, type Group } from '../../roster'
import { lineup, lineups } from '../../opponents'
import Arena from './arena'
import { Tiers, Rooms, Ranking } from './community'
import { levelLabel, levels } from '../../league'
import { useLeague, useStream, toast, type Room } from '../../network'

import { archiveKey, rememberKey, type Account } from '../../auth'
import { signIn, revoke } from '../../wechat'
type Data = Identity & {
  watched?: boolean
  settings: Settings
  history: Entry[]
  active?: Session
}
function load(storeKey: string): Data {
  const saved = Taro.getStorageSync<Data>(storeKey)
  if (!saved) return { settings: defaults, history: [], name: '我' }
  const { settings, history, name, active, avatar, wechatPhoto } = saved
  return {
    settings,
    history,
    watched: saved.watched,
    name,
    ...(avatar ? { avatar } : {}),
    ...(wechatPhoto ? { wechatPhoto } : {}),
    ...(active ? { active } : {}),
  }
}
function Setup({
  initial,
  start,
}: {
  initial: Settings
  start: (s: Settings) => void
}) {
  const [settings, set] = useState(initial)
  const { bots, stack } = settings
  const [group, setGroup] = useState<Group>('全部')
  function toggle(index: number) {
    if (!bots.includes(index) && bots.length >= maxBots) {
      Taro.showToast({ title: '最多选 6 位，请先移除一位', icon: 'none' })
      return
    }
    set({
      ...settings,
      bots: bots.includes(index)
        ? bots.filter((i) => i !== index)
        : [...bots, index],
    })
  }
  return (
    <View>
      <View className="group editor">
        <View className="line">
          <Text className="pill">{levelLabel(settings.level)}</Text>
          <Text className="muted">每手初始积分 {stack}</Text>
        </View>
        <Row
          title="允许围观"
          sub="公开游戏昵称、内置头像与桌面行动，观众无法操作"
        >
          <Switch
            color="#1f56d0"
            checked={!!settings.public}
            onChange={(e) => set({ ...settings, public: e.detail.value })}
          />
        </Row>
      </View>
      <View className="heading line">
        <Text>AI 对战 · 共 {roster.length} 位</Text>
        <Text className="muted">
          已选 {bots.length} / {maxBots} 位
        </Text>
      </View>
      {previewing && (
        <View className="muted preview-note">本地预览 · 均为 AI 模拟对手</View>
      )}
      <View className="choices presets-row">
        {lineups.map((mode) => (
          <View
            className="choice"
            key={mode}
            hoverClass="down"
            onClick={() => {
              set({ ...settings, bots: lineup(mode, bots) })
              setGroup('全部')
            }}
          >
            {mode}
          </View>
        ))}
      </View>
      <View className="choices filters">
        {groups.map((item) => (
          <View
            key={item}
            className={'choice ' + (group === item ? 'selected' : '')}
            onClick={() => setGroup(item)}
          >
            {item}
          </View>
        ))}
      </View>
      <View className="line picked">
        <View className="row picked-list">
          {bots.map((i) => (
            <View key={i} className="pill chosen" onClick={() => toggle(i)}>
              <Avatar id={i + 1} />
              {playerName(roster[i].name)} ×
            </View>
          ))}
          {!bots.length && (
            <Text className="muted">选择 1 至 6 位对手，可跨风格搭配</Text>
          )}
        </View>
        {!!bots.length && (
          <Text
            className="clear-bots"
            onClick={() => set({ ...settings, bots: [] })}
          >
            清空
          </Text>
        )}
      </View>
      <View className="group">
        {choices(group).map(({ bot: b, index: i }) => (
          <View
            key={b.id}
            className="row opponent"
            hoverClass="down"
            onClick={() => toggle(i)}
          >
            <Avatar id={i + 1} />
            <View className="grow">
              <View className="strong">
                {playerName(b.name)} · {b.style}
              </View>
              <View className="muted">{b.note}</View>
            </View>
            <View className={'select ' + (bots.includes(i) ? 'on' : '')}>
              {bots.includes(i) ? '✓' : ''}
            </View>
          </View>
        ))}
      </View>
      <View className="heading">牌桌设置</View>
      <View className="group">
        {(['reveal', 'runout'] as const).map((k) => (
          <Row
            key={k}
            title={k === 'reveal' ? '局末默认看全桌手牌' : '局末默认看剩余公牌'}
          >
            <Switch
              color="#1f56d0"
              checked={settings[k]}
              onChange={(e) => set({ ...settings, [k]: e.detail.value })}
            />
          </Row>
        ))}
      </View>
      <View className="sticky">
        <View
          className={'primary start ' + (!bots.length ? 'disabled' : '')}
          onClick={() => bots.length && start(settings)}
        >
          {bots.length
            ? '开始对战 · ' + (bots.length + 1) + ' 人桌'
            : '请至少选择一位对手'}
        </View>
      </View>
    </View>
  )
}
type Screen =
  | 'home'
  | 'setup'
  | 'table'
  | 'history'
  | 'profile'
  | 'ranking'
  | 'watch'
const labels = {
  home: 'AI 对战',
  ranking: '排行榜',
  history: '历史',
  profile: '我的',
}
const tabs = ['home', 'ranking', 'history', 'profile'] as const
export default function Index() {
  const [page, go] = useState<Screen>('home')
  const [choice, pick] = useState<number>()
  const [watching, watch] = useState<Room>()
  const [prompt, ask] = useState(false)
  const [account, setAccount] = useState<Account>()
  const storeKey = archiveKey(account?.uid)
  const [data, update] = useState<Data>({
    settings: defaults,
    history: [],
    name: '我',
  })
  const latest = useRef(data)
  const [busy, setBusy] = useState(
    () => Taro.getStorageSync(rememberKey) === true,
  )
  const locking = useRef(false)
  const liveKey = useRef(archiveKey())
  const [message, notify] = useState('')
  function switchTo(profile: Data, who?: Account) {
    pick(undefined)
    if (!who || account) {
      watch(undefined)
      ask(false)
    }
    liveKey.current = archiveKey(who?.uid)
    latest.current = profile
    update(profile)
    setAccount(who)
    go('home')
  }
  function enter(target: Screen, profile: Data) {
    if (
      target === 'setup' &&
      profile.active &&
      profile.active.table.street !== 'done'
    ) {
      if (profile.active.settings.level != null) {
        toast('当前对局尚未结束，已返回牌桌')
        go('table')
        return
      }
      const key = liveKey.current
      Taro.showModal({
        title: '开始新的对战？',
        content: '当前未结束的这一手将被替换。',
        success: (r) => {
          if (r.confirm && key === liveKey.current) go('setup')
        },
      })
    } else go(target)
  }
  async function login(manual: boolean, target?: Screen, switching = false) {
    if (locking.current) return
    locking.current = true
    setBusy(true)
    notify('')
    try {
      const who = await signIn()
      const same = account?.uid === who.uid
      const key = archiveKey(who.uid)
      let profile = same ? latest.current : load(key)
      if (!same && !Taro.getStorageSync(key)) {
        const guest = load(archiveKey())
        if (
          manual &&
          !account &&
          (guest.active || guest.history.length || guest.name !== '我')
        ) {
          const choice = await Taro.showModal({
            title: '导入原游客档案？',
            content:
              '将原游客对局和进度复制到本机的当前微信账号。原档案仍会保留。',
            confirmText: '导入',
            cancelText: '新建档案',
          })
          if (choice.confirm) profile = guest
        }
        Taro.setStorageSync(key, profile)
      }
      Taro.setStorageSync(rememberKey, true)
      if (same) setAccount(who)
      else switchTo(profile, who)
      if (account && account.token !== who.token)
        void revoke(account.token).catch(() => {})
      if (target) enter(target, profile)
      if (switching && same)
        notify(
          '当前仍为同一个微信账号。请先在微信中切换账号，再重新进入小程序。',
        )
      else if (manual)
        Taro.showToast({
          title: switching ? '账号已切换' : '微信登录成功',
          icon: 'success',
        })
    } catch (e) {
      const reason = e instanceof Error ? e.message : ''
      const msg =
        reason === 'NOT_CONFIGURED'
          ? '微信登录服务尚未配置，暂时无法登录。'
          : reason === 'BUSY'
          ? '操作频繁，请稍后重试。'
          : '微信登录失败，请稍后重试。'
      if (account && (!switching || account.expiresAt <= Date.now()))
        switchTo({ settings: defaults, history: [], name: '我' })
      notify(msg)
      if (manual) Taro.showToast({ title: msg, icon: 'none' })
    } finally {
      locking.current = false
      setBusy(false)
    }
  }
  function navigate(target: Screen) {
    if (locking.current) return
    if (!account || account.expiresAt <= Date.now()) {
      void login(true, target)
      return
    }
    enter(target, latest.current)
  }
  function logout() {
    if (!account || locking.current) return
    try {
      Taro.removeStorageSync(rememberKey)
    } catch {
      Taro.showToast({ title: '退出失败，请重试', icon: 'none' })
      return
    }
    switchTo({ settings: defaults, history: [], name: '我' })
    notify('')
    void revoke(account.token).catch(() =>
      Taro.showToast({ title: '本机已退出，远端会话将自动过期', icon: 'none' }),
    )
  }
  const [visible, show] = useState(true)
  useEffect(() => {
    if (Taro.getStorageSync(rememberKey) === true) void login(false)
  }, [])
  useEffect(() => {
    if (!account || !visible) return
    const timer = setTimeout(() => {
      void login(false)
    }, Math.max(0, account.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [account, visible])
  useDidHide(() => show(false))
  useDidShow(() => {
    if (account && account.expiresAt <= Date.now()) void login(false)
    show(true)
  })
  useEffect(() => {
    Taro.setNavigationBarColor({
      frontColor: page === 'table' || page === 'watch' ? '#ffffff' : '#000000',
      backgroundColor:
        page === 'table' || page === 'watch' ? '#102344' : '#eef2f9',
    })
  }, [page])
  function save(patch: Partial<Data>) {
    if (!account || storeKey !== liveKey.current || locking.current) return
    const next = { ...latest.current, ...patch }
    latest.current = next
    update(next)
    try {
      Taro.setStorageSync(storeKey, next)
    } catch {
      Taro.showToast({ title: '空间不足，记录未保存', icon: 'none' })
    }
  }
  const { history, active } = data
  const top = Taro.getMenuButtonBoundingClientRect().bottom + 9
  const league = useLeague(account, visible, page, (v) => {
    if (!v.session) return
    const prev = latest.current
    const current = v.session
    if (
      prev.active &&
      prev.active.settings.level == null &&
      prev.active.table.street !== 'done' &&
      current.table.street === 'done'
    )
      return
    const same = prev.active?.id === current.id
    const savedSettings = same ? prev.active!.settings : current.settings
    const settings = {
      ...current.settings,
      reveal: savedSettings.reveal,
      runout: savedSettings.runout,
    }
    const session = { ...current, settings }
    const completed = session.table.street === 'done'
    save({
      active: session,
      ...(settings.ranked ? {} : { settings }),
      ...(completed ? { history: recordHand(prev.history, session) } : {}),
    })
  })
  const tier = Math.min(
    choice ?? data.settings.level ?? 0,
    league.info?.progress.unlocked ?? 0,
  )
  const spectating = page === 'watch'
  const stream = useStream(
    account,
    spectating
      ? watching?.room
      : page === 'table' && (league.info?.public || league.info?.deadline)
      ? league.info.room
      : undefined,
    spectating,
    visible && !busy,
    league,
  )
  const publicProfile = {
    name: data.name === '我' ? '牌友' + account?.uid.slice(0, 4) : data.name,
    avatar: Number(data.avatar?.match(/portraits\/(\d+)\.jpg/)?.[1] ?? 0),
  }
  async function play(settings: Settings, previous?: Session) {
    if (previous && previous.settings.level == null) {
      go('home')
      return
    }
    if (
      !previous &&
      active &&
      active.table.street !== 'done' &&
      active.settings.level != null
    ) {
      if (settings.ranked && !active.settings.ranked) toast('请先完成当前手牌')
      go('table')
      return
    }
    const v = await league.command(previous ? 'again' : 'start', {
      ...settings,
      ...(settings.public && !settings.ranked ? publicProfile : {}),
      ...(previous ? { hand: previous.id } : {}),
    })
    if (v?.session) {
      go('table')
      pick(undefined)
    } else if (previous?.settings.ranked) go('ranking')
  }
  function enterRoom(room: Room) {
    if (league.info?.room === room.room) {
      go('table')
      return
    }
    const join = () => {
      watch(room)
      navigate('watch')
    }
    if (account && data.watched) {
      join()
      return
    }
    Taro.showModal({
      title: '围观这场对战？',
      content:
        '你会以系统化名和内置头像出现在观众列表。只能围观和发送快捷表情，不可参与操作。',
      confirmText: '围观',
      success: (r) => {
        if (r.confirm) {
          if (account) save({ watched: true })
          join()
        }
      },
    })
  }
  const detail = page === 'setup'
  if (busy && !account)
    return (
      <View className="page login-wait">
        <View className="muted">正在验证微信身份…</View>
      </View>
    )
  if (spectating && account) {
    const view = stream.view
    if (!view)
      return (
        <View className="page login-wait">
          <View className="muted">{stream.status || '正在进入围观…'}</View>
          <View className="choice" onClick={() => go('home')}>
            返回大厅
          </View>
        </View>
      )
    return (
      <Arena
        key={'watch' + view.session.id}
        s={view.session}
        name={view.profile.name}
        avatar={'/media/portraits/' + view.profile.avatar + '.jpg'}
        top={top}
        visible={visible}
        leave={() => go('home')}
        change={() => {}}
        preferences={() => {}}
        configure={() => {}}
        again={() => {}}
        stream={stream}
        watching
      />
    )
  }
  if (page === 'table' && active && account)
    return (
      <Arena
        online={active.settings.level != null ? league : undefined}
        stream={active.settings.level != null ? stream : undefined}
        privacy={() =>
          void league.command('privacy', {
            public: !active.settings.public,
            ...publicProfile,
          })
        }
        name={data.name}
        avatar={data.avatar || data.wechatPhoto}
        key={active.id}
        top={top}
        s={active}
        visible={visible && !busy}
        leave={() => go('home')}
        change={(s) =>
          save(
            s.table.street === 'done'
              ? { active: s, history: recordHand(history, s) }
              : { active: s },
          )
        }
        preferences={(settings) =>
          save({
            active: { ...active, settings },
            ...(settings.ranked ? {} : { settings }),
          })
        }
        again={() => play(active.settings, active)}
        configure={() => go('setup')}
      />
    )
  return (
    <View className="page">
      <View className="safe" style={{ height: top + 'px' }} />
      {detail && (
        <View className="setup-back" onClick={() => go('home')}>
          <Icon name="back" />
          返回
        </View>
      )}
      <ScrollView className="scroll" scrollY key={page}>
        <View
          className={
            'content ' +
            (detail ? 'detail' : page === 'ranking' ? 'rank-content' : '')
          }
        >
          {page === 'home' && (
            <View>
              {account && active && active.table.street !== 'done' && (
                <View
                  className="group resume"
                  onClick={() => navigate('table')}
                >
                  <Row
                    title={'返回牌桌 · 第 ' + active.number + ' 手'}
                    sub={
                      levelLabel(
                        active.settings.level,
                        active.settings.ranked,
                      ) +
                      ' · ' +
                      active.table.seats.length +
                      ' 人'
                    }
                  >
                    <Text className="pill">进入牌桌 →</Text>
                  </Row>
                </View>
              )}
              <Tiers
                progress={account ? league.info?.progress : undefined}
                selected={tier}
                choose={pick}
                create={() => navigate('setup')}
              />
              <Rooms
                mine={league.info?.room}
                watch={enterRoom}
                visible={visible}
              />
            </View>
          )}
          {!account && page !== 'ranking' && (
            <View className="login-note">
              {page === 'history' && <View>登录后查看本机的对局记录</View>}
              {page === 'profile' && <View>登录后可设置头像和昵称</View>}
              <View
                className={
                  page === 'home' ? 'guest-link' : 'primary guest-login'
                }
                onClick={() => navigate(page)}
              >
                微信登录
              </View>
              {!!message && <View>{message}</View>}
            </View>
          )}
          {page === 'ranking' && (
            <Ranking
              key={storeKey}
              account={account}
              visible={visible}
              league={league}
              name={data.name}
              login={() => {
                ask(true)
                navigate('ranking')
              }}
              prompt={prompt}
              play={() =>
                void play({
                  ...data.settings,
                  level: 0,
                  ranked: true,
                  public: false,
                })
              }
            />
          )}
          {account && page === 'setup' && (
            <Setup
              key={tier}
              initial={{
                ...data.settings,
                level: tier,
                ranked: false,
                stack: levels[tier].big * 50,
              }}
              start={(s) => play(s)}
            />
          )}
          {account && page === 'history' && (
            <History key={storeKey} history={history} />
          )}
          {account && page === 'profile' && (
            <Profile
              key={storeKey}
              uid={account.uid}
              busy={busy}
              profile={data}
              message={message}
              save={save}
            />
          )}
        </View>
      </ScrollView>
      {account && page === 'profile' && (
        <View className="account-buttons">
          <View
            className="choice selected"
            onClick={() => void login(true, 'profile', true)}
          >
            {busy ? '登录中…' : '切换账号'}
          </View>
          <View className="choice signout" onClick={logout}>
            退出登录
          </View>
        </View>
      )}
      {!detail && (
        <View className="tabs">
          {tabs.map((p, i) => (
            <View
              key={p}
              className={'tab ' + (p === page ? 'current' : '')}
              onClick={() => {
                if (!busy) {
                  ask(false)
                  go(p)
                }
              }}
            >
              {p === 'ranking' ? (
                <View className="ranking-icon">
                  <View />
                  <View />
                  <View />
                </View>
              ) : (
                <Icon name={['lobby', '', 'records', 'profile'][i]} />
              )}
              {labels[p]}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
