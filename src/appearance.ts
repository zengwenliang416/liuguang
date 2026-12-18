// The worker's appearance requests. An Orca build with the host API 1.12 appearance methods lets a
// plugin select its own themes, publish an accent that keeps the wallpaper, and set Background
// Opacity; official Orca has none of these, so each is detected with orca.host.has and the panel
// keeps its Settings steps instead.
import type { OrcaWorkerApi } from 'orca/worker'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseAccent, runtimeAppTheme, type AppTheme, type Base, type ComposerShape } from './accent'
import type { AccentStates, HostFeatures } from './protocol'

export const FEATURE_METHODS = {
  selectTheme: 'appearance.selectTheme',
  accent: 'appearance.applyKeepingBackground',
  opacity: 'appearance.setBackgroundOpacity'
} as const satisfies Record<keyof HostFeatures, keyof AppearanceMethods>

export const ACCENT_KEY = 'accent'
export const OPACITY_KEY = 'opacity'
export const PLUGIN_KEY_KEY = 'pluginKey'

/** Orca names a plugin `<repository owner>.<id>` when installed from the catalog or Git, and
 *  `local.<id>` from a folder; the host API does not tell a plugin which, so the first one the host
 *  accepts is remembered. */
export const PLUGIN_KEYS = ['zengwenliang416.liuguang', 'local.liuguang'] as const

const ROOT = new URL('../', import.meta.url)

type CatalogFamily = { id: string; base: Base; accents: { themeId: string }[] }

/** The three methods' params and results as host API 1.12 declares them. Official Orca's typings
 *  (host API 1.10) do not list them, so the plugin declares them here and calls them through
 *  `appearanceCall`, which type-checks against either version. */
export type AppearanceMethods = {
  'appearance.selectTheme': {
    params: { light?: string; dark?: string }
    result: { light: string | null; dark: string | null; delivery: 'selected' }
  }
  'appearance.applyKeepingBackground': {
    params: { expectedRevision: string; app: string; terminal: string }
    result: { revision: string; themeId: string; mode: Base; delivery: 'published'; backgroundFrom: string | null }
  }
  'appearance.setBackgroundOpacity': {
    params: { opacity: number }
    result: { opacity: number; delivery: 'set' }
  }
}

function appearanceCall(orca: OrcaWorkerApi) {
  const call = orca.host.call.bind(orca.host) as unknown as (method: string, params: unknown) => Promise<unknown>
  return <M extends keyof AppearanceMethods>(method: M, params: AppearanceMethods[M]['params']) =>
    call(method, params) as Promise<AppearanceMethods[M]['result']>
}

export function hostFeatures(has: (method: string) => boolean): HostFeatures {
  return {
    selectTheme: has(FEATURE_METHODS.selectTheme),
    accent: has(FEATURE_METHODS.accent),
    opacity: has(FEATURE_METHODS.opacity)
  }
}

const readJson = async <T>(path: string): Promise<T> =>
  JSON.parse(await readFile(fileURLToPath(new URL(path, ROOT)), 'utf8')) as T

