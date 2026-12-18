// Checks the shipped files against the limits Orca enforces when it loads them (Orca 1.4.310:
// plugin-theme-artifact.ts, plugin-image-fields.ts, plugin-theme-video-rules.ts,
// pet-bundle-manifest-schema.ts, pet-bundle-sprite-metadata.ts, plugin-content-hash.ts).
import { assert, test } from 'orca/testing'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const read = (path: string) => readFile(join(ROOT, path))
const readJson = async (path: string) => JSON.parse(await readFile(join(ROOT, path), 'utf8'))

type Manifest = {
  contributes: {
    themes: { id: string; title: string; path: string }[]
    terminalThemes: { id: string; path: string }[]
  }
}

function webpSize(bytes: Uint8Array): { width: number; height: number } {
  const ascii = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4))
  assert.equal(ascii(0), 'RIFF')
  assert.equal(ascii(8), 'WEBP')
  const chunk = ascii(12)
  const d = 20
  if (chunk === 'VP8X') {
    return {
      width: 1 + (bytes[d + 4] | (bytes[d + 5] << 8) | (bytes[d + 6] << 16)),
      height: 1 + (bytes[d + 7] | (bytes[d + 8] << 8) | (bytes[d + 9] << 16))
    }
  }
  if (chunk === 'VP8L') {
    const [b0, b1, b2, b3] = [bytes[d + 1], bytes[d + 2], bytes[d + 3], bytes[d + 4]]
    return {
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
    }
  }
  assert.equal(chunk, 'VP8 ')
  return {
    width: (bytes[d + 6] | (bytes[d + 7] << 8)) & 0x3fff,
    height: (bytes[d + 8] | (bytes[d + 9] << 8)) & 0x3fff
  }
}

function findBox(bytes: Uint8Array, type: string, from = 4): number {
  for (let i = from; i < bytes.length - 4; i++) {
    if (bytes[i] === type.charCodeAt(0) && String.fromCharCode(...bytes.slice(i, i + 4)) === type) {
      return i
    }
  }
  return -1
}

function mp4Info(bytes: Uint8Array): { codec: string; seconds: number; width: number; height: number } {
  const u32 = (o: number) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0
  const u16 = (o: number) => (bytes[o] << 8) | bytes[o + 1]
  const mvhd = findBox(bytes, 'mvhd')
  assert.ok(mvhd > 0, 'mvhd box')
  assert.equal(bytes[mvhd + 4], 0, 'mvhd version 0')
  const timescale = u32(mvhd + 16)
  const duration = u32(mvhd + 20)
  // The first 'avc1' is often a brand in 'ftyp'; the sample entry sits inside 'stsd'.
  const avc1 = findBox(bytes, 'avc1', findBox(bytes, 'stsd'))
  assert.ok(avc1 > 0, 'H.264 sample entry')
  return { codec: 'h264', seconds: duration / timescale, width: u16(avc1 + 28), height: u16(avc1 + 30) }
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
/** A #RRGGBBAA paint composited over an opaque color. */
function over(color: string, under: string): string {
  if (color.length === 7) {
    return color
  }
  const a = parseInt(color.slice(7, 9), 16) / 255
  return (
    '#' +
    [1, 3, 5]
      .map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a)))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  )
}

const FAMILIES = ['obsidian', 'aurora', 'abyss', 'galaxy', 'neon', 'embers', 'bamboo', 'snow', 'mist', 'paper']

test('thirty themes: ten families, three accents each, all on one shared wallpaper per family', async () => {
  const manifest: Manifest = await readJson('orca-plugin.json')
  const { themes } = manifest.contributes
  assert.equal(themes.length, 30)
  const byFamily = new Map<string, Set<string>>()
  for (const entry of themes) {
    const raw = await read(entry.path)
    assert.ok(raw.byteLength <= 16 * 1024, `${entry.path} over 16 KiB`)
    const theme = JSON.parse(new TextDecoder().decode(raw))
    assert.ok(theme.tokens['--background'] && theme.tokens['--foreground'])
    const key = `${theme.background.path}|${theme.background.videoPath}`
    const family = entry.id.split('-')[0]
    byFamily.set(family, (byFamily.get(family) ?? new Set()).add(key))
    assert.match(entry.title, /^流光 · /)
  }
  assert.deepEqual([...byFamily.keys()], FAMILIES)
  for (const keys of byFamily.values()) {
    assert.equal(keys.size, 1, 'a family shares one image and one video')
  }
})

test('wallpapers and videos fit the theme background limits', async () => {
  for (const family of FAMILIES) {
    const image = await read(`media/${family}.webp`)
    assert.ok(image.byteLength <= 2 * 1024 * 1024, `${family}.webp over 2 MB`)
    const size = webpSize(image)
    assert.ok(size.width >= 640 && size.height >= 360, `${family}.webp too small`)
    const video = await read(`media/${family}.mp4`)
    assert.ok(video.byteLength <= 8 * 1024 * 1024, `${family}.mp4 over 8 MB`)
    const info = mp4Info(video)
    assert.ok(info.seconds > 0 && info.seconds <= 60, `${family}.mp4 lasts ${info.seconds}s`)
    assert.ok(info.width * info.height <= 1920 * 1200 && info.width >= 640 && info.height >= 360)
    assert.deepEqual([info.width, info.height], [size.width, size.height], 'the still is the video frame size')
  }
})

