// Liuguang panel: four tabs, grouped theme list, theme detection, wallpaper preview, pet preview and export,
// and, where Orca offers the appearance methods, the theme, accent and opacity controls (./appearance).
// Every string comes from the strings tables (src/strings) in the language Orca hands the frame.
import {
  detectActive,
  groupFamilies,
  OFFICIAL,
  spriteFrames,
  type Family,
  type PetManifest
} from './model'

import type { StatusSnapshot as Snapshot } from '../src/protocol'
import { accentKey, familyKey, petKey, pickLang, themeTitle, translator, zh, type StringKey } from '../src/i18n'
import { applyFeatures, familyTitle, mountControls, type AppearanceState } from './appearance'

const lang = pickLang(orca.locale || navigator.language)
const t = translator(lang)
document.documentElement.lang = lang
const PREFIX = zh('theme.prefix', { brand: zh('brand') })
const STATIC_PARAMS = { prefix: PREFIX, zh: zh('brand') }

for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
  el.textContent = t(el.dataset.t as StringKey, STATIC_PARAMS)
}
for (const el of document.querySelectorAll<HTMLElement>('[data-t-aria]')) {
  el.setAttribute('aria-label', t(el.dataset.tAria as StringKey, STATIC_PARAMS))
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

// ---- tabs -----------------------------------------------------------------------------------

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]

function selectTab(tab: HTMLButtonElement, focus = false): void {
  for (const t of tabs) {
    const on = t === tab
    t.setAttribute('aria-selected', String(on))
    t.tabIndex = on ? 0 : -1
    $(t.getAttribute('aria-controls')!).hidden = !on
  }
  if (focus) {
    tab.focus()
  }
  if (tab.id !== 'tab-wall') {
    stopPreview()
  }
  window.scrollTo(0, 0)
}

for (const tab of tabs) {
  tab.addEventListener('click', () => selectTab(tab))
  tab.addEventListener('keydown', (event) => {
    const i = tabs.indexOf(tab)
    const next =
      event.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length]
      : event.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length]
      : event.key === 'Home' ? tabs[0]
      : event.key === 'End' ? tabs[tabs.length - 1]
      : null
    if (next) {
      event.preventDefault()
      selectTab(next, true)
    }
  })
}

// ---- themes and wallpapers ------------------------------------------------------------------

let families: Family[] = []
/** Official Orca until the worker reports what this host offers. */
const appearance: AppearanceState = { features: OFFICIAL, custom: {}, opacity: null }
const controls = mountControls(appearance, t, () => base(), () => renderFamilies())
/** The family the wallpaper page shows; null follows the active theme. */
let picked: Family | null = null

function base(): 'dark' | 'light' {
  return document.documentElement.classList.contains('light') ? 'light' : 'dark'
}

function groupSection<T extends HTMLElement>(label: string, count: number, list: HTMLUListElement, items: T[]): HTMLElement {
  const section = document.createElement('section')
  section.className = 'group'
  const head = document.createElement('h3')
  head.className = 'group-head'
  head.textContent = t('group.count', { label, count })
  list.append(...items)
  section.append(head, list)
  return section
}

/** The family's name in the UI language. */
function familyName(family: Family): string {
  return t(familyKey(family.id, 'name'))
}

function familyCard(family: Family, active: ReturnType<typeof detectActive>): HTMLLIElement {
  const inUse = active?.family === family
  const li = document.createElement('li')
  li.className = 'family' + (inUse ? ' in-use' : '')
  const img = document.createElement('img')
  img.src = family.thumbnail
  img.alt = t('family.wallpaperAlt', { name: familyName(family) })
  const body = document.createElement('div')
  const head = document.createElement('div')
  head.className = 'family-head'
  const name = document.createElement('strong')
  name.textContent = t('family.heading', { zh: zh(familyKey(family.id, 'name')), en: familyName(family) })
  head.append(name)
  if (inUse) {
    const badge = document.createElement('span')
    badge.className = 'badge on'
    badge.textContent = t('badge.inUse')
    head.append(badge)
  }
  const blurb = document.createElement('p')
  blurb.className = 'blurb'
  blurb.textContent = t(familyKey(family.id, 'blurb'))
  const accents = document.createElement('ul')
  accents.className = 'accents'
  accents.setAttribute('aria-label', t('accents.label', { name: familyName(family) }))
  for (const accent of family.accents) {
    const item = document.createElement('li')
    item.className = active?.accent === accent ? 'on' : ''
    const title = themeTitle(family.id, accent.themeId)
    // With appearance.selectTheme the chip selects that variant; without it, it only names it.
    const chip = appearance.features.selectTheme ? document.createElement('button') : item
    if (chip !== item) {
      const button = chip as HTMLButtonElement
      button.type = 'button'
      button.className = 'chip'
      button.setAttribute('aria-pressed', String(active?.accent === accent))
      button.title = t('accent.switchTo', { title })
      button.addEventListener('click', () => void controls.switchTheme(family, accent))
      item.append(button)
    } else {
      item.title = t('accent.pick', { title })
    }
    const dot = document.createElement('span')
    dot.className = 'swatch'
    dot.style.background = accent.color
    const text = document.createElement('span')
    text.textContent = t(accent.fromWallpaper ? 'accent.chipFromWallpaper' : 'accent.chip', {
      zh: zh(accentKey(accent.themeId)),
      en: t(accentKey(accent.themeId))
    })
    chip.append(dot, text)
    accents.append(item)
  }
  body.append(head, blurb, accents)
  li.append(img, body)
  return li
}

