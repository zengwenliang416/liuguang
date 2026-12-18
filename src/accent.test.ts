// The accent rules reproduce the bundled accent variants, and every derived color stays readable.
import { assert, test } from 'orca/testing'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { accentTokens, contrast, inkOn, parseAccent, readable, rgb, runtimeAppTheme, type AppTheme } from './accent'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(join(ROOT, path), 'utf8')) as T

type Catalog = { families: { id: string; accents: { themeId: string }[] }[] }

/** Tokens a bundled variant tunes by hand rather than by the rules: light inline code, and the link
 *  and ring of a few light variants, darkened past the accent for contrast. */
const HAND_TUNED = new Set(['--chat-inline-code', '--chat-selection', '--text-link', '--ring', '--sidebar-ring', '--worktree-sidebar-ring', '--chat-muted-foreground'])

const distance = (a: string, b: string) => Math.max(...rgb(a.slice(0, 7)).map((c, i) => Math.abs(c - rgb(b.slice(0, 7))[i])))

test('the a1 variant recolored with a2 or a3 accents lands on the bundled variant', async () => {
  const catalog = await readJson<Catalog>('themes/catalog.json')
  for (const family of catalog.families) {
    const a1 = await readJson<AppTheme>(`themes/${family.accents[0].themeId}.json`)
    for (const { themeId } of family.accents.slice(1)) {
      const bundled = (await readJson<AppTheme>(`themes/${themeId}.json`)).tokens
      const made = accentTokens(a1.tokens, a1.base, bundled['--primary'])
      for (const [token, value] of Object.entries(made)) {
        if (HAND_TUNED.has(token) || value === bundled[token]) {
          continue
        }
        assert.ok(distance(value, bundled[token]) <= 12, `${themeId} ${token}: ${value} vs ${bundled[token]}`)
      }
    }
  }
})

test('links and text on the accent stay readable for any accent', async () => {
  const catalog = await readJson<Catalog>('themes/catalog.json')
  const picks = ['#000000', '#FFFFFF', '#FF0000', '#1E1E1E', '#EEEEEE', '#7F7F7F', '#00FF88']
  for (const family of catalog.families) {
    const theme = await readJson<AppTheme>(`themes/${family.accents[0].themeId}.json`)
    for (const color of picks) {
      const tokens = accentTokens(theme.tokens, theme.base, color)
      assert.ok(contrast(tokens['--text-link'], tokens['--background']) >= 4.5, `${family.id} ${color} link`)
      assert.ok(contrast(tokens['--primary-foreground'], color) >= 4.5, `${family.id} ${color} ink`)
    }
  }
})

test('readable moves only as far as it must', () => {
  assert.equal(readable('#C59BFF', '#0D0B18', '#ECE6F5'), '#C59BFF')
  assert.ok(contrast(readable('#202020', '#0D0B18', '#ECE6F5'), '#0D0B18') >= 4.5)
  assert.equal(inkOn('#FFFFFF'), '#14110F')
  assert.equal(inkOn('#000000'), '#FFFFFF')
})

test('only #RRGGBB is an accent', () => {
  assert.equal(parseAccent(' #c59bff '), '#C59BFF')
  for (const bad of ['C59BFF', '#C59', '#C59BFFAA', 'red', 'var(--x)', '']) {
    assert.equal(parseAccent(bad), null, bad)
  }
})

test('the runtime theme carries no background, the syntax colors and the composer in the accent', async () => {
  const theme = await readJson<AppTheme>('themes/galaxy-a1.json')
  const shape = { caret: { style: 'smooth' as const, width: 2 }, focusEdge: { glow: 0.35, whileRunning: 'pulse' as const } }
  const app = JSON.parse(runtimeAppTheme(theme, '#33CCAA', shape)) as AppTheme & { composer: { caret: { color: string } } }
  assert.equal(app.background, undefined)
  assert.equal(app.glass, undefined)
  assert.deepEqual(app.tokenColors, theme.tokenColors)
  assert.equal(app.tokens['--primary'], '#33CCAA')
  assert.equal(app.composer.caret.color, '#33CCAA')
  assert.ok(new TextEncoder().encode(JSON.stringify(app)).length < 16 * 1024)
})

test('custom/look.json gives every family glass and a composer shape within the host bounds', async () => {
  const catalog = await readJson<Catalog>('themes/catalog.json')
  const look = await readJson<{
    glass: Record<string, { blur: number; tint: number }>
    composer: { caret: { style: string; width: number }; focusEdge: { glow: number; whileRunning: string } }
  }>('custom/look.json')
  assert.deepEqual(Object.keys(look.glass).sort(), catalog.families.map((f) => f.id).sort())
  for (const [id, glass] of Object.entries(look.glass)) {
    assert.deepEqual(Object.keys(glass).sort(), ['blur', 'tint'], id)
    assert.ok(glass.blur >= 0 && glass.blur <= 32, `${id} blur`)
    assert.ok(glass.tint >= 0.6 && glass.tint <= 1, `${id} tint`)
  }
  assert.ok(['native', 'smooth'].includes(look.composer.caret.style))
  assert.ok(look.composer.caret.width >= 1 && look.composer.caret.width <= 4)
  assert.ok(look.composer.focusEdge.glow >= 0 && look.composer.focusEdge.glow <= 1)
  assert.ok(['none', 'pulse'].includes(look.composer.focusEdge.whileRunning))
})
