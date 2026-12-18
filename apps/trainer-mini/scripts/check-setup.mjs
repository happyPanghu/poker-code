// Run with node --experimental-strip-types from apps/trainer-mini.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const load = createRequire(process.cwd() + '/package.json'),
  ts = load('typescript')
const training = load('./src/training.ts'),
  auth = load('./src/auth.ts')
let saved,
  pos = 0,
  states = []
const nothing = () => {}
const accountA = {
  uid: '12345678-0000-4000-8000-111111111111',
  token: 'x'.repeat(43),
  expiresAt: Date.now() + 7200000,
}
const accountB = {
  ...accountA,
  uid: '12345678-0000-4000-8000-222222222222',
  token: 'y'.repeat(43),
}
const archived = new Map()
const revoked = []
const copies = []
let who = accountA,
  failed = false,
  loginCount = 0,
  toast
const flush = () => new Promise((resolve) => setImmediate(resolve))
const react = {
  useState(init) {
    const idx = pos++
    if (!(idx in states))
      states[idx] = typeof init === 'function' ? init() : init
    return [
      states[idx],
      (v) => (states[idx] = typeof v === 'function' ? v(states[idx]) : v),
    ]
  },
  useEffect: nothing,
  useMemo: (fn) => fn(),
  useRef(init) {
    return react.useState({ current: init })[0]
  },
}
const modules = {
  react,
  'react/jsx-runtime': load('react/jsx-runtime'),
  '@tarojs/components': {
    View: 'view',
    ScrollView: 'scrollview',
    Text: 'text',
    Image: 'image',
    Input: 'input',
    Switch: 'switch',
    Picker: 'picker',
    Button: 'button',
  },
  '@tarojs/taro': {
    __esModule: true,
    default: {
      getStorageSync: (k) =>
        structuredClone(
          k === auth.archiveKey(accountA.uid) ? saved : archived.get(k),
        ),
      setStorageSync: (k, d) => {
        if (k === auth.archiveKey(accountA.uid)) saved = structuredClone(d)
        else archived.set(k, structuredClone(d))
      },
      removeStorageSync: (k) => archived.delete(k),
      showToast: ({ title }) => (toast = title),
      env: { USER_DATA_PATH: 'wxfile://usr' },
      getFileSystemManager: () => ({
        copyFileSync: (a, b) => copies.push([a, b]),
      }),
      getMenuButtonBoundingClientRect: () => ({ bottom: 45 }),
    },
    useDidHide: nothing,
    useDidShow: nothing,
  },
  '../../player-display': load('./src/player-display.ts'),
  '../../opponents': load('./src/opponents.ts'),
  '../../history': load('./src/history.ts'),
  './history.css': {},
  '../../review': load('./src/review.ts'),
  '../../roster': load('./src/roster.ts'),
  '../../training': training,
  '../../auth': auth,
  '../../shared': load('./src/shared.ts'),
  '../../wechat': {
    signIn: async () => {
      loginCount++
      if (failed) throw Error('NOT_CONFIGURED')
      return who
    },
    revoke: async (t) => revoked.push(t),
  },
  './profile.css': {},
  './arena': 'arena',
}
function component(name) {
  const src = fs.readFileSync('src/pages/index/' + name + '.tsx', 'utf8')
  const js = ts.transpileModule(src, {
    fileName: name + '.tsx',
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  let exp = {}
  new Function('require', 'exports', js)((id) => {
    assert.ok(modules[id], id)
    return modules[id]
  }, exp)
  return exp
}
modules['../../league'] = load('./src/league.ts')
modules['../../network'] = {
  useLeague: (account, visible, page, saveSession) => ({
    command: async (op, args) => {
      assert.equal(op, 'start')
      const session = training.deal(args)
      const v = { version: 1, session }
      saveSession(v)
      return v
    },
  }),
  useStream: () => ({}),
  configured: true,
  toast: (msg) => {
    toast = msg
  },
}
modules['./community.css'] = {}
modules['./shared'] = component('shared')
modules['./community'] = component('community')
modules['./history'] = component('history')
modules['./profile'] = component('profile')
const Index = component('index').default
function walk(view) {
  if (!view || typeof view !== 'object') return [view]
  if (Array.isArray(view)) return view.flatMap(walk)
  if (typeof view.type === 'function') return walk(view.type(view.props))
  return [view, ...walk(view.props.children)]
}
function render() {
  pos = 0
  const tree = Index()
  const count = pos
  const screen = states[0] + '-' + (states.find((v) => v?.uid)?.uid ?? '')
  if (render.last !== screen) states.length = count
  render.last = screen
  return walk(tree)
}
function label(xs) {
  return xs.filter((x) => typeof x === 'string').join('')
}
function click(xs, cls) {
  const btn = xs.find((x) => x?.props?.className === cls && x.props.onClick)
  assert.ok(btn, cls)
  btn.props.onClick()
}
let active = training.deal(training.defaults, 101)
while (active.table.actor !== -1)
  active = training.step(active, { kind: 'call' })
const { board, hole, bots, moves, outcome } =
  modules['./shared'].logEntry(active)
const entry = { board, hole, bots, moves, outcome }
saved = JSON.parse(
  JSON.stringify({
    name: '我',
    settings: training.defaults,
    answers: { q: 1 },
    active: training.deal(training.defaults, 101),
    history: Array.from({ length: 100 }, (_, i) => ({
      ...entry,
      id: active.id - i - 1,
      number: 100 - i,
    })),
  }),
)
function openTab(name) {
  const tab = render().find(
    (x) => x?.props?.className === 'tab ' && label(walk(x)) === name,
  )
  assert.ok(tab, name)
  tab.props.onClick()
  return render()
}
function noArchive(view) {
  assert.doesNotMatch(
    label(view),
    /最近对局|对局历史|最近 100 手|还没有对局记录|手牌 · 公牌 · 行动记录/,
  )
  assert.equal((label(view).match(/历史/g) ?? []).length, 1, 'only bottom tab')
}
let xs = render()
noArchive(xs)
assert.match(label(xs), /创建对战桌/)
assert.doesNotMatch(label(xs), /错题|练习题|专项训练/)
assert.equal(
  xs.filter((x) => x?.props?.className === 'row' && x.props.onClick).length,
  0,
)
assert.doesNotMatch(label(xs), /返回牌桌|游客/)
failed = true
const beforeTabs = loginCount
assert.match(label(xs), /入门场/)
assert.match(label(xs), /进阶场/)
assert.match(label(xs), /高阶场/)
assert.match(label(xs), /正在对战/)
const weekView = openTab('排行榜')
assert.match(label(weekView), /参与本周排行榜/)
assert.equal(loginCount, beforeTabs)
openTab('AI 对战')
for (const tab of ['历史', '我的', 'AI 对战']) {
  openTab(tab)
  click(render(), 'tab current')
  await flush()
  assert.equal(loginCount, beforeTabs)
  assert.match(label(render()), /微信登录/)
  assert.doesNotMatch(label(render()), /返回牌桌|已登录|手牌|已选|测试昵称/)
}
for (const press of [
  () => click(render(), 'shortcut blue create'),
  () => choose(render(), '微信登录'),
  () => choose(openTab('历史'), '微信登录'),
]) {
  const count = loginCount
  press()
  await flush()
  assert.equal(loginCount, count + 1)
  assert.match(label(render()), /尚未配置/)
  assert.doesNotMatch(label(render()), /返回牌桌|已登录|手牌|已选/)
}
failed = false
choose(openTab('我的'), '微信登录')
await flush()
noArchive(render())
assert.match(label(render()), /切换账号退出登录/)
assert.ok(!render().some((x) => x?.props?.className === 'head'))
render()
  .find((x) => x?.type === 'input')
  .props.onBlur({ detail: { value: '测试昵称' } })
assert.equal(saved.name, '测试昵称')
const pick = render().find((x) => x?.props?.openType === 'chooseAvatar')
assert.ok(pick)
pick.props.onChooseAvatar({ detail: { avatarUrl: 'wxfile://tmp/face.jpg' } })
assert.equal(copies.length, 1)
assert.equal(saved.avatar, copies[0][1])
click(render(), 'avatar-pick ')
assert.equal(saved.avatar, '/media/portraits/0.jpg')
click(render(), 'wechat-photo')
assert.equal(saved.avatar, saved.wechatPhoto)
choose(render(), '切换账号')
await flush()
assert.match(label(render()), /同一个微信账号/)
who = accountB
choose(render(), '切换账号')
await flush()
assert.equal(render().find((x) => x?.type === 'input').props.value, '我')
assert.ok(revoked.includes(accountA.token))
assert.match(label(openTab('历史')), /还没有对局记录/)
openTab('我的')
choose(render(), '退出登录')
assert.equal(archived.has(auth.rememberKey), false)
assert.ok(revoked.includes(accountB.token))
assert.doesNotMatch(label(render()), /返回牌桌|测试昵称|退出登录/)
who = accountA
choose(openTab('我的'), '微信登录')
await flush()
assert.equal(render().find((x) => x?.type === 'input').props.value, '测试昵称')
console.log(
  'PASS guest tabs require no login, gated creation and explicit login, avatar, nickname, same/different identity, logout and relogin',
)

xs = openTab('历史')
assert.doesNotMatch(label(xs), /对局历史/)
assert.equal(
  xs.filter((x) => x?.props?.className === 'session-overview').length,
  1,
)
click(xs, 'session-overview')
xs = render()
assert.equal(
  xs.filter((x) => x?.props?.className === 'hand-overview').length,
  100,
)
assert.match(label(xs), /我的手牌/)
assert.match(label(xs), /公牌/)
assert.match(label(xs), /旧记录未保存对手底牌/)
assert.doesNotMatch(label(xs), /分析整局|分析本手/)
click(xs, 'archive-action')
assert.match(label(render()), /行动记录/)
click(render(), 'session-overview')
assert.doesNotMatch(label(render()), /我的手牌/)
console.log(
  'PASS archive only on history tab, legacy group, inline card and actions',
)
noArchive(openTab('AI 对战'))
click(render(), 'group resume')
const table = render().find((x) => x?.type === 'arena')
table.props.change(active)
assert.equal(saved.history.length, 100)
assert.equal(saved.history[0].number, 101)
assert.equal(saved.history[99].number, 2)
assert.equal(saved.answers, undefined)
archived.delete(auth.rememberKey)
states = []
xs = render()
noArchive(xs)
assert.doesNotMatch(label(xs), /返回牌桌|第 101 手/)
choose(openTab('历史'), '微信登录')
await flush()
xs = render()
assert.equal(
  xs.filter((x) => x?.props?.className === 'session-overview').length,
  2,
)
click(xs, 'session-overview')
assert.match(label(render()), /我的手牌/)
assert.equal(
  render().filter((x) => x?.props?.className === 'hand-line').length,
  5,
)
console.log(
  'PASS 101st hand saved, 2–101 retained, old quiz field dropped, reload shows hand 101',
)
saved = undefined
archived.delete(auth.rememberKey)
states = []
noArchive(render())
choose(openTab('历史'), '微信登录')
await flush()
assert.match(label(render()), /还没有对局记录/)
openTab('AI 对战')
archived.delete(auth.rememberKey)
states = []
click(render(), 'shortcut blue create')
await flush()
function select(text) {
  const item = render().find(
    (x) => x?.props?.onClick && label(walk(x)) === text,
  )
  assert.ok(item, text)
  item.props.onClick()
}
const visible = () =>
  render().filter((x) => x?.props?.className === 'row opponent')
assert.equal(visible().length, 22)
for (const [mode, count] of [
  ['随机单挑', 1],
  ['进攻专场', 3],
  ['风格混桌', 3],
]) {
  select(mode)
  assert.equal(
    render().filter((x) => x?.props?.className === 'pill chosen').length,
    count,
  )
}
select('清空')
select('单挑')
assert.equal(visible().length, 4)
visible().at(-1).props.onClick()
select('进攻')
visible()[0].props.onClick()
select('稳健')
for (const item of [0, 1, 2, 3]) visible()[item].props.onClick()
select('经典')
visible()[0].props.onClick()
assert.match(toast, /最多/)
select('夏禾 ×')
visible()[0].props.onClick()
click(render(), 'primary start ')
await flush()
assert.equal(saved.active.settings.level, 0)
assert.equal(saved.active.settings.stack, 100)
assert.equal(saved.active.table.bigBlind, 2)
assert.deepEqual(
  saved.active.table.seats.map((p) => p.name),
  ['我', '藏锋', '飞扬', '谨言', '迟墨', '小沐', '小松'],
)
console.log(
  'PASS 22 roles, cross-group selection, limit and replacement, 7-seat game',
)

// Mount the table with its real child components. No native GUI or live timers.
modules['./arena.css'] = {}
modules['./victory.css'] = {}
modules['../../payout'] = load('./src/payout.ts')
modules['./victory'] = component('victory')
const Arena = component('arena').default
states = []
const s = training.deal({ ...training.defaults, bots: [21] }, 1)
function mounted() {
  pos = 0
  return walk(Arena({ s, name: '我', top: 44, visible: true }))
}
click(mounted(), 'seat ')
assert.match(label(mounted()), /AI 模拟/)
function choose(view, text) {
  const button = view.find((x) => x?.props?.onClick && label(walk(x)) === text)
  assert.ok(button, text)
  button.props.onClick()
}
choose(mounted(), '怎么看我')
assert.match(label(mounted()), /同桌记录/)
choose(mounted(), '打个招呼')
assert.match(label(mounted()), /单挑别急着下结论/)
click(mounted(), 'dismiss')
click(mounted(), 'tool log')
assert.doesNotMatch(label(mounted()), /估算权益/)
states = []
const completed = modules['./shared'].logEntry(active)
function report() {
  pos = 0
  return walk(modules['./shared'].Report({ entry: completed }))
}
assert.match(label(report()), /关键决策/)
assert.match(label(report()), /估算权益/)
choose(report(), '下一步')
assert.match(label(report()), /我的决策/)
choose(report(), '关键决策')
assert.match(label(report()), /尚未发公牌/)
console.log(
  'PASS quick lineups, seat interaction, private in-progress report and post-hand decision navigation',
)

// Verify that history analysis is opt-in, local to the card and loss gated.
const Hist = modules['./history'].default
const { recordHand } = modules['../../history']
const hu = { ...training.defaults, bots: [0] }
const small = training.step(training.deal(hu), { kind: 'fold' })
const smallArchive = recordHand([], small)
let expensive = training.deal(hu, 2, smallArchive, small.tableId)
expensive = training.step(expensive, { kind: 'raise', to: 500 })
expensive = training.step(expensive, { kind: 'call' })
expensive = training.step(expensive, { kind: 'call' })
expensive = training.step(expensive, { kind: 'raise', to: 500 })
expensive = training.step(expensive, { kind: 'fold' })
const fullArchive = recordHand(smallArchive, expensive)
function archiveView(history) {
  pos = 0
  return walk(Hist({ history }))
}
states = []
click(archiveView(smallArchive), 'session-overview')
assert.doesNotMatch(
  label(archiveView(smallArchive)),
  /分析本手|分析整局|估算权益/,
)
states = []
click(archiveView(fullArchive), 'archive-action analyze-session')
assert.match(label(archiveView(fullArchive)), /第 2 手损失最大/)
assert.match(label(archiveView(fullArchive)), /分析本手/)
assert.doesNotMatch(label(archiveView(fullArchive)), /估算权益/)
click(archiveView(fullArchive), 'archive-action analyze-hand')
assert.match(label(archiveView(fullArchive)), /估算权益/)
assert.equal(
  archiveView(fullArchive).filter(
    (x) => x?.props?.className === 'hand-overview',
  ).length,
  2,
)
console.log(
  'PASS small losses, big loss session and hand analysis expand inline',
)

// Drive the real settlement through opening, an optional runout and re-renders.
const taro = modules['@tarojs/taro'].default
const rects = {
  '.field': [0, 88, 390, 700],
  '.pot .chip': [142, 251, 16, 10],
  '.board': [95, 326, 200, 50],
  '#ring-0': [175, 608, 40, 40],
  '#ring-1': [20, 373, 46, 46],
  '#ring-2': [172, 114, 46, 46],
}
const originalTimer = globalThis.setTimeout
try {
  for (const [seats, extra] of [
    [[0], false],
    [[2], false],
    [[1, 0], false],
    [[1], true],
    [[], false],
  ]) {
    states = []
    const timers = new Map()
    globalThis.setTimeout = (fn, ms) => timers.set(ms, fn)
    const effects = []
    let cursor = 0
    react.useEffect = (fn, deps) => {
      const old = effects[cursor]
      effects[cursor++] = deps
      if (!old || deps.some((v, i) => old[i] !== v)) fn()
    }
    const measured = []
    taro.nextTick = (cb) => cb()
    taro.createSelectorQuery = () => ({
      select(selector) {
        measured.push(selector)
        return { boundingClientRect: nothing }
      },
      exec(cb) {
        cb(
          measured.map((key) => {
            const [left, top, width, height] = rects[key]
            return { left, top, width, height }
          }),
        )
      },
    })
    const hand = structuredClone(active)
    const t = hand.table
    hand.settings.runout = true
    hand.fromBoard = t.board.length
    if (extra) {
      t.board.pop()
      hand.fromBoard--
    }
    t.awards = [
      { kind: 'refund', amount: 50, shares: [{ seat: 3, amount: 50 }] },
      ...seats.map((seat) => ({
        kind: 'pot',
        amount: 100,
        shares: [{ seat, amount: 100 }],
      })),
    ]
    if (seats.length) t.awards.push(t.awards[1])
    function screen() {
      pos = cursor = 0
      return walk(Arena({ s: hand, name: '我', top: 38, visible: true }))
    }
    const badges = (view) =>
      view.filter((x) => x?.props?.className === 'victory')
    assert.equal(badges(screen()).length, 0)
    timers.get(0)()
    screen()
    assert.ok(timers.has(extra ? 8700 : 5500))
    if (extra) {
      assert.equal(badges(screen()).length, 0)
      const delay = [...timers.keys()].find((ms) => ms > 0 && ms < 3200)
      assert.ok(delay >= 800)
      timers.get(delay)()
    }
    screen()
    const view = screen()
    assert.equal(badges(view).length, seats.length)
    assert.equal(
      view.filter((x) => x?.props?.className === 'chip payout-chip').length,
      seats.length * 3,
    )
    assert.deepEqual(
      measured.slice(3),
      seats.map((i) => '#ring-' + i),
    )
    const origins = view.filter((x) => x?.props?.className === 'payout-origin')
    origins.forEach(({ props }, i) => {
      const [left, top, width, height] = rects['#ring-' + seats[i]]
      assert.equal(props.style.left, '150px')
      assert.equal(props.style.top, '168px')
      assert.equal(
        props.style['--target'],
        'translate3d(' +
          (left + width / 2 - 150) +
          'px,' +
          (top + height / 2 - 256) +
          'px,0)',
      )
      if (seats[i] === 0)
        assert.equal(props.style['--pass'], 'translate3d(-67px,130px,0)')
    })
  }
} finally {
  globalThis.setTimeout = originalTimer
  react.useEffect = nothing
}
console.log(
  'PASS hero, AI, split, side pots, refunds, opening and runout timing, measured chip targets, no replay',
)
