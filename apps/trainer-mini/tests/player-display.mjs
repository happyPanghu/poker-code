import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { roster } from '../src/roster.ts'
import { deal, defaults } from '../src/training.ts'
import * as standard from '../src/player-display.ts'

test('player references stay in display only, including old games and split pots', async () => {
  const names = JSON.parse(readFileSync('config/players.json', 'utf8'))
  const roles = roster.filter((b) => b.id.startsWith('R'))
  assert.deepEqual(
    Object.keys(names),
    roles.map((b) => b.id),
  )
  assert.equal(standard.previewing, false)
  assert.equal(standard.playerName('飞扬'), '飞扬')
  globalThis.TRAINER_PLAYERS = Object.fromEntries(
    Object.entries(names).map(([id, name]) => [id, { name }]),
  )
  globalThis.TRAINER_PLAYERS.R02.photo = '/media/players/R02.jpg'
  try {
    const preview = await import('../src/player-display.ts?preview')
    assert.ok(preview.previewing)
    for (const b of roles) assert.equal(preview.playerName(b.name), names[b.id])
    assert.equal(preview.playerName('小松'), '小松')
    assert.equal(preview.outcomeText('飞扬 获胜'), '谈轩 获胜')
    assert.equal(
      preview.outcomeText('飞扬、望川、我 分池'),
      '谈轩、Andy Ni、我 分池',
    )
    assert.equal(preview.outcomeText('翻牌前'), '翻牌前')
    assert.equal(preview.portrait(0).src, '/media/portraits/0.jpg')
    assert.equal(preview.portrait(7).monogram, '谈轩')
    assert.equal(preview.portrait(8).src, '/media/players/R02.jpg')
    assert.equal(preview.portrait(22).monogram, 'YZ')
    assert.equal(deal({ ...defaults, bots: [6] }).table.seats[1].name, '飞扬')
  } finally {
    delete globalThis.TRAINER_PLAYERS
  }
})
