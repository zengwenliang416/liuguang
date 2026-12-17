// Runs src/worker.ts's activate(orca) on Orca's mock host, the way Orca starts the worker.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from './worker'

function statusUpdates(host: ReturnType<typeof mockHost>) {
  return host.calls.filter((call) => call.method === 'statusBar.update').map((call) => call.params)
}

type Worker = Awaited<ReturnType<typeof mountWorker>>

/** Resolves once the worker finished starting: every handler waits for the same start. */
async function started(worker: Worker): Promise<void> {
  await worker.request('status.get')
}

test('starts hidden, then shows working, waiting and done for the chosen pet', async () => {
  const host = mockHost({ results: { 'agents.list': { agents: [] } }, storage: { pet: 'jelly', lang: 'zh-CN' } })
  const worker = await mountWorker(main, { host })
  try {
  await started(worker)
  assert.deepEqual(statusUpdates(host).at(-1), { id: 'task', visible: false })

  const t0 = Date.now()
  await worker.emit('agent.status.changed', {
    workspaceId: null,
    paneKey: 'tab:1',
    terminalId: 't1',
    state: 'working',
    receivedAt: t0,
    mainAgent: { state: 'working', stateStartedAt: t0 - 134_000 }
  })
  const working = statusUpdates(host).at(-1) as { text: string; tone: string; icon: string }
  assert.match(working.text, /^萤萤 干活中 · 02:1\d$/)
  assert.equal(working.tone, 'accent')
  assert.equal(working.icon, 'activity')

  await worker.emit('agent.status.changed', {
    workspaceId: null,
    paneKey: 'tab:1',
    terminalId: 't1',
    state: 'blocked',
    receivedAt: t0 + 1
  })
  assert.equal((statusUpdates(host).at(-1) as { text: string }).text, '萤萤 等你批准')

  await worker.emit('agent.status.changed', {
    workspaceId: null,
    paneKey: 'tab:1',
    terminalId: 't1',
    state: 'done',
    receivedAt: t0 + 2
  })
  const done = statusUpdates(host).at(-1) as { text: string; tone: string }
  assert.match(done.text, /^萤萤 完成 · 用时 02:1\d$/)
  assert.equal(done.tone, 'success')

  const snapshot = await worker.request('status.get')
  assert.equal(snapshot.animation, 'review')
  assert.equal(snapshot.view.label, '完成')
  assert.equal(snapshot.petName, '萤萤')
  assert.ok(worker.posts.some((p) => p.event === 'status.changed'))
  assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('picking another pet in the panel renames the status bar item', async () => {
  const host = mockHost({ results: { 'agents.list': { agents: [] } }, storage: { lang: 'zh-CN' } })
  const worker = await mountWorker(main, { host })
  try {
  await started(worker)
  await worker.emit('agent.status.changed', {
    workspaceId: null,
    paneKey: 'p',
    state: 'waiting',
    receivedAt: Date.now()
  })
  assert.equal((statusUpdates(host).at(-1) as { text: string }).text, '虎鲸 等你批准')
  assert.deepEqual(await worker.request('pets.select', { id: 'crane' }), { selected: 'crane' })
  assert.equal(host.data().storage.pet, 'crane')
  assert.equal((statusUpdates(host).at(-1) as { text: string }).text, '纸鹤 等你批准')
  await assert.rejects(worker.request('pets.select', { id: 'dragon' }))
  const listed = await worker.request('pets.list')
  assert.deepEqual(listed.pets.map((p) => p.name), ['虎鲸', '萤萤', '纸鹤'])
  assert.equal(listed.selected, 'crane')
  } finally {
    await worker.deactivate()
  }
})

test('agents already working when the worker starts are picked up', async () => {
  const host = mockHost({
    results: {
      'agents.list': {
        agents: [{ terminalId: 't9', title: 'Claude', agent: 'claude', state: 'working', stateStartedAt: Date.now() - 65_000 }]
      }
    },
    storage: { lang: 'zh-CN' }
  })
  const worker = await mountWorker(main, { host })
  try {
    await started(worker)
    assert.match((statusUpdates(host).at(-1) as { text: string }).text, /^虎鲸 干活中 · 01:0\d$/)
  } finally {
    await worker.deactivate()
  }
})

test('exports a pet bundle folder Orca can import', async () => {
  const home = await mkdtemp(join(tmpdir(), 'liuguang-home-'))
  const previous = process.env.HOME
  process.env.HOME = home
  try {
    const host = mockHost({ results: { 'agents.list': { agents: [] } }, storage: { lang: 'zh-CN' } })
    const worker = await mountWorker(main, { host })
    try {
      await started(worker)
      const { path } = await worker.request('pets.export', { id: 'orca' })
      assert.equal(path, join(home, 'Downloads', '流光桌宠', '虎鲸'))
      const manifest = JSON.parse(await readFile(join(path, 'pet.json'), 'utf8'))
      assert.equal(manifest.displayName, '虎鲸')
      assert.ok((await readFile(join(path, 'spritesheet.webp'))).byteLength > 1000)

      await worker.request('locale.set', { lang: 'en' })
      const english = await worker.request('pets.export', { id: 'orca' })
      assert.equal(english.path, join(home, 'Downloads', 'Liuguang Pets', 'Whale'))
      const exported = JSON.parse(await readFile(join(english.path, 'pet.json'), 'utf8'))
      assert.equal(exported.displayName, 'Whale')
      assert.ok(!/[\u3000-\u9fff]/.test(exported.description))
      assert.equal(exported.spritesheetPath, 'spritesheet.webp')
    } finally {
      await worker.deactivate()
    }
  } finally {
    process.env.HOME = previous
    await rm(home, { recursive: true, force: true })
  }
})

test('the language the panel reports renames the status bar and sticks across restarts', async () => {
  const host = mockHost({ results: { 'agents.list': { agents: [] } }, storage: { lang: 'zh-CN' } })
  const worker = await mountWorker(main, { host })
  try {
    await started(worker)
    await worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p', state: 'waiting', receivedAt: Date.now() })
    assert.equal((statusUpdates(host).at(-1) as { text: string }).text, '虎鲸 等你批准')
    assert.deepEqual(await worker.request('locale.set', { lang: 'en' }), { lang: 'en' })
    assert.equal(host.data().storage.lang, 'en')
    const update = statusUpdates(host).at(-1) as { text: string; tooltip: string }
    assert.equal(update.text, 'Whale needs you')
    assert.equal(update.tooltip, 'A task is waiting for your approval or reply')
    const listed = await worker.request('pets.list')
    assert.deepEqual(listed.pets.map((p) => p.name), ['Whale', 'Glimmer', 'Paper Crane'])
    assert.equal((await worker.request('status.get')).view.label, 'Needs you')
    await assert.rejects(worker.request('locale.set', { lang: 'fr' as never }))
  } finally {
    await worker.deactivate()
  }
  const again = await mountWorker(main, { host: mockHost({ results: { 'agents.list': { agents: [] } }, storage: { lang: 'en' } }) })
  try {
    assert.equal((await again.request('pets.list')).pets[0].name, 'Whale')
  } finally {
    await again.deactivate()
  }
})