test('text stays readable in every theme, chat surfaces included', async () => {
  const manifest: Manifest = await readJson('orca-plugin.json')
  for (const entry of manifest.contributes.themes) {
    const t = (await readJson(entry.path)).tokens as Record<string, string>
    const bg = t['--background']
    const pairs: [string, string, string][] = [
      ['正文', t['--foreground'], bg],
      ['次要文字', t['--muted-foreground'], bg],
      ['链接', t['--text-link'], bg],
      ['主按钮文字', t['--primary-foreground'], t['--primary']],
      ['侧栏文字', t['--sidebar-foreground'], t['--sidebar']],
      ['用户消息', t['--foreground'], over(t['--chat-user-message'], bg)],
      ['代码块', t['--foreground'], over(t['--chat-code-block'], bg)],
      ['行内代码', t['--chat-inline-code-foreground'], over(t['--chat-inline-code'], bg)],
      ['聊天次要文字', t['--chat-muted-foreground'], bg],
      // Orca drops these unless they hold on what they sit on, not just on the background.
      ['强调色上的文字', t['--theme-accent-foreground'], t['--text-link']],
      ...[bg, t['--chat-user-message'], t['--chat-code-block'], t['--chat-inline-code']].map(
        (surface): [string, string, string] => ['选中文字', t['--chat-selection-foreground'], over(t['--chat-selection'], surface)]
      )
    ]
    for (const [name, fg, under] of pairs) {
      const ratio = contrast(fg, under)
      assert.ok(ratio >= 4.5, `${entry.id} ${name} ${ratio.toFixed(2)}:1`)
    }
  }
})

test('the panel can tell every theme apart by its primary color', async () => {
  const catalog = await readJson('themes/catalog.json')
  const seen = new Set<string>()
  for (const family of catalog.families) {
    for (const accent of family.accents) {
      const key = `${family.base}:${accent.primary.toUpperCase()}`
      assert.ok(!seen.has(key), `duplicate primary ${key}`)
      seen.add(key)
      const theme = await readJson(`themes/${accent.themeId}.json`)
      assert.equal(theme.tokens['--primary'], accent.primary)
    }
  }
})

/** Folders that are never part of a release: tooling, Git, and the glass build (scripts/build-custom.mjs). */
const UNSHIPPED = new Set(['node_modules', '.git', '.orca', join(ROOT, 'out')])

async function walk(dir: string): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (UNSHIPPED.has(entry.name) || UNSHIPPED.has(join(dir, entry.name))) {
      continue
    }
    const full = join(dir, entry.name)
    files += 1
    if (entry.isDirectory()) {
      const sub = await walk(full)
      files += sub.files
      bytes += sub.bytes
    } else {
      bytes += (await stat(full)).size
    }
  }
  return { files, bytes }
}

test('the plugin folder fits the 50 MiB and 2,000 entry limits Orca installs it under', async () => {
  const { files, bytes } = await walk(ROOT)
  assert.ok(files <= 2000, `${files} entries`)
  assert.ok(bytes <= 50 * 1024 * 1024, `${bytes} bytes`)
})

const REQUIRED_ANIMATIONS = ['idle', 'running', 'waiting', 'review', 'running-left', 'running-right', 'jumping']

test('pet bundles pass the checks Orca runs when importing them', async () => {
  const order: string[] = await readJson('pets/index.json')
  assert.deepEqual(order, ['orca', 'jelly', 'crane'])
  for (const id of order) {
    const pet = await readJson(`pets/${id}/pet.json`)
    assert.ok(pet.displayName.length >= 1 && pet.displayName.length <= 120)
    assert.ok(!pet.spritesheetPath.includes('..') && !pet.spritesheetPath.startsWith('/'))
    assert.deepEqual(pet.frame, { width: 64, height: 64 })
    assert.ok(pet.fps > 0 && pet.fps <= 60)
    const sheet = await read(`pets/${id}/${pet.spritesheetPath}`)
    assert.ok(sheet.byteLength <= 64 * 1024 * 1024)
    const { width, height } = webpSize(sheet)
    assert.equal(width % pet.frame.width, 0, 'sheet width is whole frames')
    assert.equal(height % pet.frame.height, 0, 'sheet height is whole frames')
    const columns = width / pet.frame.width
    const rows = height / pet.frame.height
    assert.ok(pet.animations[pet.defaultAnimation], 'default animation exists')
    for (const name of REQUIRED_ANIMATIONS) {
      const anim = pet.animations[name]
      assert.ok(anim, `${id} lacks ${name}`)
      assert.ok(anim.row < rows, `${id} ${name} row out of range`)
      assert.ok(anim.frames <= columns, `${id} ${name} has more frames than columns`)
      assert.equal(anim.frameDurationsMs.length, anim.frames)
      assert.ok(anim.frameDurationsMs.every((ms: number) => ms > 0 && ms <= 60_000))
    }
  }
})
