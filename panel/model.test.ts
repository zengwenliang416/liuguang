import { assert, test } from 'orca/testing'
import { detectTheme, groupFamilies, normalizeColor, spriteFrames, type Family, type PetManifest } from './model'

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
