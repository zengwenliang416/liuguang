// The appearance controls: switching themes from the list, the accent card and the opacity slider.
// Each appears only when the worker reports its host method; official Orca keeps the setup card's
// Settings steps.
import { contrast, parseAccent } from '../src/accent'
import { familyKey, themeTitle, zh, type StringKey, type Translate } from '../src/i18n'
import type { AccentStates } from '../src/protocol'
import { liveTextKey, themesNote, type Accent, type Active, type Family, type Feature, type PanelFeatures } from './model'

export type AppearanceState = {
  features: PanelFeatures
  custom: AccentStates
  opacity: number | null
}

export const SUGGESTED_OPACITY = 0.6
const EXAMPLE_HEX = '#C59BFF'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

function message(error: unknown): string {
  return (error as Error).message
}

/** Shows `data-show-on` / `data-show-off` elements by feature and swaps `data-t-live` text in. */
export function applyFeatures(features: PanelFeatures, t: Translate, params: Record<string, string>): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-show-on]')) {
    el.hidden = !features[el.dataset.showOn as Feature]
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-show-off]')) {
    el.hidden = features[el.dataset.showOff as Feature]
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-t-live]')) {
    const text = { t: el.dataset.t as StringKey, tLive: el.dataset.tLive as StringKey, live: el.dataset.live as Feature }
    el.textContent = t(liveTextKey(features, text), params)
  }
  const note = themesNote(features)
  $('theme-note').textContent = note ? t(note) : ''
}

/** `<brand> · <family>` in Chinese: how the picker would name a family, for a custom accent that has no variant title. */
export function familyTitle(family: Family): string {
  return `${zh('brand')} · ${zh(familyKey(family.id, 'name'))}`
}

export function formatOpacity(value: number): string {
  return value.toFixed(2).replace(/0$/, '')
}

export type Controls = {
  /** Rebuilds the accent card for the active theme. */
  renderStudio(active: Active | null): void
  /** Selects a bundled variant; the note says where it went when that is not the current mode. */
  switchTheme(family: Family, accent: Accent): Promise<void>
  /** Puts the slider on the opacity the worker last set, or the suggested one. */
  syncOpacity(): void
}

/**
 * Wires the accent card and the slider. `state` is shared with the caller, which re-renders the theme
 * list through `changed` after a switch or an accent lands (Orca's theme event may come first).
 */
