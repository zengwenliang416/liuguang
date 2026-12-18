// Writes the build for Orca builds that accept glass and composer to out/orca-custom: every tracked file, with each app
// theme given the glass of its family and the composer caret and focus edge in its accent, both from
// custom/look.json. The committed themes stay valid for official Orca and the community catalog,
// whose validators refuse both fields.
// Usage: node scripts/build-custom.mjs
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'out', 'orca-custom')

const read = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'))
const manifest = read('orca-plugin.json')
const look = read('custom/look.json')
const families = new Map(read('themes/catalog.json').families.flatMap((f) => f.accents.map((a) => [a.themeId, f.id])))

rmSync(OUT, { recursive: true, force: true })
const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean)
for (const file of files) {
  mkdirSync(path.dirname(path.join(OUT, file)), { recursive: true })
  cpSync(path.join(ROOT, file), path.join(OUT, file))
}

for (const { id, path: themePath } of manifest.contributes.themes) {
  const family = families.get(id)
  const glass = look.glass[family]
  if (!glass) {
    throw new Error(`custom/look.json has no glass for ${family} (theme ${id})`)
  }
  const theme = read(themePath)
  const color = theme.tokens['--primary']
  theme.glass = glass
  theme.composer = {
    caret: { ...look.composer.caret, color },
    focusEdge: { color, ...look.composer.focusEdge }
  }
  writeFileSync(path.join(OUT, themePath), `${JSON.stringify(theme, null, 2)}\n`)
}
console.log(`wrote ${path.relative(ROOT, OUT)}: ${files.length} files, ${manifest.contributes.themes.length} themes with glass and composer`)
