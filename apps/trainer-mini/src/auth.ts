export type Account = { uid: string; token: string; expiresAt: number }
export type Exchange = (
  action: 'wechat' | 'logout',
  params: { code?: string; token?: string },
) => Promise<{ statusCode: number; data: unknown }>
export const rememberKey = 'trainer-wechat-auto-v1'
export const archiveKey = (uid?: string) =>
  uid ? 'poker-trainer-v1:' + uid : 'poker-trainer-v1'

export function isAccount(value: unknown): value is Account {
  const account = value as Partial<Account> | undefined
  return (
    typeof account?.uid === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(account.uid) &&
    typeof account.token === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(account.token) &&
    typeof account.expiresAt === 'number' &&
    account.expiresAt > Date.now()
  )
}
export async function authenticate(
  getCode: () => Promise<string>,
  exchange: Exchange,
): Promise<Account> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const code = await getCode()
    if (!code) throw Error('WECHAT_LOGIN')
    const { statusCode, data } = await exchange('wechat', { code })
    if (statusCode === 200 && isAccount(data)) return data
    if (
      statusCode === 401 &&
      (data as { error?: string })?.error === 'CODE_EXPIRED' &&
      attempt === 0
    )
      continue
    throw Error(statusCode === 429 ? 'BUSY' : 'LOGIN_FAILED')
  }
  throw Error('LOGIN_FAILED')
}
