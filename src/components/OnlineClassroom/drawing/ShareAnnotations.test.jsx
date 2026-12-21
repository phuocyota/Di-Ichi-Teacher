import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Track } from 'livekit-client'
import { ClassroomStage } from '../ClassroomStage.jsx'

globalThis.React = React
vi.mock('@livekit/components-react', () => ({
  useSpeakingParticipants: () => [],
  FocusLayout: () => <video />,
  ParticipantTile: () => null,
}))
const tracks = [{ source: Track.Source.ScreenShare, publication: { trackSid: 'TR_1', track: {} } }]
const scheduleId = 'lesson'
const surface = 'share:TR_1'
let handlers, socket, props
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('PointerEvent', MouseEvent)
  handlers = {}
  socket = {
    connected: true, classroomReady: true, emit: vi.fn(),
    on: (name, fn) => { handlers[name] = fn },
    off: name => { delete handlers[name] },
  }
  props = { tracks, isHost: true, canWrite: true, socket, scheduleId }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function resize() {
  const video = document.querySelector('video')
  Object.defineProperties(video, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } })
  video.getBoundingClientRect = () => ({ width: 1000, height: 1000, left: 0, top: 0 })
  fireEvent.resize(video)
  const svg = screen.getByLabelText('Lớp chú thích')
  svg.getBoundingClientRect = () => ({ width: 1000, height: 562.5, left: 0, top: 218.75 })
  return svg
}

it('renders a live peer stroke while disabled, keeps it in lesson mode and clears on stop', () => {
  const view = render(<ClassroomStage {...props} />)
  const svg = resize()
  expect(svg.style.top).toBe('218.75px')
  act(() => {
    handlers['annotation:stroke']({ scheduleId, data: {
      surface, id: 'peer', color: '#ff0000', width: 24, tool: 'pen', points: [[1, 2], [3, 4]], seq: 0, done: false,
    } })
    vi.advanceTimersByTime(20)
  })
  expect(svg.querySelector('polyline').getAttribute('points')).toBe('1,2 3,4')
  view.rerender(<ClassroomStage {...props} compact />)
  expect(socket.emit).not.toHaveBeenCalled()
  view.rerender(<ClassroomStage {...props} />)
  expect(resize().querySelector('polyline')).toBeTruthy()
  view.rerender(<ClassroomStage {...props} tracks={[]} />)
  expect(socket.emit).toHaveBeenCalledWith('annotation:clear', { scheduleId, data: { surface } })
  expect(handlers['annotation:stroke']).toBeUndefined()
  expect(screen.queryByText('Chú thích')).toBeNull()
})

it('draws highlighter deltas, supports undo and ignores C in input fields', () => {
  render(<><ClassroomStage {...props} /><input /></>)
  const svg = resize()
  fireEvent.click(screen.getByText('Chú thích'))
  fireEvent.keyDown(window, { key: 'h' })
  fireEvent.pointerDown(svg, { clientX: 100, clientY: 300 })
  fireEvent.pointerMove(svg, { clientX: 120, clientY: 310 })
  act(() => vi.advanceTimersByTime(100))
  expect(socket.emit).toHaveBeenCalledWith('annotation:stroke', { scheduleId, data: expect.objectContaining({
    surface, tool: 'highlighter', seq: 0, done: false, points: [[1000, 813], [1200, 913]],
  }) })
  fireEvent.pointerUp(svg)
  fireEvent.keyDown(window, { key: 'z', metaKey: true })
  expect(socket.emit.mock.lastCall[0]).toBe('annotation:erase')
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'c' })
  expect(socket.emit.mock.lastCall[0]).toBe('annotation:erase')
  fireEvent.keyDown(window, { key: 'C' })
  expect(socket.emit.mock.lastCall[0]).toBe('annotation:clear')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByText('Tẩy nét')).toBeNull()
})
