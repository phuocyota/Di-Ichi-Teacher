import '@testing-library/jest-dom/vitest'
import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomEvent } from 'livekit-client'
import { toast } from 'sonner'
import { TeacherClassroomExperience } from './TeacherClassroomExperience.jsx'
import { getClassroomParticipants, kickClassroomParticipant, readmitStudent, updateClassroomPermissions } from '../../services/classroomApi.js'

globalThis.React = React
const mocks = vi.hoisted(() => ({ room: { on: vi.fn(), off: vi.fn() }, onEvent: null }))
vi.mock('@livekit/components-react', async (importOriginal) => ({
  LayoutContextProvider: (await importOriginal()).LayoutContextProvider,
  ControlBar: () => null, GridLayout: () => null, ParticipantTile: () => null,
  RoomAudioRenderer: () => null, StartAudio: () => null,
  useTracks: () => [], useRoomContext: () => mocks.room,
}))
vi.mock('../../hooks/useClassroomSocket.js', () => ({ useClassroomSocket: ({ onEvent }) => {
  mocks.onEvent = onEvent
  return { socket: null, connected: true }
} }))
vi.mock('./ClassroomStage.jsx', () => ({ ClassroomStage: () => null }))
vi.mock('./ClassroomPanels.jsx', () => ({ ClassroomPanels: ({ participants }) => <div>{participants}</div> }))
vi.mock('./ConnectionBanner.jsx', () => ({ ConnectionBanner: () => null }))
vi.mock('../../hooks/useClassroomRecording.js', () => ({ useClassroomRecording: () => ({ enabled: false, canManage: false, recording: null, roomRecording: false, busy: false }) }))
vi.mock('./ClassroomBoard.jsx', () => ({ ClassroomBoard: () => null }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../services/classroomApi.js', async (importOriginal) => ({
  ...await importOriginal(), getClassroomParticipants: vi.fn(), kickClassroomParticipant: vi.fn(), readmitStudent: vi.fn(), updateClassroomPermissions: vi.fn(),
}))

