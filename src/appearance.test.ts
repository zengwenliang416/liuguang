// The appearance requests on Orca's mock host: what each sends to the host, and the refusals.
import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import * as main from './worker'
import { FEATURE_METHODS, hostFeatures, PLUGIN_KEYS } from './appearance'

const ALL_METHODS: readonly string[] = Object.values(FEATURE_METHODS)
const REVISION = 'a'.repeat(64)

const ANSWERS: Record<string, unknown> = {
  'appearance.selectTheme': (params: { dark?: string; light?: string }) => {
    const id = params.dark ?? params.light ?? ''
    if (!id.startsWith(`plugin:${PLUGIN_KEYS[1]}/`)) {
      throw hostError('invalid_params', 'dark: not an app theme this plugin contributes')
    }
    return { light: params.light ?? null, dark: params.dark ?? null, delivery: 'selected' }
  },
  'appearance.applyKeepingBackground': {
    revision: REVISION,
    themeId: `plugin:${PLUGIN_KEYS[1]}/runtime-dark`,
    mode: 'dark',
    delivery: 'published',
    backgroundFrom: `plugin:${PLUGIN_KEYS[1]}/galaxy-a1`
  },
  'appearance.setBackgroundOpacity': (params: { opacity: number }) => ({ opacity: params.opacity, delivery: 'set' })
}

/**
 * An Orca for the worker in which each test states which appearance methods exist. `orca.host.has`
 * answers from `offered`, and the three methods are answered and recorded here from `answers`;
 * every other method goes to the toolchain's mock host. Official Orca's toolchain (host API 1.10)
 * neither lists these methods in has() nor lets its mock answer them, so the tests cannot inherit
 * either from it.
 */
function appearanceOrca(answers: Record<string, unknown> = {}) {
  const mock = mockHost({ results: { 'agents.list': { agents: [] }, 'appearance.read': { revision: REVISION } }, storage: { lang: 'zh-CN' } })
  const table: Record<string, unknown> = { ...ANSWERS, ...answers }
  const calls: { method: string; params: unknown }[] = []
  const answer = async (method: string, params: unknown) => {
    calls.push({ method, params })
    const value = table[method]
    return typeof value === 'function' ? (value as (p: unknown) => unknown)(params) : value
  }
  const worker = (offered: readonly string[]) => ({
    ...main,
    default: (orca: OrcaWorkerApi) => {
      const real = orca.host.call.bind(orca.host) as unknown as (method: string, ...args: unknown[]) => Promise<unknown>
      const call = (method: string, ...args: unknown[]) => (ALL_METHODS.includes(method) ? answer(method, args[0]) : real(method, ...args))
      return main.default({
        ...orca,
        host: { ...orca.host, has: (method: string) => offered.includes(method), call: call as unknown as OrcaWorkerApi['host']['call'] }
      })
    }
  })
  return {
    mount: (offered: readonly string[] = ALL_METHODS) => mountWorker(worker(offered), { host: mock }),
    callsOf: (method: string): unknown[] =>
      ALL_METHODS.includes(method) ? calls.filter((c) => c.method === method).map((c) => c.params) : mock.callsOf(method),
    data: () => mock.data()
  }
}

test('features follow has() method by method', () => {
  assert.deepEqual(hostFeatures(() => false), { selectTheme: false, accent: false, opacity: false })
  assert.deepEqual(hostFeatures((m) => m === 'appearance.setBackgroundOpacity'), {
    selectTheme: false,
    accent: false,
    opacity: true
  })
})

test('the worker logs what has() answered', async () => {
  const worker = await appearanceOrca().mount()
  const state = await worker.request('appearance.state')
  assert.deepEqual(state.features, { selectTheme: true, accent: true, opacity: true })
  assert.ok(worker.logs.some((line) => line.includes('host.has ') && line.includes('"appearance.selectTheme":true')), JSON.stringify(worker.logs))
})

test('selecting a theme finds the plugin key, uses the slot of its base and remembers the key', async () => {
  const host = appearanceOrca()
  const worker = await host.mount()
  assert.deepEqual(await worker.request('appearance.select', { themeId: 'paper-a2' }), { mode: 'light' })
  assert.deepEqual(host.callsOf('appearance.selectTheme'), [
    { light: `plugin:${PLUGIN_KEYS[0]}/paper-a2` },
    { light: `plugin:${PLUGIN_KEYS[1]}/paper-a2` }
  ])
  await worker.request('appearance.select', { themeId: 'galaxy-a3' })
  assert.deepEqual(host.callsOf('appearance.selectTheme').at(-1), { dark: `plugin:${PLUGIN_KEYS[1]}/galaxy-a3` })
  assert.equal(host.data().storage.pluginKey, PLUGIN_KEYS[1])
})