export function mountControls(
  state: AppearanceState,
  t: Translate,
  currentBase: () => 'dark' | 'light',
  changed: () => void
): Controls {
  let studioFamily: Family | null = null
  let busy = false

  const background = () => getComputedStyle(document.documentElement).getPropertyValue('--orca-background').trim()
  const setStatus = (text: string) => {
    $('studio-status').textContent = text
  }
  const applyButton = $<HTMLButtonElement>('studio-apply')

  const applyAccent = async (raw: string) => {
    const color = parseAccent(raw)
    if (!color) {
      setStatus(t('studio.badHex', { example: EXAMPLE_HEX }))
      return
    }
    if (!studioFamily || busy) {
      return
    }
    busy = true
    applyButton.disabled = true
    setStatus(t('studio.applying'))
    try {
      const result = await orca.plugin.request('appearance.accent', { familyId: studioFamily.id, color })
      state.custom = { ...state.custom, [result.mode]: { familyId: studioFamily.id, color, base: result.mode } }
      const bg = parseAccent(background())
      const ratio = bg ? contrast(color, bg) : 21
      const done = t(result.keptWallpaper ? 'studio.applied' : 'studio.appliedNoWallpaper', { color })
      setStatus(ratio < 4.5 ? `${done} ${t('studio.contrastNote', { ratio: ratio.toFixed(1) })}` : done)
      $('theme-note').textContent = ''
      changed()
    } catch (error) {
      setStatus(t('studio.failed', { message: message(error) }))
    } finally {
      busy = false
      applyButton.disabled = studioFamily === null
    }
  }

  const switchTheme = async (family: Family, accent: Accent) => {
    const note = $('theme-note')
    const title = themeTitle(family.id, accent.themeId)
    note.textContent = t('theme.switching')
    try {
      const { mode } = await orca.plugin.request('appearance.select', { themeId: accent.themeId })
      const { [mode]: _replaced, ...kept } = state.custom
      state.custom = kept
      setStatus('')
      note.textContent =
        mode === currentBase()
          ? t('theme.switched', { title })
          : t('theme.switchedOtherMode', { title, mode: t(mode === 'dark' ? 'mode.dark' : 'mode.light') })
      changed()
    } catch (error) {
      note.textContent = t('theme.switchFailed', { message: message(error) })
    }
  }

  const colorInput = $<HTMLInputElement>('studio-color')
  const hexInput = $<HTMLInputElement>('studio-hex')
  colorInput.addEventListener('input', () => {
    hexInput.value = colorInput.value.toUpperCase()
  })
  colorInput.addEventListener('change', () => void applyAccent(colorInput.value))
  hexInput.addEventListener('input', () => {
    const color = parseAccent(hexInput.value)
    if (color) {
      colorInput.value = color.toLowerCase()
    }
  })
  hexInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      void applyAccent(hexInput.value)
    }
  })
  applyButton.addEventListener('click', () => void applyAccent(hexInput.value))

  const range = $<HTMLInputElement>('dial-range')
  const showOpacity = (value: number | null) => {
    const output = $('dial-value')
    output.classList.toggle('unset', value === null)
    output.textContent = value === null ? t('dial.unset') : formatOpacity(value)
  }
  const setOpacity = async (value: number) => {
    $('dial-status').textContent = ''
    try {
      const { opacity } = await orca.plugin.request('appearance.opacity', { opacity: value })
      state.opacity = opacity
      showOpacity(opacity)
      $('dial-status').textContent = t('dial.applied', { value: formatOpacity(opacity) })
    } catch (error) {
      $('dial-status').textContent = t('dial.failed', { message: message(error) })
    }
  }
  range.addEventListener('input', () => showOpacity(Number(range.value)))
  range.addEventListener('change', () => void setOpacity(Number(range.value)))
  const suggest = $<HTMLButtonElement>('dial-suggest')
  suggest.textContent = t('dial.suggest', { value: formatOpacity(SUGGESTED_OPACITY) })
  suggest.addEventListener('click', () => {
    range.value = String(SUGGESTED_OPACITY)
    void setOpacity(SUGGESTED_OPACITY)
  })

  return {
    switchTheme,
    syncOpacity() {
      range.value = String(state.opacity ?? SUGGESTED_OPACITY)
      showOpacity(state.opacity)
    },
    renderStudio(active) {
      studioFamily = active?.family ?? null
      colorInput.disabled = !active
      hexInput.disabled = !active
      applyButton.disabled = !active || busy
      // Orca hands the frame its new colors after the worker answers, so a render can briefly find no
      // active theme; that only shows the hint and leaves the status line alone.
      $('studio-need').hidden = !!active
      if (!active) {
        $('studio-family').textContent = ''
        $('studio-swatches').replaceChildren()
        return
      }
      $('studio-family').textContent = t('studio.family', { name: t(familyKey(active.family.id, 'name')) })
      if (document.activeElement !== hexInput) {
        hexInput.value = active.color
        colorInput.value = active.color.toLowerCase()
      }
      $('studio-swatches').replaceChildren(
        ...active.family.accents.map((accent) => {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'swatch-button'
          button.setAttribute('aria-pressed', String(active.accent === accent))
          button.style.setProperty('--swatch', accent.color)
          const title = t('accent.switchTo', { title: themeTitle(active.family.id, accent.themeId) })
          button.title = title
          button.setAttribute('aria-label', title)
          button.addEventListener('click', () => void switchTheme(active.family, accent))
          return button
        })
      )
    }
  }
}