function failure(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

function codeOf(error: unknown): string | undefined {
  return (error as { code?: string } | null)?.code
}

export function registerAppearance(orca: OrcaWorkerApi): HostFeatures {
  const features = hostFeatures((method) => orca.host.has(method))
  const callAppearance = appearanceCall(orca)
  const answers = Object.fromEntries(
    (Object.keys(FEATURE_METHODS) as (keyof HostFeatures)[]).map((f) => [FEATURE_METHODS[f], features[f]])
  )
  orca.log(`host.has ${JSON.stringify(answers)}`)

  const families = readJson<{ families: CatalogFamily[] }>('themes/catalog.json').then((c) => c.families)

  const findTheme = async (themeId: string) => {
    for (const family of await families) {
      if (family.accents.some((accent) => accent.themeId === themeId)) {
        return family
      }
    }
    throw failure('unknown_theme', `unknown theme ${themeId}`)
  }

  const findFamily = async (familyId: string) => {
    const family = (await families).find((f) => f.id === familyId)
    if (!family) {
      throw failure('unknown_theme', `unknown theme family ${familyId}`)
    }
    return family
  }

  const requireFeature = (feature: keyof HostFeatures) => {
    if (!features[feature]) {
      throw failure('unsupported', `${FEATURE_METHODS[feature]} is not available in this Orca`)
    }
  }

  const keyCandidates = async (): Promise<string[]> => {
    const stored = await orca.storage.get(PLUGIN_KEY_KEY)
    const known = PLUGIN_KEYS.filter((key) => key !== stored)
    return typeof stored === 'string' ? [stored, ...known] : [...known]
  }

  const storedAccents = async (): Promise<AccentStates> => ((await orca.storage.get(ACCENT_KEY)) as AccentStates | undefined) ?? {}

  orca.panels.handle('appearance.state', async () => ({
    features,
    accents: await storedAccents(),
    opacity: ((await orca.storage.get(OPACITY_KEY)) as number | undefined) ?? null
  }))

  orca.panels.handle('appearance.select', async ({ themeId }) => {
    requireFeature('selectTheme')
    const family = await findTheme(themeId)
    let lastError: unknown = null
    for (const key of await keyCandidates()) {
      try {
        const id = `plugin:${key}/${themeId}`
        await callAppearance(FEATURE_METHODS.selectTheme, family.base === 'dark' ? { dark: id } : { light: id })
        await orca.storage.set(PLUGIN_KEY_KEY, key)
        const { [family.base]: _replaced, ...kept } = await storedAccents()
        await orca.storage.set(ACCENT_KEY, kept)
        return { mode: family.base }
      } catch (error) {
        // A wrong key is refused as invalid_params; the slot always matches the theme's base here.
        if (codeOf(error) !== 'invalid_params') {
          throw error
        }
        lastError = error
      }
    }
    throw lastError
  })

  orca.panels.handle('appearance.accent', async ({ familyId, color }) => {
    requireFeature('accent')
    const accent = parseAccent(color)
    if (!accent) {
      throw failure('invalid_color', `not a #RRGGBB color: ${color}`)
    }
    const family = await findFamily(familyId)
    const [theme, terminal, look] = await Promise.all([
      readJson<AppTheme>(`themes/${family.accents[0].themeId}.json`),
      readFile(fileURLToPath(new URL(`terminal/${family.id}.json`, ROOT)), 'utf8'),
      readJson<{ composer: ComposerShape }>('custom/look.json')
    ])
    const app = runtimeAppTheme(theme, accent, look.composer)
    const publish = async () => {
      const { revision } = await orca.host.call('appearance.read', {})
      return callAppearance(FEATURE_METHODS.accent, { expectedRevision: revision, app, terminal })
    }
    // A revision goes stale when anything else changes the appearance between read and apply.
    const result = await publish().catch((error: unknown) => {
      if (codeOf(error) === 'conflict') {
        return publish()
      }
      throw error
    })
    const pluginKey = /^plugin:(.+)\/runtime-(?:dark|light)$/.exec(result.themeId)?.[1]
    if (pluginKey) {
      await orca.storage.set(PLUGIN_KEY_KEY, pluginKey)
    }
    await orca.storage.set(ACCENT_KEY, {
      ...(await storedAccents()),
      [family.base]: { familyId: family.id, color: accent, base: family.base }
    })
    return { mode: result.mode, keptWallpaper: result.backgroundFrom !== null }
  })

  orca.panels.handle('appearance.opacity', async ({ opacity }) => {
    requireFeature('opacity')
    const result = await callAppearance(FEATURE_METHODS.opacity, { opacity })
    await orca.storage.set(OPACITY_KEY, result.opacity)
    return { opacity: result.opacity }
  })

  return features
}
