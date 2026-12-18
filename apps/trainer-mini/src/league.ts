export const levels = [
  { name: '入门', big: 2, hands: 30, goal: 100, window: 100 },
  { name: '进阶', big: 10, hands: 80, goal: 1000, window: 200 },
  { name: '高阶', big: 20, hands: 0, goal: 0, window: 200 },
]
export function levelLabel(level?: number, ranked?: boolean) {
  if (level == null) return '经典 10/20'
  const l = levels[level]
  return (ranked ? '周榜' : l.name) + ' ' + l.big / 2 + '/' + l.big
}
export const rankMin = 20,
  rankLimit = 100,
  rankBots = [0, 1, 2]
export const provinces =
  '北京 天津 上海 重庆 河北 山西 辽宁 吉林 黑龙江 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 海南 四川 贵州 云南 陕西 甘肃 青海 台湾 内蒙古 广西 西藏 宁夏 新疆 香港 澳门'.split(
    ' ',
  )
export const reactions = ['👏 鼓掌', '✨ 精彩', '👍 好牌']
export type Progress = {
  unlocked: number
  stats: { hands: number; net: number }[]
}
export const emptyProgress = (): Progress => ({
  unlocked: 0,
  stats: levels.map(() => ({ hands: 0, net: 0 })),
})
export type Growth = Progress & { recent: number[][] }
export function addResult(data: Growth, level: number, net: number) {
  const list = data.recent[level],
    rule = levels[level],
    stat = data.stats[level]
  list.push(net)
  stat.hands++
  stat.net += net
  if (list.length > rule.window) stat.net -= list.shift()!
  if (
    level === data.unlocked &&
    level < levels.length - 1 &&
    stat.hands >= rule.hands &&
    stat.net >= rule.goal
  )
    data.unlocked++
}
export const weekMs = 7 * 86400000
// Monday at 00:00 UTC+8, independent of the device timezone.
export const weekStart = (now: number) =>
  Math.floor((now + 8 * 3600000 + 3 * 86400000) / weekMs) * weekMs -
  8 * 3600000 -
  3 * 86400000