test('an unknown theme is refused before Orca is asked', async () => {
  const host = appearanceOrca()
  const worker = await host.mount()
  await assert.rejects(worker.request('appearance.select', { themeId: 'nope-a1' }), /unknown theme/)
  assert.equal(host.callsOf('appearance.selectTheme').length, 0)
})

test('a free accent publishes the family in that color and keeps the wallpaper', async () => {
  const host = appearanceOrca()
  const worker = await host.mount()
  const result = await worker.request('appearance.accent', { familyId: 'galaxy', color: '#33ccaa' })
  assert.deepEqual(result, { mode: 'dark', keptWallpaper: true })
  const [call] = host.callsOf('appearance.applyKeepingBackground') as { expectedRevision: string; app: string; terminal: string }[]
  assert.equal(call.expectedRevision, REVISION)
  const app = JSON.parse(call.app) as { base: string; tokens: Record<string, string>; background?: unknown }
  assert.equal(app.base, 'dark')
  assert.equal(app.tokens['--primary'], '#33CCAA')
  assert.equal(app.background, undefined)
  assert.equal(JSON.parse(call.terminal).mode, 'dark')
  const galaxy = { familyId: 'galaxy', color: '#33CCAA', base: 'dark' }
  assert.deepEqual((await worker.request('appearance.state')).accents, { dark: galaxy })
  await worker.request('appearance.select', { themeId: 'paper-a2' })
  assert.deepEqual((await worker.request('appearance.state')).accents, { dark: galaxy }, 'a light theme leaves the dark accent')
  await worker.request('appearance.select', { themeId: 'galaxy-a2' })
  assert.deepEqual((await worker.request('appearance.state')).accents, {})
})

test('a stale revision is read again once', async () => {
  let calls = 0
  const host = appearanceOrca({
    'appearance.applyKeepingBackground': () => {
      calls++
      if (calls === 1) {
        throw hostError('conflict', 'appearance changed')
      }
      return { revision: REVISION, themeId: 'plugin:local.liuguang/runtime-light', mode: 'light', delivery: 'published', backgroundFrom: null }
    }
  })
  const worker = await host.mount()
  const result = await worker.request('appearance.accent', { familyId: 'paper', color: '#225588' })
  assert.deepEqual(result, { mode: 'light', keptWallpaper: false })
  assert.equal(host.callsOf('appearance.read').length, 2)
})

test('a color that is not #RRGGBB is refused before Orca is asked', async () => {
  const host = appearanceOrca()
  const worker = await host.mount()
  await assert.rejects(worker.request('appearance.accent', { familyId: 'galaxy', color: 'var(--x)' }), /not a #RRGGBB/)
  assert.equal(host.callsOf('appearance.applyKeepingBackground').length, 0)
})

test('without the methods the worker reports none and refuses each request before Orca is asked', async () => {
  const host = appearanceOrca()
  const worker = await host.mount([])
  assert.deepEqual((await worker.request('appearance.state')).features, { selectTheme: false, accent: false, opacity: false })
  await assert.rejects(worker.request('appearance.select', { themeId: 'galaxy-a1' }), /appearance\.selectTheme is not available/)
  await assert.rejects(worker.request('appearance.accent', { familyId: 'galaxy', color: '#33ccaa' }), /appearance\.applyKeepingBackground is not available/)
  await assert.rejects(worker.request('appearance.opacity', { opacity: 0.6 }), /appearance\.setBackgroundOpacity is not available/)
  for (const method of ALL_METHODS) {
    assert.equal(host.callsOf(method).length, 0, method)
  }
})

test('opacity is set and remembered', async () => {
  const host = appearanceOrca()
  const worker = await host.mount()
  assert.deepEqual(await worker.request('appearance.opacity', { opacity: 0.6 }), { opacity: 0.6 })
  assert.deepEqual(host.callsOf('appearance.setBackgroundOpacity'), [{ opacity: 0.6 }])
  assert.equal((await worker.request('appearance.state')).opacity, 0.6)
})
