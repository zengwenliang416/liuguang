// Panel logic that does not touch the DOM: catalog types, theme detection, sprite timing, and which
// appearance texts the host's features call for.
import type { StringKey } from '../src/i18n'
import type { HostFeatures } from '../src/protocol'

// Names, blurbs and motion text live in the strings tables (src/strings), keyed by these ids.
export type Accent = {
  id: string
  color: string
  primary: string
  fromWallpaper: boolean
  themeId: string
}

export type FamilyGroup = 'cool' | 'warm' | 'vivid' | 'light'

export type Family = {
  id: string
  base: 'dark' | 'light'
  group: FamilyGroup
  seconds: number
  thumbnail: string
  accents: Accent[]
}

export type PetManifest = {
  spritesheetPath: string
  frame: { width: number; height: number }
  animations: Record<string, { row: number; frames: number; frameDurationsMs: number[] }>
}

/** Panel order of the family groups; each is headed by the `group.<id>` string. */
export const GROUP_ORDER: readonly FamilyGroup[] = ['cool', 'warm', 'vivid', 'light']

/** Families split into the groups of GROUP_ORDER, in that order; empty groups are left out and
 *  families keep their catalog order inside a group. */
export function groupFamilies(families: Family[]): { group: FamilyGroup; families: Family[] }[] {
  return GROUP_ORDER.map((group) => ({ group, families: families.filter((f) => f.group === group) })).filter(
    (g) => g.families.length > 0
  )
}

/** `#rrggbb`, `#rgb` or `rgb(r, g, b)` as upper-case `#RRGGBB`; null for anything else. */
export function normalizeColor(value: string): string | null {
  const v = value.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return `#${h.toUpperCase()}`
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v)
  if (rgb) {
    return `#${rgb
      .slice(1, 4)
      .map((n) => Number(n).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()}`
  }
  return null
}

/** Which of these themes is active, judged by the primary color Orca hands the panel. Two themes never
 *  share a primary within one base, so the match is exact or absent. */
export function detectTheme(
  families: Family[],
  primary: string,
  base: 'dark' | 'light'
): { family: Family; accent: Accent } | null {
  const color = normalizeColor(primary)
  if (!color) {
    return null
  }
  for (const family of families) {
    if (family.base !== base) {
      continue
    }
    const accent = family.accents.find((a) => normalizeColor(a.primary) === color)
    if (accent) {
      return { family, accent }
    }
  }
  return null
}

export type SpriteFrame = { x: number; y: number; ms: number }

/** Background offsets and holds for one animation row. Reduced motion keeps only the first frame. */
export function spriteFrames(manifest: PetManifest, animation: string, reducedMotion: boolean): SpriteFrame[] {
  const anim = manifest.animations[animation] ?? manifest.animations.idle
  const { width, height } = manifest.frame
  const frames = anim.frameDurationsMs.map((ms, i) => ({ x: -i * width, y: -anim.row * height, ms }))
  return reducedMotion ? frames.slice(0, 1) : frames
}

/** The accent the worker last published (appearance.applyKeepingBackground); the active theme when Orca reports its color. */
export type CustomAccent = { familyId: string; color: string; base: 'dark' | 'light' }

export type Active = { family: Family; accent: Accent | null; color: string }

/** The active theme: a bundled variant by its primary color, or the family of the custom accent the
 *  worker last published when Orca's primary is that accent. */
export function detectActive(
  families: Family[],
  primary: string,
  base: 'dark' | 'light',
  custom: CustomAccent | null
): Active | null {
  const bundled = detectTheme(families, primary, base)
  if (bundled) {
    return { ...bundled, color: normalizeColor(bundled.accent.primary) ?? bundled.accent.primary }
  }
  const color = normalizeColor(primary)
  const family = custom && families.find((f) => f.id === custom.familyId)
  if (!color || !family || !custom || custom.base !== base || normalizeColor(custom.color) !== color) {
    return null
  }
  return { family, accent: null, color }
}

/** What this Orca offers the panel: the worker's has() answers, and `glass` when the host offers the
 *  appearance methods and these themes carry glass (scripts/build-custom.mjs). */
export type PanelFeatures = HostFeatures & { glass: boolean }
export type Feature = keyof PanelFeatures

/** Official Orca: none of the appearance methods. */
export const OFFICIAL: PanelFeatures = { selectTheme: false, accent: false, opacity: false, glass: false }

/** A text with a Settings version (`t`) and a version for when the host offers `live` (`tLive`). */
export type LiveText = { t: StringKey; tLive: StringKey; live: Feature }

export function liveTextKey(features: PanelFeatures, text: LiveText): StringKey {
  return features[text.live] ? text.tLive : text.t
}

/** The one line the Themes tab adds under its heading. The setup card already says where in Settings
 *  to switch themes and set opacity, so only a missing custom accent on an Orca that offers the other
 *  controls earns a line; official Orca, with none of them, gets nothing extra. */
export function themesNote(features: HostFeatures): StringKey | null {
  const offersAny = features.selectTheme || features.accent || features.opacity
  return offersAny && !features.accent ? 'look.noCustomAccent' : null
}
