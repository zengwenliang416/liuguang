import { assert, test } from 'orca/testing'
import {
  detectActive,
  detectTheme,
  groupFamilies,
  liveTextKey,
  normalizeColor,
  OFFICIAL,
  spriteFrames,
  themesNote,
  type Family,
  type LiveText,
  type PetManifest
} from './model'

const families: Family[] = [
  {
    id: 'obsidian',
    base: 'dark',
    group: 'warm',
    seconds: 12,
    thumbnail: '',
    accents: [
      { id: 'a1', color: '#FEB53E', primary: '#FEB53E', fromWallpaper: true, themeId: 'obsidian-a1' },
      { id: 'a2', color: '#E8826A', primary: '#E8826A', fromWallpaper: false, themeId: 'obsidian-a2' }
    ]
  },
  {
    id: 'paper',
    base: 'light',
    group: 'light',
    seconds: 14,
    thumbnail: '',
    accents: [
      { id: 'a1', color: '#EA8352', primary: '#E8826A', fromWallpaper: true, themeId: 'paper-a1' }
    ]
  }
]

test('reads the colors a frame may hand over', () => {
  assert.equal(normalizeColor(' #feb53e '), '#FEB53E')
  assert.equal(normalizeColor('#abc'), '#AABBCC')
  assert.equal(normalizeColor('rgb(254, 181, 62)'), '#FEB53E')
  assert.equal(normalizeColor('oklch(0.7 0.1 30)'), null)
})

test('names the active theme by primary color and base, and nothing for other themes', () => {
  assert.equal(detectTheme(families, 'rgb(232, 130, 106)', 'dark')?.accent.themeId, 'obsidian-a2')
  assert.equal(detectTheme(families, '#E8826A', 'light')?.accent.themeId, 'paper-a1')
  assert.equal(detectTheme(families, '#3B82F6', 'dark'), null)
})

test('lists the light group after the dark groups and leaves empty groups out', () => {
  const cool: Family = { ...families[0], id: 'aurora', group: 'cool' }
  const groups = groupFamilies([families[1], families[0], cool])
  assert.deepEqual(
    groups.map((g) => [g.group, g.families.map((f) => f.id)]),
    [
      ['cool', ['aurora']],
      ['warm', ['obsidian']],
      ['light', ['paper']]
    ]
  )
})

test('steps through a pet row, or holds the first frame when motion is reduced', () => {
  const pet: PetManifest = {
    spritesheetPath: 'spritesheet.webp',
    frame: { width: 64, height: 64 },
    animations: {
      idle: { row: 0, frames: 2, frameDurationsMs: [700, 300] },
      waiting: { row: 2, frames: 3, frameDurationsMs: [100, 100, 400] }
    }
  }
  assert.deepEqual(spriteFrames(pet, 'waiting', false), [
    { x: -0, y: -128, ms: 100 },
    { x: -64, y: -128, ms: 100 },
    { x: -128, y: -128, ms: 400 }
  ])
  assert.deepEqual(spriteFrames(pet, 'waiting', true), [{ x: -0, y: -128, ms: 100 }])
  assert.deepEqual(spriteFrames(pet, 'unknown', false)[0], { x: -0, y: -0, ms: 700 })
})

test('a published custom accent names its family only while Orca shows that color in that base', () => {
  const custom = { familyId: 'obsidian', color: '#33CCAA', base: 'dark' as const }
  assert.deepEqual(detectActive(families, 'rgb(51, 204, 170)', 'dark', custom), {
    family: families[0],
    accent: null,
    color: '#33CCAA'
  })
  assert.equal(detectActive(families, '#33CCAA', 'light', custom), null)
  assert.equal(detectActive(families, '#33CCAB', 'dark', custom), null)
  assert.equal(detectActive(families, '#33CCAA', 'dark', null), null)
  assert.equal(detectActive(families, '#E8826A', 'dark', custom)?.accent, families[0].accents[1])
})

const THEME_STEP: LiveText = { t: 'step.theme.body', tLive: 'step.theme.bodyLive', live: 'selectTheme' }
const OPACITY_STEP: LiveText = { t: 'step.opacity.body', tLive: 'step.opacity.bodyLive', live: 'opacity' }
const CHAT_HINT: LiveText = { t: 'hint.chat', tLive: 'hint.chatGlass', live: 'glass' }

test('official Orca, where has() is false for every method: the card keeps its Settings steps and the Themes tab adds nothing', () => {
  assert.deepEqual(OFFICIAL, { selectTheme: false, accent: false, opacity: false, glass: false })
  assert.equal(liveTextKey(OFFICIAL, THEME_STEP), 'step.theme.body')
  assert.equal(liveTextKey(OFFICIAL, OPACITY_STEP), 'step.opacity.body')
  assert.equal(liveTextKey(OFFICIAL, CHAT_HINT), 'hint.chat')
  assert.equal(themesNote(OFFICIAL), null)
})

test('an Orca with every method gets the live steps and no extra line', () => {
  const all = { selectTheme: true, accent: true, opacity: true, glass: true }
  assert.equal(liveTextKey(all, THEME_STEP), 'step.theme.bodyLive')
  assert.equal(liveTextKey(all, OPACITY_STEP), 'step.opacity.bodyLive')
  assert.equal(liveTextKey(all, CHAT_HINT), 'hint.chatGlass')
  assert.equal(themesNote(all), null)
})

test('only a missing custom accent on an Orca that offers the other controls earns one line', () => {
  assert.equal(themesNote({ selectTheme: true, accent: false, opacity: true }), 'look.noCustomAccent')
  assert.equal(themesNote({ selectTheme: false, accent: false, opacity: true }), 'look.noCustomAccent')
  assert.equal(themesNote({ selectTheme: false, accent: true, opacity: false }), null)
  assert.equal(liveTextKey({ selectTheme: true, accent: false, opacity: false, glass: false }, OPACITY_STEP), 'step.opacity.body')
})
