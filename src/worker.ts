// Liuguang's worker: owns the agent status summary, drives the status bar item, answers the panel,
// exports pet bundles and makes the appearance changes the host allows (./appearance). Orca starts
// it when the plugin is enabled (it has a status bar item) and keeps it running.
import type { OrcaWorkerApi } from 'orca/worker'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyStatus,
  DONE_VISIBLE_MS,
  panelView,
  petAnimation,
  statusBarView,
  summarize,
  type AgentState,
  type Panes
} from './status'
import { isLang, petKey, pickLang, translator, type Lang, type Translate } from './i18n'
import type { PetInfo, StatusSnapshot } from './protocol'
import { registerAppearance } from './appearance'

export const STATUS_ITEM = 'task'
export const PET_KEY = 'pet'
export const DEFAULT_PET = 'orca'
export const LANG_KEY = 'lang'
const PETS_DIR = fileURLToPath(new URL('../pets/', import.meta.url))


type AgentEvent = {
  paneKey: string
  terminalId?: string
  state: AgentState
  receivedAt: number
  mainAgent?: { state: AgentState; stateStartedAt: number }
}

export async function listPetIds(dir = PETS_DIR): Promise<string[]> {
  return JSON.parse(await readFile(join(dir, 'index.json'), 'utf8')) as string[]
}

/** `~/Downloads/<pets folder>/<name>`: a folder Orca's pet menu (Import .codex-pet bundle…) accepts as is. */
export function exportTarget(name: string, t: Translate, home = homedir()): string {
  return join(home, 'Downloads', t('pet.exportFolder'), name)
}

/** Until the panel reports Orca's language, the worker goes by the process locale. */
function processLang(): Lang {
  return pickLang(Intl.DateTimeFormat().resolvedOptions().locale)
}

/** Stops the running worker's timers; set by activate, run by deactivate. */
let stopWorker: (() => void) | null = null

export function deactivate(): void {
  stopWorker?.()
  stopWorker = null
}

export default function activate(orca: OrcaWorkerApi): void {
  let panes: Panes = {}
  let lang: Lang = processLang()
  let t = translator(lang)
  let petIds: string[] = []
  let petId = DEFAULT_PET
  let stopped = false
  let ticker: ReturnType<typeof setInterval> | null = null
  let doneTimer: ReturnType<typeof setTimeout> | null = null
  stopWorker = () => {
    stopped = true
    if (ticker) {
      clearInterval(ticker)
    }
    if (doneTimer) {
      clearTimeout(doneTimer)
    }
    ticker = null
    doneTimer = null
  }

  const keyOf = (event: { terminalId?: string | null; paneKey?: string }) =>
    event.terminalId ? `t:${event.terminalId}` : `p:${event.paneKey}`

  const snapshot = (now = Date.now()): StatusSnapshot => {
    const summary = summarize(panes, now)
    return { summary, animation: petAnimation(summary), view: panelView(summary, now, t), petName: petName(petId) }
  }

  const render = async () => {
    if (stopped) {
      return
    }
    const now = Date.now()
    const current = snapshot(now)
    const { summary } = current
    const view = statusBarView(summary, petName(petId), now, t)
    await orca.host.call(
      'statusBar.update',
      view.visible
        ? { id: STATUS_ITEM, visible: true, text: view.text, icon: view.icon, tone: view.tone, tooltip: view.tooltip }
        : { id: STATUS_ITEM, visible: false }
    )
    if (stopped) {
      return
    }
    // The elapsed time only moves while something works.
    if (summary.kind === 'working' && !ticker) {
      ticker = setInterval(() => void render(), 1000)
    } else if (summary.kind !== 'working' && ticker) {
      clearInterval(ticker)
      ticker = null
    }
    if (doneTimer) {
      clearTimeout(doneTimer)
      doneTimer = null
    }
    if (summary.kind === 'done') {
      doneTimer = setTimeout(() => void render(), Math.max(0, summary.at + DONE_VISIBLE_MS - now) + 50)
    }
    orca.panels.post('status.changed', current)
  }

  const storedPet = async (): Promise<string> => {
    const stored = await orca.storage.get(PET_KEY)
    return typeof stored === 'string' && petIds.includes(stored) ? stored : DEFAULT_PET
  }

  const petName = (id: string) => t(petKey(id, 'name'))
  const petInfo = (id: string): PetInfo => ({ id, name: petName(id) })

  const findPet = (id: string): string => {
    if (!petIds.includes(id)) {
      throw Object.assign(new Error(`unknown pet ${id}`), { code: 'unknown_pet' })
    }
    return id
  }

  const useLang = (next: Lang) => {
    lang = next
    t = translator(next)
  }

  // Everything below waits for this: the pet list, the chosen pet and the agents already running.
  const ready = (async () => {
    petIds = await listPetIds()
    petId = await storedPet()
    const storedLang = await orca.storage.get(LANG_KEY)
    if (isLang(storedLang)) {
      useLang(storedLang)
    }
    try {
      const { agents } = await orca.host.call('agents.list', {})
      for (const agent of agents) {
        if (agent.terminalId) {
          panes = applyStatus(panes, {
            key: `t:${agent.terminalId}`,
            state: agent.state,
            // A finish found at start dates from when it happened, so an old one stays hidden.
            at: agent.state === 'done' ? agent.stateStartedAt : Date.now(),
            stateStartedAt: agent.stateStartedAt
          })
        }
      }
    } catch (error) {
      // No focused workspace yet: agents.list refuses; events fill the picture in.
      orca.log(`agents.list unavailable at start: ${(error as { code?: string }).code ?? String(error)}`)
    }
    await render()
  })()

  orca.events.on('agent.status.changed', async (event: AgentEvent) => {
    await ready
    panes = applyStatus(panes, {
      key: keyOf(event),
      state: event.state,
      at: event.receivedAt,
      stateStartedAt: event.mainAgent?.state === event.state ? event.mainAgent.stateStartedAt : undefined
    })
    await render()
  })

  registerAppearance(orca)

  orca.panels.handle('status.get', async () => {
    await ready
    return snapshot()
  })

  orca.panels.handle('pets.list', async () => {
    await ready
    return { pets: petIds.map(petInfo), selected: await storedPet() }
  })

  orca.panels.handle('pets.select', async (input) => {
    await ready
    petId = findPet(input.id)
    await orca.storage.set(PET_KEY, petId)
    await render()
    return { selected: petId }
  })

  orca.panels.handle('locale.set', async (input) => {
    await ready
    if (!isLang(input.lang)) {
      throw Object.assign(new Error(`unknown language ${String(input.lang)}`), { code: 'unknown_lang' })
    }
    if (input.lang !== lang) {
      useLang(input.lang)
      await orca.storage.set(LANG_KEY, input.lang)
      await render()
    }
    return { lang }
  })

  orca.panels.handle('pets.export', async (input) => {
    await ready
    const id = findPet(input.id)
    const target = exportTarget(petName(id), t)
    await mkdir(target, { recursive: true })
    await cp(join(PETS_DIR, id), target, { recursive: true, force: true })
    // The bundled pet.json is the Chinese one; Orca's pet menu shows the exported names.
    const manifestPath = join(target, 'pet.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
    manifest.displayName = petName(id)
    manifest.description = t(petKey(id, 'description'))
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    return { path: target }
  })
}
