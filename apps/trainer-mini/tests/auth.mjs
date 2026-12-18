import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveKey, authenticate, isAccount } from '../src/auth.ts'
const valid = {
  uid: '12345678-0000-4000-8000-111111111111',
  expiresAt: Date.now() + 7200000,
  token: 'x'.repeat(43),
}
test('only a verified, unexpired server response can enter an account', async () => {
  assert.equal(isAccount(valid), true)
  for (const value of [
    null,
    {},
    'openid',
    { ...valid, uid: 'guest' },
    { ...valid, token: '' },
    { ...valid, expiresAt: 1 },
  ]) {
    assert.equal(isAccount(value), false)
    await assert.rejects(
      authenticate(
        async () => 'ok',
        async () => ({ statusCode: 200, data: value }),
      ),
    )
  }
})
test('a code cannot be reused and retry is bounded', async () => {
  const codes = ['first', 'second', 'third']
  const sent = []
  await assert.rejects(
    authenticate(
      async () => codes.shift(),
      async (action, body) => {
        sent.push([action, body])
        return { statusCode: 401, data: { error: 'CODE_EXPIRED' } }
      },
    ),
  )
  assert.deepEqual(sent, [
    ['wechat', { code: 'first' }],
    ['wechat', { code: 'second' }],
  ])
})
test('legacy guest records stay separate from signed-in profiles', () => {
  assert.equal(archiveKey(), 'poker-trainer-v1')
  assert.notEqual(archiveKey(valid.uid), archiveKey())
  assert.notEqual(archiveKey(valid.uid), archiveKey('different'))
})