function renderFamilies(): void {
  const primary = getComputedStyle(document.documentElement).getPropertyValue('--orca-primary')
  const active = detectActive(families, primary, base(), appearance.custom[base()] ?? null)
  $('current-theme').textContent = !active
    ? t('look.notOurs', { prefix: PREFIX })
    : active.accent
      ? t(appearance.features.selectTheme ? 'look.currentLive' : 'look.current', {
          title: themeTitle(active.family.id, active.accent.themeId)
        })
      : t('look.currentCustom', { title: familyTitle(active.family), color: active.color })
  controls.renderStudio(active)

  const groups = groupFamilies(families)
  $('families').replaceChildren(
    ...groups.map((g) => {
      const list = document.createElement('ul')
      list.className = 'families'
      return groupSection(t(`group.${g.group}`), g.families.length, list, g.families.map((f) => familyCard(f, active)))
    })
  )

  const shown = picked ?? active?.family ?? families[0]
  if (shown) {
    const image = $<HTMLImageElement>('stage-image')
    if (!image.src.endsWith(`/media/${shown.id}.webp`)) {
      stopPreview()
      image.src = `../media/${shown.id}.webp`
      image.alt = t('family.wallpaperAlt', { name: familyName(shown) })
      $<HTMLVideoElement>('stage-video').src = `../media/${shown.id}.mp4`
    }
    const note = t(active?.family === shown ? 'badge.inUse' : picked ? 'stage.preview' : 'stage.suggested')
    $('stage-name').textContent = t('stage.name', { name: familyName(shown), note })
    $('stage-motion').textContent = t('stage.motion', { motion: t(familyKey(shown.id, 'motion')) })
  }

  $('walls').replaceChildren(
    ...groups.map((g) => {
      const list = document.createElement('ul')
      list.className = 'walls'
      const items = g.families.map((family) => {
        const li = document.createElement('li')
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'wall'
        button.setAttribute('aria-pressed', String(family === shown))
        button.title = t('wall.previewTitle', { name: familyName(family) })
        const img = document.createElement('img')
        img.src = family.thumbnail
        img.alt = ''
        const name = document.createElement('strong')
        name.textContent = familyName(family)
        const motion = document.createElement('span')
        motion.textContent = t('wall.loop', { seconds: family.seconds })
        button.append(img, name, motion)
        button.addEventListener('click', () => {
          picked = family
          renderFamilies()
          $('stage').scrollIntoView({ block: 'nearest' })
        })
        li.append(button)
        return li
      })
      return groupSection(t(`group.${g.group}`), g.families.length, list, items)
    })
  )
}

function stopPreview(): void {
  const video = $<HTMLVideoElement>('stage-video')
  video.pause()
  video.hidden = true
  $('preview-motion').textContent = t('wall.previewMotion')
}

function syncMotionNote(): void {
  const button = $<HTMLButtonElement>('preview-motion')
  button.disabled = reducedMotion.matches
  $('motion-note').textContent = reducedMotion.matches ? t('wall.reducedMotion') : ''
  if (reducedMotion.matches) {
    stopPreview()
  }
}

$('preview-motion').addEventListener('click', () => {
  const video = $<HTMLVideoElement>('stage-video')
  if (video.hidden) {
    video.hidden = false
    void video.play()
    $('preview-motion').textContent = t('wall.stopPreview')
  } else {
    stopPreview()
  }
})

// ---- pets ------------------------------------------------------------------------------------

type PetEntry = { id: string; manifest: PetManifest }
let pets: PetEntry[] = []
let selectedPet = 'orca'
let animation = 'idle'

function animationLabel(name: string): string {
  const known = ['idle', 'running', 'waiting', 'review'].includes(name) ? name : 'idle'
  return t(`anim.${known}` as StringKey)
}
const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>()

