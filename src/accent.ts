// Any accent color as a full app theme: the rules every bundled accent variant follows (themes/*-a1..a3),
// applied to a color the person picks. Pure; the worker publishes the result.

export type Base = 'dark' | 'light'
export type Rgb = readonly number[]
export type Tokens = Readonly<Record<string, string>>

/** The shape of the composer caret and focus edge; the colors come from the accent. */
export type ComposerShape = {
  caret: { style: 'native' | 'smooth'; width: number }
  focusEdge: { glow: number; whileRunning: 'none' | 'pulse' }
}

export type Composer = {
  caret: { style: 'native' | 'smooth'; width: number; color: string }
  focusEdge: { color: string; glow: number; whileRunning: 'none' | 'pulse' }
}

export type AppTheme = {
  schemaVersion?: 1
  base: Base
  tokens: Tokens
  tokenColors?: unknown[]
  background?: unknown
  glass?: unknown
  composer?: unknown
}

const HEX = /^#[0-9A-F]{6}$/

/** `#RRGGBB` in upper case, or null for anything else. */
export function parseAccent(value: string): string | null {
  const v = value.trim().toUpperCase()
  return HEX.test(v) ? v : null
}

export function rgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}

export function hex(color: Rgb): string {
  return `#${color.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

/** `weight` of `a`, the rest of `b`. */
export function mix(a: string, b: string, weight: number): string {
  const [x, y] = [rgb(a), rgb(b)]
  return hex([0, 1, 2].map((i) => x[i] * weight + y[i] * (1 - weight)))
}

/** WCAG relative luminance. */
export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `color` moved toward `toward` in 5% steps until it reaches `ratio` against `on`. */
export function readable(color: string, on: string, toward: string, ratio = 4.5): string {
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(toward, color, step / 20)
    if (contrast(candidate, on) >= ratio) {
      return candidate
    }
  }
  return toward
}

const INK = ['#14110F', '#FFFFFF'] as const

/** The bundled accents' text-on-accent color that reads better on `color`. */
export function inkOn(color: string): string {
  return contrast(INK[0], color) >= contrast(INK[1], color) ? INK[0] : INK[1]
}

/** Replaces the accent-derived tokens of a bundled theme with ones derived from `color`. */
export function accentTokens(tokens: Tokens, base: Base, color: string): Tokens {
  const fg = tokens['--foreground']
  const bg = tokens['--background']
  const ink = inkOn(color)
  const mixed = (weights: readonly [number, number, number]) => {
    const [p, f, b] = [rgb(color), rgb(fg), rgb(bg)]
    return hex([0, 1, 2].map((i) => p[i] * weights[0] + f[i] * weights[1] + b[i] * weights[2]))
  }
  const dark = base === 'dark'
  return {
    ...tokens,
    '--primary': color,
    '--primary-foreground': ink,
    '--sidebar-primary-foreground': ink,
    '--theme-accent-foreground': ink,
    '--ring': color,
    '--chart-1': color,
    '--sidebar-primary': color,
    '--sidebar-ring': color,
    '--worktree-sidebar-ring': color,
    '--split-divider-hover': color,
    '--text-link': readable(color, bg, fg),
    '--accent': mix(color, bg, 0.14),
    '--sidebar-accent': mix(color, bg, 0.14),
    '--chat-user-message': mix(color, bg, dark ? 0.24 : 0.15),
    ...(dark ? { '--chat-inline-code': mix(color, bg, 0.16) } : {}),
    '--chat-inline-code-foreground': mix(color, fg, 0.45),
    '--chat-muted-foreground': mixed(dark ? [0.2, 0.63, 0.17] : [0.15, 0.7, 0.15]),
    '--worktree-sidebar-active': `${color}2E`,
    '--worktree-sidebar-active-border': `${color}8C`,
    '--editor-selection': `${color}4C`,
    '--chat-selection': `${color}${dark ? '60' : '4C'}`
  }
}

export function composerFor(color: string, shape: ComposerShape): Composer {
  return {
    caret: { ...shape.caret, color },
    focusEdge: { color, ...shape.focusEdge }
  }
}

/** A bundled theme in `color`, as `appearance.applyKeepingBackground` takes it: no background of its
 *  own (the host lends the selected theme's), the bundled syntax colors, the composer in the accent. */
export function runtimeAppTheme(theme: AppTheme, color: string, shape: ComposerShape): string {
  return JSON.stringify({
    schemaVersion: 1,
    base: theme.base,
    tokens: accentTokens(theme.tokens, theme.base, color),
    ...(theme.tokenColors ? { tokenColors: theme.tokenColors } : {}),
    composer: composerFor(color, shape)
  })
}
