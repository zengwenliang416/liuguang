// The panel <-> worker contract, declared once: panel/main.ts and src/worker.ts both read it.
import type { Lang } from './i18n'
import type { panelView, petAnimation, Summary } from './status'

export type StatusSnapshot = {
  summary: Summary
  animation: ReturnType<typeof petAnimation>
  view: ReturnType<typeof panelView>
  petName: string
}

export type PetInfo = { id: string; name: string }

declare module 'orca' {
  interface PluginRequests {
    /** The current task summary, the pet row it maps to and the wording the panel shows. */
    'status.get': { output: StatusSnapshot }
    /** The bundled pets and the one the panel last picked. */
    'pets.list': { output: { pets: PetInfo[]; selected: string } }
    /** Remembers the pet the panel picked; the status bar takes its name. */
    'pets.select': { input: { id: string }; output: { selected: string } }
    /** Tells the worker Orca's interface language, which only the panel can read; the worker keeps it. */
    'locale.set': { input: { lang: Lang }; output: { lang: Lang } }
    /** Copies one pet bundle, named in the current language, to ~/Downloads/<pets folder>/<name> and answers that folder. */
    'pets.export': { input: { id: string }; output: { path: string } }
  }
  interface PluginPanelEvents {
    /** Posted on every status change, and each second while a task works. */
    'status.changed': StatusSnapshot
  }
}