function animate(el: HTMLElement, pet: PetEntry, name: string, scale: number): void {
  clearTimeout(timers.get(el))
  const frames = spriteFrames(pet.manifest, name, reducedMotion.matches)
  const sheet = `../pets/${pet.id}/${pet.manifest.spritesheetPath}`
  el.style.backgroundImage = `url("${sheet}")`
  el.style.backgroundSize = `${8 * pet.manifest.frame.width * scale}px auto`
  let i = 0
  const step = () => {
    const f = frames[i]
    el.style.backgroundPosition = `${f.x * scale}px ${f.y * scale}px`
    if (frames.length > 1) {
      timers.set(el, setTimeout(step, f.ms))
      i = (i + 1) % frames.length
    }
  }
  step()
}

function heroScale(): number {
  return $('pet-hero').clientWidth / 64 || 2
}

function renderPets(): void {
  const current = pets.find((p) => p.id === selectedPet) ?? pets[0]
  if (!current) {
    return
  }
  const currentName = t(petKey(current.id, 'name'))
  $('pet-hero-name').textContent = currentName
  $('pet-hero').setAttribute('aria-label', t('pet.hero.aria', { name: currentName, state: animationLabel(animation) }))
  animate($('pet-hero'), current, animation, heroScale())

  const group = $('pets')
  group.replaceChildren(
    ...pets.map((pet) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'radio')
      button.setAttribute('aria-checked', String(pet.id === current.id))
      const sprite = document.createElement('div')
      sprite.className = 'sprite sprite-sm'
      sprite.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.textContent = t(petKey(pet.id, 'name'))
      button.append(sprite, label)
      button.addEventListener('click', () => void choosePet(pet.id))
      animate(sprite, pet, 'idle', 1)
      return button
    })
  )

  $('reactions').replaceChildren(
    ...['idle', 'running', 'waiting', 'review'].map((name) => {
      const li = document.createElement('li')
      li.className = name === animation ? 'on' : ''
      const sprite = document.createElement('div')
      sprite.className = 'sprite sprite-sm'
      sprite.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.textContent = animationLabel(name)
      li.append(sprite, label)
      animate(sprite, current, name, 1)
      return li
    })
  )
  $<HTMLButtonElement>('export-pet').textContent = t('pet.export', { name: currentName, folder: t('pet.exportFolder') })
}

async function choosePet(id: string): Promise<void> {
  selectedPet = id
  $('export-result').textContent = ''
  renderPets()
  await orca.plugin.request('pets.select', { id })
}

$('export-pet').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('export-pet')
  const result = $('export-result')
  button.disabled = true
  result.textContent = t('pet.exporting')
  try {
    const { path } = await orca.plugin.request('pets.export', { id: selectedPet })
    result.textContent = t('pet.exported', { path })
  } catch (error) {
    result.textContent = t('pet.exportFailed', { message: (error as Error).message })
  } finally {
    button.disabled = false
  }
})

function applySnapshot(snapshot: Snapshot): void {
  $('pet-state').textContent = snapshot.view.label
  $('pet-state-detail').textContent = snapshot.view.detail
  if (snapshot.animation !== animation) {
    animation = snapshot.animation
    renderPets()
  }
}

// ---- start -----------------------------------------------------------------------------------

async function start(): Promise<void> {
  // The worker cannot read Orca's language; the panel tells it, and it remembers (storage:own).
  await orca.plugin.request('locale.set', { lang })
  // Host methods are worker-only, so the worker answers orca.host.has for the panel.
  const state = await orca.plugin.request('appearance.state')
  const sample = (await (await fetch('../themes/obsidian-a1.json')).json()) as { glass?: unknown }
  appearance.features = { ...state.features, glass: state.features.accent && sample.glass !== undefined }
  appearance.custom = state.accents
  appearance.opacity = state.opacity
  applyFeatures(appearance.features, t, STATIC_PARAMS)
  controls.syncOpacity()
  const manifest = (await (await fetch('../orca-plugin.json')).json()) as { version: string }
  $('version').textContent = t('about.version', { version: manifest.version })
  const catalog = (await (await fetch('../themes/catalog.json')).json()) as { families: Family[] }
  families = catalog.families
  renderFamilies()
  syncMotionNote()

  const order = (await (await fetch('../pets/index.json')).json()) as string[]
  pets = await Promise.all(
    order.map(async (id) => ({
      id,
      manifest: (await (await fetch(`../pets/${id}/pet.json`)).json()) as PetManifest
    }))
  )
  selectedPet = (await orca.plugin.request('pets.list')).selected
  renderPets()

  orca.plugin.on('status.changed', (snapshot) => applySnapshot(snapshot))
  try {
    applySnapshot(await orca.plugin.request('status.get'))
  } catch (error) {
    $('pet-state-detail').textContent = t('pet.statusUnavailable', { message: (error as Error).message })
  }
}

orca.on('theme', () => renderFamilies())
reducedMotion.addEventListener('change', () => {
  syncMotionNote()
  renderPets()
})
window.addEventListener('resize', () => renderPets())

void start()