const student = { studentId: 'student-id', identity: 'user-account-id', displayName: 'Học sinh A', connected: true, permissions: {} }
const mount = () => {
  const view = render(<TeacherClassroomExperience joinData={{ scheduleId: 'schedule-id', permissions: {}, isHost: false }} onLeave={vi.fn()} onDeviceError={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Học sinh', exact: true }))
  return view
}
beforeEach(() => {
  vi.clearAllMocks()
  getClassroomParticipants.mockResolvedValue([student])
})
afterEach(cleanup)

describe('Teacher LiveKit participant management', () => {
  it.each([true, false])('kicks by identity, prevents duplicate requests and retains roster (removed=%s)', async (removed) => {
    let finish
    kickClassroomParticipant.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    mount()
    const button = await screen.findByRole('button', { name: 'Mời ra khỏi lớp' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toBeDisabled()
    expect(kickClassroomParticipant).toHaveBeenCalledExactlyOnceWith('schedule-id', student.identity)
    getClassroomParticipants.mockResolvedValue([{ ...student, connected: false }])
    await act(async () => finish({ removed }))
    expect(screen.getByText(student.displayName)).toBeInTheDocument()
    expect(screen.getByText('Chưa vào lớp')).toBeInTheDocument()
    expect(toast.success).toHaveBeenCalledWith(removed ? 'Đã mời học sinh ra khỏi lớp' : 'Học sinh đã rời lớp')
  })

  it('surfaces backend validation errors and allows a retry', async () => {
    kickClassroomParticipant.mockRejectedValue({ response: { data: { message: ['Lỗi một', 'Lỗi hai'] } } })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Mời ra khỏi lớp' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Không thể mời học sinh ra khỏi lớp', { description: 'Lỗi một; Lỗi hai' }))
    expect(screen.getByRole('button', { name: 'Mời ra khỏi lớp' })).toBeEnabled()
    expect(screen.getByText('Đang trong lớp')).toBeInTheDocument()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('reports roster refresh failure separately after successful removal', async () => {
    kickClassroomParticipant.mockResolvedValue({ removed: true })
    mount()
    const button = await screen.findByRole('button', { name: 'Mời ra khỏi lớp' })
    getClassroomParticipants.mockRejectedValue(new Error('Mất kết nối'))
    fireEvent.click(button)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Không thể tải danh sách học sinh', { description: 'Mất kết nối' }))
    expect(toast.success).toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(screen.getByText(student.displayName)).toBeInTheDocument()
  })

  it('does not mark a socket-only student online; refreshes on LiveKit events and removes listeners', async () => {
    getClassroomParticipants.mockResolvedValue([{ ...student, connected: false }])
    const view = mount()
    await screen.findByText('Chưa vào lớp')
    await act(async () => mocks.onEvent('classroom:participant-joined', { studentId: student.studentId }))
    expect(screen.queryByRole('button', { name: 'Mời ra khỏi lớp' })).not.toBeInTheDocument()
    for (const event of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.Reconnected]) {
      const callback = mocks.room.on.mock.calls.find(([name]) => name === event)[1]
      const count = getClassroomParticipants.mock.calls.length
      await act(async () => callback())
      await waitFor(() => expect(getClassroomParticipants).toHaveBeenCalledTimes(count + 1))
    }
    view.unmount()
    for (const [event, callback] of mocks.room.on.mock.calls) expect(mocks.room.off).toHaveBeenCalledWith(event, callback)
  })

  it('hides removal for a student without an account', async () => {
    getClassroomParticipants.mockResolvedValue([{ ...student, identity: null }])
    mount()
    await screen.findByText(student.displayName)
    expect(screen.queryByRole('button', { name: 'Mời ra khỏi lớp' })).not.toBeInTheDocument()
  })
})

it('retains removed status after roster refresh and readmits only on explicit action', async () => {
  kickClassroomParticipant.mockResolvedValue({ removed: true, admissionStatus: 'removed' });
  readmitStudent.mockResolvedValue({ admissionStatus: 'admitted' });
  render(<TeacherClassroomExperience joinData={{ scheduleId: 'schedule-id', features: { kickBan: true } }} onLeave={vi.fn()} onEnded={vi.fn()} onDeviceError={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Học sinh', exact: true }));
  const button = await screen.findByRole('button', { name: 'Mời ra khỏi lớp' });
  getClassroomParticipants.mockResolvedValue([{ ...student, connected: false }]);
  fireEvent.click(button);
  await screen.findByText('Đã mời ra');
  expect(readmitStudent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cho vào lại' }));
  await waitFor(() => expect(readmitStudent).toHaveBeenCalledExactlyOnceWith('schedule-id', student.studentId));
  await waitFor(() => expect(screen.queryByText('Đã mời ra')).toBeNull());
});
it('forwards a classroom:ended event to the page', async () => {
  const ended = vi.fn();
  render(<TeacherClassroomExperience joinData={{ scheduleId: 'schedule-id' }} onLeave={vi.fn()} onEnded={ended} onDeviceError={vi.fn()} />);
  await screen.findByText(student.displayName);
  act(() => mocks.onEvent('classroom:ended', { scheduleId: 'schedule-id' }));
  expect(ended).toHaveBeenCalledOnce();
});

const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const allowed = { canUseMic: true, canUseCamera: true, canShareScreen: false, canWriteBoard: false, canControlBoard: false }

describe('Teacher classroom permission management', () => {
  it('khóa riêng từng nút quyền đang lưu, không mở khóa nhầm nút khác', async () => {
    getClassroomParticipants.mockResolvedValue([{ ...student, permissions: allowed }])
    const mic = deferred(), camera = deferred()
    updateClassroomPermissions.mockImplementation((_id, _student, patch) => ('canUseMic' in patch ? mic.promise : camera.promise))
    mount()
    const micButton = await screen.findByRole('button', { name: 'Mic' })
    const cameraButton = screen.getByRole('button', { name: 'Camera' })
    fireEvent.click(micButton)
    fireEvent.click(cameraButton)
    await act(async () => camera.resolve({ permissions: { ...allowed, canUseCamera: false } }))
    expect(screen.getByRole('button', { name: 'Mic' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Mic' }))
    expect(updateClassroomPermissions).toHaveBeenCalledTimes(2)
    await act(async () => mic.resolve({ permissions: { ...allowed, canUseCamera: false, canUseMic: false } }))
    expect(screen.getByRole('button', { name: 'Mic' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Camera' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('không để lần tải danh sách cũ đè quyền vừa lưu', async () => {
    getClassroomParticipants.mockResolvedValueOnce([{ ...student, permissions: allowed }])
    mount()
    const micButton = await screen.findByRole('button', { name: 'Mic' })
    const stale = deferred()
    getClassroomParticipants.mockReturnValueOnce(stale.promise)
    const count = getClassroomParticipants.mock.calls.length
    await act(async () => mocks.onEvent('classroom:participant-joined', {}))
    await waitFor(() => expect(getClassroomParticipants).toHaveBeenCalledTimes(count + 1))
    updateClassroomPermissions.mockResolvedValue({ permissions: { ...allowed, canUseMic: false } })
    fireEvent.click(micButton)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mic' })).toHaveAttribute('aria-pressed', 'false'))
    await act(async () => stale.resolve([{ ...student, permissions: allowed }]))
    expect(screen.getByRole('button', { name: 'Mic' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('tắt mic cả lớp và cho học sinh giơ tay phát biểu', async () => {
    const second = { ...student, studentId: 'student-2', identity: 'user-2', displayName: 'Học sinh B', permissions: { ...allowed, canUseMic: false } }
    getClassroomParticipants.mockResolvedValue([{ ...student, permissions: allowed }, second])
    updateClassroomPermissions.mockImplementation(async (_id, studentId, patch) => ({ permissions: { ...allowed, ...patch } }))
    mount()
    const muteAll = await screen.findByRole('button', { name: 'Tắt mic cả lớp' })
    await waitFor(() => expect(muteAll).toBeEnabled())
    fireEvent.click(muteAll)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Đã tắt mic cả lớp'))
    expect(updateClassroomPermissions).toHaveBeenCalledExactlyOnceWith('schedule-id', student.studentId, { canUseMic: false })

    await act(async () => mocks.onEvent('classroom:raise-hand', { studentId: second.studentId }))
    fireEvent.click(screen.getByRole('button', { name: 'Cho phát biểu' }))
    await waitFor(() => expect(updateClassroomPermissions).toHaveBeenLastCalledWith('schedule-id', second.studentId, { canUseMic: true }))
  })

  it('khóa chỉnh quyền với học sinh đã bị mời ra', async () => {
    kickClassroomParticipant.mockResolvedValue({ removed: true, admissionStatus: 'removed' })
    getClassroomParticipants.mockResolvedValue([{ ...student, permissions: allowed }])
    render(<TeacherClassroomExperience joinData={{ scheduleId: 'schedule-id', features: { kickBan: true } }} onLeave={vi.fn()} onEnded={vi.fn()} onDeviceError={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Học sinh', exact: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mời ra khỏi lớp' }))
    await screen.findByText('Đã mời ra')
    expect(screen.getByRole('button', { name: 'Mic' })).toBeDisabled()
  })
})

describe('Teacher roster cập nhật theo sự kiện', () => {
  it('đánh dấu học sinh vào/ra ngay từ sự kiện LiveKit và không polling khi socket đang kết nối', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      getClassroomParticipants.mockResolvedValue([{ ...student, connected: false, permissions: {} }])
      mount()
      await screen.findByText('Chưa vào lớp')
      const count = getClassroomParticipants.mock.calls.length
      await act(async () => { vi.advanceTimersByTime(60000) })
      expect(getClassroomParticipants).toHaveBeenCalledTimes(count)

      const connected = mocks.room.on.mock.calls.find(([name]) => name === RoomEvent.ParticipantConnected)[1]
      getClassroomParticipants.mockResolvedValue([{ ...student, connected: true, permissions: {} }])
      act(() => connected({ identity: student.identity }))
      expect(screen.getByText('Đang trong lớp')).toBeInTheDocument()
      // Nhiều sự kiện liên tiếp chỉ gây một lần đối soát.
      act(() => { mocks.onEvent('classroom:participant-joined', {}); mocks.onEvent('classroom:admission-changed', {}) })
      await act(async () => { vi.advanceTimersByTime(400) })
      expect(getClassroomParticipants).toHaveBeenCalledTimes(count + 1)
    } finally {
      vi.useRealTimers()
    }
  })
})

it('uses join-ack flags for the engagement toolbar independently of HTTP flags', async () => {
  render(<TeacherClassroomExperience joinData={{ scheduleId: 'schedule-id', isHost: true, permissions: {}, features: { tools: true, breakout: true } }}
    onLeave={vi.fn()} onDeviceError={vi.fn()} />)
  expect(screen.queryByRole('button', { name: 'Công cụ tương tác' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Chia nhóm' })).not.toBeInTheDocument()
  await act(async () => mocks.onEvent('classroom:resynced', {
    scheduleId: 'schedule-id', features: { tools: true, breakout: false },
  }))
  expect(screen.getByRole('button', { name: 'Công cụ tương tác' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Chia nhóm' })).not.toBeInTheDocument()
  await act(async () => mocks.onEvent('classroom:resynced', {
    scheduleId: 'schedule-id', features: { tools: false, breakout: true },
  }))
  expect(screen.queryByRole('button', { name: 'Công cụ tương tác' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Chia nhóm' })).toBeVisible()
})
