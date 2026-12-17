// The strings tables are complete, single-language, and the only place UI text lives.
import { assert, test } from 'orca/testing'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { familyKey, format, pickLang, petKey, accentKey, TABLES, themeTitle, translator, zh, type StringKey } from './i18n'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const readText = (path: string) => readFile(join(ROOT, path), 'utf8')
const CJK = /[　-〿㐀-鿿＀-￯]/
/** Latin text a Chinese string may hold: placeholders, Orca's own `.codex-pet` menu label, numbers. */
const ZH_ALLOWED_LATIN = /\{\w+\}|\.codex-pet|\d+(?:\.\d+)?/g

test('Chinese for every zh locale, English for everything else', () => {
  for (const locale of ['zh', 'zh-CN', 'zh-Hans', 'zh-TW', 'zh_Hant', 'ZH-hk']) {
    assert.equal(pickLang(locale), 'zh-CN', locale)
  }
  for (const locale of ['en', 'en-US', 'ja', 'fr-FR', 'zhx', '']) {
    assert.equal(pickLang(locale), 'en', locale)
  }
})

test('both tables carry the same keys and the same placeholders', () => {
  const zhKeys = Object.keys(TABLES['zh-CN']).sort()
  assert.deepEqual(Object.keys(TABLES.en).sort(), zhKeys)
  const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((p) => p !== 'en').sort()
  for (const key of zhKeys as StringKey[]) {
    assert.deepEqual(params(TABLES.en[key]), params(TABLES['zh-CN'][key]), key)
  }
})

test('the English table holds no Chinese and the Chinese table no English', () => {
  for (const [key, text] of Object.entries(TABLES.en)) {
    assert.ok(!CJK.test(text), `en ${key}`)
  }
  for (const [key, text] of Object.entries(TABLES['zh-CN'])) {
    assert.ok(!/[A-Za-z]/.test(text.replace(ZH_ALLOWED_LATIN, '')), `zh-CN ${key}`)
  }
})

test('placeholders must be filled', () => {
  assert.equal(format('{a} · {b}', { a: 1, b: 'x' }), '1 · x')
  assert.throws(() => format('{a}', {}))
})

async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      if (path !== 'src/strings') {
        out.push(...(await sourceFiles(path)))
      }
    } else if (/\.(ts|html|css)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      out.push(path)
    }
  }
  return out
}

test('panel and worker source hold no UI text of their own', async () => {
  const files = [...(await sourceFiles('src')), ...(await sourceFiles('panel'))]
  assert.ok(files.includes('panel/index.html') && files.includes('src/worker.ts'))
  for (const file of files) {
    assert.ok(!CJK.test(await readText(file)), file)
  }
})

test('every key the panel page names exists', async () => {
  const html = await readText('panel/index.html')
  const keys = [...html.matchAll(/data-t(?:-aria)?="([^"]+)"/g)].map((m) => m[1])
  assert.ok(keys.length > 50)
  for (const key of keys) {
    assert.ok(key in TABLES.en, key)
  }
})

test('every theme, accent and pet has its strings, and the manifest titles match the Chinese table', async () => {
  const catalog = JSON.parse(await readText('themes/catalog.json')) as {
    families: { id: string; accents: { themeId: string }[] }[]
  }
  const manifest = JSON.parse(await readText('orca-plugin.json')) as {
    name: string
    contributes: {
      themes: { id: string; title: string }[]
      terminalThemes: { id: string; title: string }[]
      panels: { title: string }[]
    }
  }
  const t = translator('en')
  const titles = new Map(manifest.contributes.themes.map((theme) => [theme.id, theme.title]))
  for (const family of catalog.families) {
    for (const field of ['name', 'blurb', 'motion'] as const) {
      assert.ok(t(familyKey(family.id, field)) && zh(familyKey(family.id, field)), `${family.id}.${field}`)
    }
    for (const accent of family.accents) {
      assert.ok(t(accentKey(accent.themeId)) && zh(accentKey(accent.themeId)), accent.themeId)
      assert.equal(titles.get(accent.themeId), themeTitle(family.id, accent.themeId))
    }
    const terminal = manifest.contributes.terminalThemes.find((entry) => entry.id === family.id)
    assert.equal(terminal?.title, `${zh('brand')} · ${zh(familyKey(family.id, 'name'))}`)
  }
  assert.equal(titles.size, catalog.families.length * 3)
  assert.equal(manifest.name, zh('brand'))
  assert.equal(manifest.contributes.panels[0].title, zh('brand'))
  const pets = JSON.parse(await readText('pets/index.json')) as string[]
  for (const id of pets) {
    assert.ok(t(petKey(id, 'name')) && t(petKey(id, 'description')) && zh(petKey(id, 'name')), id)
  }
})
