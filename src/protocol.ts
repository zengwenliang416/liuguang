// The panel <-> worker contract, declared once: panel/main.ts and src/worker.ts both read it.
import type { Base } from './accent'
import type { Lang } from './i18n'
import type { panelView, petAnimation, Summary } from './status'

export type StatusSnapshot = {
  summary: Summary
  animation: ReturnType<typeof petAnimation>
  view: ReturnType<typeof panelView>
  petName: string
}

export type PetInfo = { id: string; name: string }

/** Which appearance methods this Orca offers the worker (`orca.host.has`). */
export type HostFeatures = { selectTheme: boolean; accent: boolean; opacity: boolean }

/** The accent the panel last published over a family's wallpaper, in one mode. */
export type AccentState = { familyId: string; color: string; base: Base }

/** Per mode, since each mode has its own theme slot; a mode's entry goes when a bundled theme takes that slot. */
export type AccentStates = Partial<Record<Base, AccentState>>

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
    /** What this Orca lets the worker change, the accent it last published and the opacity it last set. */
    'appearance.state': { output: { features: HostFeatures; accents: AccentStates; opacity: number | null } }
    /** Selects one bundled theme in the slot of its base (appearance.selectTheme); `mode` is that base. */
    'appearance.select': { input: { themeId: string }; output: { mode: Base } }
    /** Publishes a family in any `#RRGGBB` accent, keeping the selected theme's wallpaper (appearance.applyKeepingBackground). */
    'appearance.accent': { input: { familyId: string; color: string }; output: { mode: Base; keptWallpaper: boolean } }
    /** Sets Background Opacity, 0 to 1 (appearance.setBackgroundOpacity). */
    'appearance.opacity': { input: { opacity: number }; output: { opacity: number } }
  }
  interface PluginPanelEvents {
    /** Posted on every status change, and each second while a task works. */
    'status.changed': StatusSnapshot
  }
}
