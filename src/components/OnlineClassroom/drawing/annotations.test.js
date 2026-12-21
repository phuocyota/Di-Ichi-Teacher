import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAnnotations } from './annotations.js'
import { containRect, hitTest, normalizePoint } from './geometry.js'

const surface = 'share:TR_1'
const scheduleId = 'lesson'
const style = { tool: 'pen', color: '#ef4444', width: 32 }
const segment = { ...style, surface, id: 'remote', points: [[1, 2]], seq: 0, done: false }
let socket, session, handlers
beforeEach(() => {
  vi.useFakeTimers()
  handlers = {}
  socket = {
    connected: true, classroomReady: true, emit: vi.fn(), off: vi.fn(),
    on: (name, fn) => { handlers[name] = fn },
  }
  session = createAnnotations(socket, scheduleId, surface, true, vi.fn())
})
afterEach(() => {
  session.dispose()
  vi.useRealTimers()
})
const receive = data => handlers['annotation:stroke']({ scheduleId, data })
const request = requesterId => handlers['annotation:snapshot-request']({ scheduleId, requesterId })

it.each([[1920, 1080], [1366, 768], [500, 900], [2000, 500]])('contain %ix%i keeps video-relative integers', (w, h) => {
  const rect = containRect(w, h, 1920, 1080)
  expect(normalizePoint(rect, w / 2, h / 2)).toEqual([5000, 2813])
  expect(normalizePoint(rect, -10, -10)).toEqual([0, 0])
  expect(normalizePoint(rect, w + 10, h + 10)).toEqual([10000, 5625])
  expect(rect.width / rect.height).toBeCloseTo(16 / 9)
  expect(containRect(w, h, 0, 0)).toBeNull()
})

it('hits between points, accounting for stroke width and dots', () => {
  const stroke = { width: 4, points: [[0, 0], [1000, 0]] }
  expect(hitTest(stroke, [500, 6], 4)).toBe(true)
  expect(hitTest(stroke, [500, 7], 4)).toBe(false)
  expect(hitTest(segment, [1, 2], 0)).toBe(true)
})

it('sends only new points at 100 ms and terminates a stationary pen', () => {
  session.start(style, [1, 2])
  session.move([1, 2])
  session.move([3, 4])
  vi.advanceTimersByTime(99)
  expect(socket.emit).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  session.move([5, 6])
  vi.advanceTimersByTime(100)
  session.finish()
  vi.advanceTimersByTime(100)
  const id = session.strokes()[0].id
  expect(socket.emit.mock.calls.map(([event, payload]) => [event, payload.scheduleId, payload.data])).toEqual(
    [[[1, 2], [3, 4]], [[5, 6]], []].map((points, seq) =>
      ['annotation:stroke', scheduleId, { ...style, surface, id, points, seq, done: seq === 2 }]))
})

it('limits long strokes and packet sizes', () => {
  session.start(style, [0, 0])
  for (let i = 1; i < 2500; i++) session.move([i, i * 2])
  vi.advanceTimersByTime(1000)
  expect(session.strokes()[0].points).toHaveLength(2000)
  expect(socket.emit.mock.calls.every(call => JSON.stringify(call).length < 8000)).toBe(true)
  expect(socket.emit.mock.lastCall[1].data.done).toBe(true)
})

it('merges out-of-order deltas once, ignores other surfaces and malformed events', () => {
  receive({ ...segment, surface: 'share:TR_2' })
  receive({ ...segment, points: [[0.5, 1]] })
  expect(session.strokes()).toHaveLength(0)
  receive(segment)
  expect(session.strokes()[0].done).toBe(false)
  receive({ ...segment, seq: 2, done: true, points: [[5, 6]] })
  receive({ ...segment, seq: 1, points: [[3, 4]] })
  receive(segment)
  expect(session.strokes()[0]).toMatchObject({ seq: 2, done: true, points: [[1, 2], [3, 4], [5, 6]] })
})

it('erases one live stroke without resurrecting it and clears unsent batches', () => {
  receive(segment)
  session.start(style, [100, 100])
  session.erase(segment.id)
  receive({ ...segment, seq: 1 })
  expect(session.strokes()).toHaveLength(1)
  session.clear()
  vi.advanceTimersByTime(500)
  expect(session.strokes()).toEqual([])
  expect(socket.emit.mock.calls).toEqual([
    ['annotation:erase', { scheduleId, data: { surface, ids: ['remote'] } }],
    ['annotation:clear', { scheduleId, data: { surface } }],
  ])
})

it('coalesces requests for 300 ms and sends one private snapshot per socket', () => {
  request('A')
  request('B')
  request('A')
  handlers['annotation:snapshot-request']({ scheduleId: 'other', requesterId: 'C' })
  receive(segment)
  vi.advanceTimersByTime(299)
  expect(socket.emit).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(socket.emit.mock.calls).toEqual(['A', 'B'].map(to =>
    ['annotation:snapshot', { scheduleId, to, data: { [surface]: [segment] } }]))
})

it('cancels outstanding requests and stroke timers on disposal', () => {
  request('A')
  session.start(style, [0, 0])
  session.dispose()
  vi.advanceTimersByTime(500)
  expect(socket.emit).not.toHaveBeenCalled()
})

it('bounds the surface snapshot and frees capacity on clear', () => {
  const points = Array.from({ length: 2000 }, () => [10000, 5625])
  for (let i = 0; i < 15; i++) receive({ ...segment, id: String(i), points, done: true })
  expect(session.isFull()).toBe(true)
  request('late')
  vi.advanceTimersByTime(300)
  expect(JSON.stringify(socket.emit.mock.lastCall[1].data[surface]).length).toBeLessThanOrEqual(300000)
  session.clear()
  expect(session.isFull()).toBe(false)
  session.start(style, [0, 0])
  expect(session.strokes()).toHaveLength(1)
})
