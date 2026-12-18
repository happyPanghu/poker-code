import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
const config = JSON.parse(readFileSync('project.config.json', 'utf8'))
assert.equal(config.appid, 'wx28e6cff609d5b944')
assert.equal(config.compileType, 'miniprogram')
const files = readdirSync('dist', { recursive: true })
  .map((n) => 'dist/' + n.replaceAll('\\', '/'))
  .filter((n) => statSync(n).isFile())
const size = files.reduce((total, n) => total + statSync(n).size, 0)
assert(size < 2 * 1024 * 1024, 'Check main package size')
for (const n of files.filter((n) => /\.(jpe?g|png|webp)$/i.test(n)))
  assert(statSync(n).size < 500000, n)
for (const n of [
  'app.js',
  'app.json',
  'pages/index/index.wxml',
  'media/brand-mark.png',
  ...Array.from({ length: 23 }, (_, i) => 'media/portraits/' + i + '.jpg'),
])
  assert(files.includes('dist/' + n.replaceAll('\\', '/')), n)
console.log(files.length, 'files,', size, 'bytes')
const script = files
  .filter((n) => n.endsWith('.js'))
  .map((n) => readFileSync(n, 'utf8'))
  .join('\n')
assert(
  !script.includes('jscode2session') &&
    !script.includes('TRAINER_WECHAT_SECRET_FILE'),
  'Server-only exchange must stay outside the client',
)
if (process.env.TRAINER_API_ORIGIN) {
  assert(
    script.includes(
      process.env.TRAINER_API_ORIGIN.trim() + '/trainer/v1/auth/',
    ),
    'Wrong auth endpoint',
  )
  assert(script.includes('.login('), 'Missing WeChat login call')
}
// Taro may escape Chinese labels in minified JavaScript.
const labels = script.replace(/\\u([a-f0-9]{4})/gi, (_, hex) =>
  String.fromCharCode(parseInt(hex, 16)),
)
assert(
  !/专项训练|河牌抓诈|换对手再试|错题本|对照练习/.test(labels),
  'Unexpected quiz features',
)
assert(
  [
    '查看手牌',
    '切换账号',
    '退出登录',
    'chooseAvatar',
    '创建对战桌',
    '正在对战',
    '允许围观',
    '参与本周排行榜',
    '全国周榜',
    'AI 对战',
    '分析本手',
    '分析整局',
    '桌号',
  ].every((x) => labels.includes(x)) && !labels.includes('陪练'),
  'Missing game or history',
)

assert(
  labels.includes('藏锋') && labels.includes('飞扬'),
  'Missing extended roster',
)
const preview = process.env.TRAINER_PLAYER_PREVIEW === '1'
const players = JSON.parse(readFileSync('config/players.json', 'utf8'))
assert.equal(Object.keys(players).length, 16)
for (const [id, name] of Object.entries(players)) {
  assert.equal(labels.includes(name), preview, id + ' preview name')
}
const photos = files.filter((f) => f.startsWith('dist/media/players/'))
if (!preview) assert.equal(photos.length, 0)
else
  console.log(
    'Offline reference preview, 16 names, ' + photos.length + ' photos',
  )
