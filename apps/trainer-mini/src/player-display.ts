import { roster } from './roster.ts'

type Reference = { name: string; photo?: string }
declare const TRAINER_PLAYERS: Record<string, Reference>

// Display only. Stored actions, results and bot decisions keep the original keys.
const references: Record<string, Reference> =
  typeof TRAINER_PLAYERS === 'undefined' ? {} : TRAINER_PLAYERS
export const previewing = !!references.R01
const byName = new Map(
  roster.map((bot) => [bot.name, references[bot.id]?.name ?? bot.name]),
)
export const playerName = (name: string) => byName.get(name) ?? name
export function outcomeText(text: string) {
  return text.replace(/[^、 ]+(?=、| 获胜$| 分池$)/g, playerName)
}

export function portrait(id: number) {
  const bot = roster[id - 1]
  const ref = bot && references[bot.id]
  if (!ref) return { src: '/media/portraits/' + id + '.jpg' }
  if (ref.photo) return { src: ref.photo }
  const monogram = ref.name.includes(' ')
    ? ref.name
        .split(' ')
        .map((s) => s[0])
        .join('')
        .slice(0, 2)
    : ref.name.slice(-2)
  return { monogram }
}
