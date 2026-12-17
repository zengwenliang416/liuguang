import { assert, test } from 'orca/testing'
import {
  applyStatus,
  DONE_VISIBLE_MS,
  formatElapsed,
  panelView,
  petAnimation,
  STALE_AFTER_MS,
  statusBarView,
  summarize,
  type Panes
} from './status'
import { translator } from './i18n'

const zhT = translator('zh-CN')
const enT = translator('en')

const MIN = 60_000

test('formats elapsed time as mm:ss, then h:mm:ss', () => {
  assert.equal(formatElapsed(0), '00:00')
  assert.equal(formatElapsed(134_000), '02:14')
  assert.equal(formatElapsed(3_600_000 + 65_000), '1:01:05')
  assert.equal(formatElapsed(-5), '00:00')
})

test('working shows the pet name and the time since the stretch began', () => {
  const panes = applyStatus({}, { key: 'a', state: 'working', at: 1000, stateStartedAt: 1000 })
  const view = statusBarView(summarize(panes, 1000 + 134_000), '萤萤', 1000 + 134_000, zhT)
  assert.deepEqual(view, {
    visible: true,
    text: '萤萤 干活中 · 02:14',
    icon: 'activity',
    tone: 'accent',
    tooltip: '萤萤正在干活，已用 02:14'
  })
})

test('repeated working events keep the original start', () => {
  let panes: Panes = applyStatus({}, { key: 'a', state: 'working', at: 0 })
  panes = applyStatus(panes, { key: 'a', state: 'working', at: 5 * MIN })
  assert.equal(panes.a.workingSince, 0)
})

test('blocked or waiting beats working, and counts every pane that needs a person', () => {
  let panes: Panes = applyStatus({}, { key: 'a', state: 'working', at: 0 })
  panes = applyStatus(panes, { key: 'b', state: 'blocked', at: 1 })
  panes = applyStatus(panes, { key: 'c', state: 'waiting', at: 2 })
  const summary = summarize(panes, 3)
  assert.deepEqual(summary, { kind: 'waiting', count: 2 })
  const view = statusBarView(summary, '虎鲸', 3, zhT)
  assert.equal(view.visible && view.text, '虎鲸 等你批准 · 2 个')
  assert.equal(petAnimation(summary), 'waiting')
})

test('done reports how long the working stretch took, then hides after ten minutes', () => {
  let panes: Panes = applyStatus({}, { key: 'a', state: 'working', at: 0, stateStartedAt: 0 })
  panes = applyStatus(panes, { key: 'a', state: 'waiting', at: 2 * MIN })
  panes = applyStatus(panes, { key: 'a', state: 'done', at: 6 * MIN + 31_000 })
  const at = 6 * MIN + 31_000
  const view = statusBarView(summarize(panes, at), '纸鹤', at, zhT)
  assert.ok(view.visible)
  assert.equal(view.visible && view.text, '纸鹤 完成 · 用时 06:31')
  assert.equal(view.visible && view.tone, 'success')
  assert.deepEqual(panelView(summarize(panes, at), at, zhT), { label: '完成', detail: '用时 06:31' })
  assert.deepEqual(summarize(panes, at + DONE_VISIBLE_MS + 1), { kind: 'idle' })
  assert.deepEqual(statusBarView({ kind: 'idle' }, '纸鹤', 0, zhT), { visible: false })
})

test('a done with no known start still says it finished', () => {
  const panes = applyStatus({}, { key: 'a', state: 'done', at: 10 })
  const view = statusBarView(summarize(panes, 10), '虎鲸', 10, zhT)
  assert.equal(view.visible && view.text, '虎鲸 完成')
})

test('status older than Orca’s 30 minute rule no longer counts', () => {
  const panes = applyStatus({}, { key: 'a', state: 'working', at: 0 })
  assert.equal(summarize(panes, STALE_AFTER_MS - 1).kind, 'working')
  assert.equal(summarize(panes, STALE_AFTER_MS + 1).kind, 'idle')
})

test('two working agents report the earliest start and the count', () => {
  let panes: Panes = applyStatus({}, { key: 'a', state: 'working', at: 2 * MIN })
  panes = applyStatus(panes, { key: 'b', state: 'working', at: MIN })
  const view = statusBarView(summarize(panes, 3 * MIN), '虎鲸', 3 * MIN, zhT)
  assert.equal(view.visible && view.text, '虎鲸 干活中 · 02:00 · 2 个任务')
})

test('the English status bar says the same in English', () => {
  let panes: Panes = applyStatus({}, { key: 'a', state: 'working', at: 2 * MIN })
  panes = applyStatus(panes, { key: 'b', state: 'working', at: MIN })
  const working = statusBarView(summarize(panes, 3 * MIN), 'Whale', 3 * MIN, enT)
  assert.equal(working.visible && working.text, 'Whale working · 02:00 · 2 tasks')
  assert.equal(working.visible && working.tooltip, 'Whale is working, 02:00 so far')
  panes = applyStatus(panes, { key: 'c', state: 'blocked', at: 3 * MIN })
  const waiting = statusBarView(summarize(panes, 3 * MIN), 'Whale', 3 * MIN, enT)
  assert.equal(waiting.visible && waiting.text, 'Whale needs you')
  assert.deepEqual(panelView(summarize(panes, 3 * MIN), 3 * MIN, enT), {
    label: 'Needs you',
    detail: 'A task is waiting for your approval or reply'
  })
})
