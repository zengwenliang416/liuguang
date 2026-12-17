// Panel logic that does not touch the DOM: catalog types, theme detection, sprite timing.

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
