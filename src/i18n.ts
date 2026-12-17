// One strings table per language (./strings), the language rule and placeholder filling.
import { en, type StringKey } from './strings/en'
import { zhCN } from './strings/zh-CN'

export type { StringKey }
export type Lang = 'zh-CN' | 'en'
export type Params = Readonly<Record<string, string | number>>
export type Translate = (key: StringKey, params?: Params) => string

export const TABLES: Readonly<Record<Lang, Readonly<Record<StringKey, string>>>> = { 'zh-CN': zhCN, en }

/** Chinese for any `zh*` locale, English for everything else. */
export function pickLang(locale: string): Lang {
  return /^zh(?:-|_|$)/i.test(locale) ? 'zh-CN' : 'en'
}

export function isLang(value: unknown): value is Lang {
  return value === 'zh-CN' || value === 'en'
}

/** `{name}` placeholders filled from `params`; a missing param is a bug, so it throws. */
export function format(template: string, params: Params = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in params)) {
      throw new Error(`missing string param {${name}} in "${template}"`)
    }
    return String(params[name])
  })
}

export function translator(lang: Lang): Translate {
  const table = TABLES[lang]
  return (key, params) => format(table[key], params)
}

/** Chinese proper names shown in both languages: what Orca's theme picker lists. */
export const zh = translator('zh-CN')

export function familyKey(id: string, field: 'name' | 'blurb' | 'motion'): StringKey {
  return `family.${id}.${field}` as StringKey
}
export function accentKey(themeId: string): StringKey {
  return `accent.${themeId}` as StringKey
}
export function petKey(id: string, field: 'name' | 'description'): StringKey {
  return `pet.${id}.${field}` as StringKey
}

/** The manifest title of one theme, exactly as Orca's theme picker shows it. */
export function themeTitle(familyId: string, themeId: string): string {
  return zh('theme.title', { brand: zh('brand'), family: zh(familyKey(familyId, 'name')), accent: zh(accentKey(themeId)) })
}
