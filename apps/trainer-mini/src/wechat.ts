import Taro from '@tarojs/taro'
import { authenticate, type Exchange } from './auth'
declare const TRAINER_API_ORIGIN: string

const request: Exchange = async (action, { code, token }) => {
  const response = await Taro.request({
    url: TRAINER_API_ORIGIN + '/trainer/v1/auth/' + action,
    method: 'POST',
    timeout: 9000,
    header: {
      'content-type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    data: code ? { code } : {},
  })
  return { statusCode: response.statusCode, data: response.data }
}
export async function signIn() {
  return authenticate(async () => {
    const { code } = await Taro.login({ timeout: 7000 })
    if (!TRAINER_API_ORIGIN) throw Error('NOT_CONFIGURED')
    return code
  }, request)
}
export async function revoke(token: string) {
  const response = await request('logout', { token })
  if (response.statusCode !== 200 && response.statusCode !== 401)
    throw Error('REVOKE_FAILED')
}
