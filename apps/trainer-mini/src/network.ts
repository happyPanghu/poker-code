import Taro from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import type { Account } from './auth'
import type { Progress } from './league'
import type { Session } from './training'

declare const TRAINER_API_ORIGIN: string
declare const TRAINER_LOCATION: boolean
export const configured = !!TRAINER_API_ORIGIN
export const canLocate =
  typeof TRAINER_LOCATION !== 'undefined' && TRAINER_LOCATION
export type Score = {
  name: string
  province: string
  net: number
  hands: number
}
export type Board = {
  week: number
  end: number
  rows: (Score & { rank: number; mine: boolean })[]
  rank: number
  total: number
  cut?: number
}
export type PublicUser = { name: string; avatar: number }
export type Room = PublicUser & {
  room: string
  level: number
  bots: number
  count: number
  number: number
}
export type Snapshot = {
  version: number
  week: number
  entry?: Score & { joined: boolean }
  room?: string
  progress: Progress
  session?: Session
  promotion?: number
  deadline: number
  extended: boolean
  now: number
  public?: boolean
}
export type StreamTable = {
  profile: PublicUser
  session: Session
  room: string
}
export type Audience = { count: number; list: (PublicUser & { id: number })[] }
const errors: Record<string, string> = {
  STALE: '牌局已更新，请重试',
  ACTIVE: '请先完成当前对局',
  LOCKED: '暂未解锁此级别',
  LIMIT: '本周 100 手已完成',
  JOIN: '请先参与本周榜单',
  WEEK: '新的一周开始了，请重新确认',
  NAME: '昵称请使用 1 至 12 个文字、数字或短横线',
  ACTION: '行动无效，请重试',
  UNAUTHORIZED: '登录已过期，请重新登录',
  LOCATION: '无法定位，请手动选择',
}
export const toast = (title: string) => Taro.showToast({ title, icon: 'none' })
export async function api<T>(
  path: string,
  account?: Account,
  data?: object,
): Promise<T> {
  if (!configured) throw Error('在线服务尚未配置')
  const r = await Taro.request<T>({
    url: TRAINER_API_ORIGIN + '/trainer/v1/' + path,
    method: data ? 'POST' : 'GET',
    timeout: 9000,
    header: {
      'content-type': 'application/json',
      ...(account ? { authorization: 'Bearer ' + account.token } : {}),
    },
    data,
  })
  if (r.statusCode !== 200)
    throw Error(
      errors[(r.data as { error: string }).error] || '服务暂不可用，请重试',
    )
  return r.data
}
export function useLeague(
  account: Account | undefined,
  visible: boolean,
  page: string,
  saveSession: (v: Snapshot) => void,
) {
  const [info, set] = useState<Snapshot>()
  const [busy, lock] = useState(false)
  const request = useRef<object | null>(null)
  const current = useRef<Snapshot>()
  const valid = useRef(account?.token)
  const store = useRef(saveSession)
  store.current = saveSession
  valid.current = account?.token
  const accept = (v: Snapshot) => {
    if (
      !account ||
      valid.current !== account.token ||
      v.version < (current.current?.version ?? -1)
    )
      return
    const changed = v.version !== current.current?.version
    if (!changed && current.current && current.current.now >= v.now) return
    const local = {
      ...v,
      deadline: v.deadline ? Date.now() + v.deadline - v.now : 0,
    }
    current.current = local
    set(local)
    if (changed && v.session) store.current(v)
  }
  async function refresh() {
    if (!account || !configured) return
    try {
      accept(await api<Snapshot>('game', account, { op: 'sync' }))
    } catch {
      /* retried on foreground or reconnect */
    }
  }
  useEffect(() => {
    current.current = undefined
    set(undefined)
    request.current = null
    lock(false)
  }, [account?.uid])
  useEffect(() => {
    if (!account || !visible) return
    void refresh()
    const timer = setInterval(refresh, page === 'table' ? 5000 : 30000)
    return () => clearInterval(timer)
  }, [account?.token, visible, page])
  async function command(op: string, args: object = {}) {
    if (!account || request.current) return
    const key = {}
    request.current = key
    lock(true)
    try {
      if (!current.current)
        accept(await api<Snapshot>('game', account, { op: 'sync' }))
      if (valid.current !== account.token) return
      const before = current.current
      const v = await api<Snapshot>('game', account, {
        op,
        version: before?.version,
        hand: before?.session?.id,
        revision: before?.session?.table.revision,
        ...args,
      })
      if (valid.current !== account.token) return
      accept(v)
      return v
    } catch (e) {
      if (valid.current === account.token) {
        toast(e instanceof Error ? e.message : '连接失败，请重试')
        await refresh()
      }
    } finally {
      if (request.current === key) {
        request.current = null
        lock(false)
      }
    }
  }
  return { info, busy, command, accept, refresh }
}
export type League = ReturnType<typeof useLeague>
export function useStream(
  account: Account | undefined,
  room: string | undefined,
  watch: boolean,
  visible: boolean,
  league: League,
) {
  const [muted, mute] = useState(false)
  const [view, set] = useState<StreamTable>()
  const [status, change] = useState('连接中…')
  const [people, list] = useState<Audience>({ count: 0, list: [] })
  const [counts, cheer] = useState<Record<string, number>>({})
  const socket = useRef<Taro.SocketTask>()
  const callbacks = useRef(league)
  callbacks.current = league
  useEffect(() => {
    set(undefined)
    change('连接中…')
    list({ count: 0, list: [] })
    cheer({})
    if (!account || !room || !visible) return
    let active = true,
      ended = false,
      retry: ReturnType<typeof setTimeout> | undefined,
      clear: ReturnType<typeof setTimeout> | undefined
    function later() {
      if (!active || ended || retry) return
      change('正在重连…')
      retry = setTimeout(() => {
        retry = undefined
        void open()
      }, 2200)
    }
    async function open() {
      try {
        const task = await Taro.connectSocket({
          url: TRAINER_API_ORIGIN.replace(/^http/, 'ws') + '/trainer/v1/live',
          header: { Authorization: 'Bearer ' + account!.token },
        })
        if (!active) {
          void task.close({})
          return
        }
        socket.current = task
        task.onOpen(() => {
          if (active)
            void task.send({
              data: JSON.stringify({ type: watch ? 'watch' : 'host', room }),
            })
        })
        task.onMessage(({ data }) => {
          if (!active || task !== socket.current || typeof data !== 'string')
            return
          const m = JSON.parse(data)
          if (m.type === 'ended') {
            ended = true
            set(undefined)
            change('本桌已结束或已关闭围观')
            return
          }
          if (m.type === 'sync') {
            void callbacks.current.refresh()
            return
          }
          change('')
          if (m.type === 'owner' && !watch) callbacks.current.accept(m.value)
          if (m.type === 'table' && watch) set(m.value)
          if (m.type === 'people') list({ count: m.count, list: m.list })
          if (m.type === 'reaction') {
            cheer(m.counts)
            clearTimeout(clear)
            clear = setTimeout(() => cheer({}), 2300)
          }
        })
        task.onClose(() => {
          if (socket.current === task) {
            socket.current = undefined
            later()
          }
        })
        task.onError(() => {
          if (socket.current === task) {
            void task.close({})
            later()
          }
        })
      } catch {
        later()
      }
    }
    void open()
    return () => {
      active = false
      clearTimeout(retry)
      clearTimeout(clear)
      const task = socket.current
      socket.current = undefined
      if (task) void task.close({})
    }
  }, [room, account?.token, watch, visible])
  const last = useRef(0)
  function react(id: number) {
    if (!socket.current || status) return
    if (Date.now() - last.current < 3000) {
      toast('请稍后再互动')
      return
    }
    last.current = Date.now()
    void socket.current.send({ data: JSON.stringify({ type: 'cheer', id }) })
    toast('已送出')
  }
  return { view, status, people, counts, react, muted, mute }
}
export type Stream = ReturnType<typeof useStream>
