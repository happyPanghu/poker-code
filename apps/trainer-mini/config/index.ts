import { defineConfig } from '@tarojs/cli'

import { existsSync, readFileSync } from 'node:fs'

const preview = process.env.TRAINER_PLAYER_PREVIEW === '1'
const players: Record<string, { name: string; photo?: string }> = {}
const photos: { from: string; to: string }[] = []
if (preview) {
  const names: Record<string, string> = JSON.parse(
    readFileSync('config/players.json', 'utf8'),
  )
  for (const [id, name] of Object.entries(names)) {
    if (!/^R(0[1-9]|1[0-6])$/.test(id)) throw Error('Unknown preview ID ' + id)
    players[id] = { name }
    const file = ['jpg', 'jpeg', 'png', 'webp']
      .map((ext) => id + '.' + ext)
      .find((f) => existsSync('local-portraits/' + f))
    if (!file) continue
    const photo = '/media/players/' + file
    players[id].photo = photo
    photos.push({ from: 'local-portraits/' + file, to: 'dist' + photo })
  }
}

const origin = process.env.TRAINER_API_ORIGIN?.trim() || ''
if (origin) {
  const parsed = new URL(origin)
  const local =
    parsed.hostname === '127.0.0.1' &&
    parsed.protocol === 'http:' &&
    process.env.TRAINER_LOOPBACK_TEST === '1'
  if (
    parsed.origin !== origin ||
    (!local &&
      (parsed.protocol !== 'https:' ||
        !parsed.hostname.includes('.') ||
        /^[0-9.]+$/.test(parsed.hostname)))
  )
    throw Error('TRAINER_API_ORIGIN must be an HTTPS origin without path')
}

export default defineConfig({
  defineConstants: {
    TRAINER_PLAYERS: JSON.stringify(players),
    TRAINER_LOCATION: JSON.stringify(process.env.TRAINER_LOCATION === '1'),
    TRAINER_API_ORIGIN: JSON.stringify(origin),
  },
  projectName: 'trainer-mini',
  designWidth: 375,
  deviceRatio: { 375: 2 },
  sourceRoot: 'src',
  outputRoot: 'dist',
  framework: 'react',
  compiler: 'vite',
  copy: {
    options: {},
    patterns: [
      ...photos,
      ...[
        ...Array.from({ length: 23 }, (_, id) => 'portraits/' + id + '.jpg'),
        'brand-mark.png',
        ...[
          'records',
          'profile',
          'lobby',
          'back',
          'arrow',
          'settings',
          'clock',
          'plus',
        ].map((n) => 'navigation/' + n + '.png'),
      ].map((file) => ({
        from: '../../松柏牌室/应用源码/assets/' + file,
        to: 'dist/media/' + file,
      })),
    ],
  },
  mini: {
    postcss: { pxtransform: { enable: true }, cssModules: { enable: false } },
  },
})
