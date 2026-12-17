// What the status bar and the panel show, derived from Orca's agent status stream.
// Pure: no host calls, no clocks; callers pass `now` and the language's translate function.
import type { Translate } from './i18n'

export type AgentState = 'working' | 'blocked' | 'waiting' | 'done'

export type AgentStatusInput = {
  key: string
  state: AgentState
  at: number
  /** When the agent entered `state`, if Orca reported it; else `at`. */
  stateStartedAt?: number
}

export type PaneStatus = {
  state: AgentState
  updatedAt: number
  /** Start of the current working stretch; kept through `done` to report how long it took. */
  workingSince: number | null
}

export type Panes = Readonly<Record<string, PaneStatus>>

export type Summary =
  | { kind: 'idle' }
  | { kind: 'working'; since: number; count: number }
  | { kind: 'waiting'; count: number }
  | { kind: 'done'; durationMs: number | null; at: number }

/** Same as Orca's own rule: status older than this no longer counts. */
export const STALE_AFTER_MS = 30 * 60 * 1000
/** How long a finished task stays on the status bar. */
export const DONE_VISIBLE_MS = 10 * 60 * 1000

export function applyStatus(panes: Panes, input: AgentStatusInput): Panes {
  const previous = panes[input.key]
  const startedAt = input.stateStartedAt ?? input.at
  let workingSince: number | null
  if (input.state === 'working') {
    workingSince = previous?.state === 'working' && previous.workingSince !== null ? previous.workingSince : startedAt
  } else if (input.state === 'done') {
    workingSince = previous?.workingSince ?? null
  } else {
    // A person is needed: the stretch keeps running, so keep its start.
    workingSince = previous?.workingSince ?? null
  }
  return { ...panes, [input.key]: { state: input.state, updatedAt: input.at, workingSince } }
}

/** Needs-a-person beats working beats a recent finish, as Orca's pet does. */
export function summarize(panes: Panes, now: number): Summary {
  let waiting = 0
  let working = 0
  let earliestWork = Infinity
  let latestDone: { at: number; durationMs: number | null } | null = null
  for (const pane of Object.values(panes)) {
    if (now - pane.updatedAt > STALE_AFTER_MS) {
      continue
    }
    if (pane.state === 'blocked' || pane.state === 'waiting') {
      waiting += 1
    } else if (pane.state === 'working') {
      working += 1
      earliestWork = Math.min(earliestWork, pane.workingSince ?? pane.updatedAt)
    } else if (now - pane.updatedAt <= DONE_VISIBLE_MS && (!latestDone || pane.updatedAt > latestDone.at)) {
      latestDone = {
        at: pane.updatedAt,
        durationMs: pane.workingSince === null ? null : Math.max(0, pane.updatedAt - pane.workingSince)
      }
    }
  }
  if (waiting > 0) {
    return { kind: 'waiting', count: waiting }
  }
  if (working > 0) {
    return { kind: 'working', since: earliestWork, count: working }
  }
  if (latestDone) {
    return { kind: 'done', durationMs: latestDone.durationMs, at: latestDone.at }
  }
  return { kind: 'idle' }
}

/** `mm:ss`, or `h:mm:ss` from one hour. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`
}

export type StatusBarIcon = 'activity' | 'bell' | 'check'
export type StatusBarTone = 'accent' | 'warning' | 'success'

export type StatusBarView =
  | { visible: false }
  | { visible: true; text: string; icon: StatusBarIcon; tone: StatusBarTone; tooltip: string }

export function statusBarView(summary: Summary, petName: string, now: number, t: Translate): StatusBarView {
  switch (summary.kind) {
    case 'idle':
      return { visible: false }
    case 'working': {
      const elapsed = formatElapsed(now - summary.since)
      return {
        visible: true,
        text:
          summary.count > 1
            ? t('status.workingMany', { pet: petName, elapsed, count: summary.count })
            : t('status.working', { pet: petName, elapsed }),
        icon: 'activity',
        tone: 'accent',
        tooltip: t('status.workingTip', { pet: petName, elapsed })
      }
    }
    case 'waiting':
      return {
        visible: true,
        text:
          summary.count > 1
            ? t('status.waitingMany', { pet: petName, count: summary.count })
            : t('status.waiting', { pet: petName }),
        icon: 'bell',
        tone: 'warning',
        tooltip: t('status.waitingTip')
      }
    case 'done':
      return {
        visible: true,
        text:
          summary.durationMs === null
            ? t('status.done', { pet: petName })
            : t('status.doneIn', { pet: petName, elapsed: formatElapsed(summary.durationMs) }),
        icon: 'check',
        tone: 'success',
        tooltip: t('status.doneTip')
      }
  }
}

/** The pet animation row that matches a summary, as Orca's own pet picks it. */
export function petAnimation(summary: Summary): 'idle' | 'running' | 'waiting' | 'review' {
  switch (summary.kind) {
    case 'idle':
      return 'idle'
    case 'working':
      return 'running'
    case 'waiting':
      return 'waiting'
    case 'done':
      return 'review'
  }
}

export type PanelView = { label: string; detail: string }

/** The pet page's state line, worded like the status bar. */
export function panelView(summary: Summary, now: number, t: Translate): PanelView {
  const label = t(`anim.${petAnimation(summary)}`)
  switch (summary.kind) {
    case 'idle':
      return { label, detail: t('view.idle') }
    case 'working': {
      const elapsed = formatElapsed(now - summary.since)
      return {
        label,
        detail: summary.count > 1 ? t('view.workingMany', { elapsed, count: summary.count }) : t('view.working', { elapsed })
      }
    }
    case 'waiting':
      return { label, detail: summary.count > 1 ? t('view.waitingMany', { count: summary.count }) : t('status.waitingTip') }
    case 'done':
      return {
        label,
        detail: summary.durationMs === null ? t('view.done') : t('view.doneIn', { elapsed: formatElapsed(summary.durationMs) })
      }
  }
}
