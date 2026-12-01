import { api } from './api.js'
import { API_BASE_URL } from './apiConfig.js'

// Ghi hình lớp học online (LiveKit Egress) qua backend CRM.
const schedulePath = (scheduleId) =>
  `/schedule/${encodeURIComponent(scheduleId)}/recordings`
const recordingPath = (recordingId) =>
  `/classroom-recordings/${encodeURIComponent(recordingId)}`

/** { enabled, canManage, recording } — recording null khi buổi học không được ghi. */
export const getCurrentRecording = (scheduleId) =>
  api.get(`${schedulePath(scheduleId)}/current`)

export const startRecording = (scheduleId) => api.post(schedulePath(scheduleId))

export const stopRecording = (scheduleId, recordingId) =>
  api.post(`${schedulePath(scheduleId)}/${encodeURIComponent(recordingId)}/stop`)

export const getTeacherRecordings = (limit = 50) =>
  api.get('/teacher/classroom-recordings', { params: { limit } })

/** Link phát/tải ngắn hạn (token trong query vì thẻ <video> không gửi được header). */
export const getRecordingUrl = async (recordingId, purpose = 'playback') => {
  const result = await api.post(`${recordingPath(recordingId)}/playback-url`, { purpose })
  return { ...result, url: `${API_BASE_URL}${result.url}` }
}

export const deleteRecording = (recordingId) => api.delete(recordingPath(recordingId))

export const isRecordingLive = (recording) =>
  ['starting', 'active', 'stopping'].includes(recording?.status)

export const recordingStatusLabels = {
  starting: 'Đang bắt đầu ghi…',
  active: 'Đang ghi hình',
  stopping: 'Đang dừng ghi…',
  completed: 'Đã lưu',
  failed: 'Lỗi ghi hình',
}

export const formatDuration = (seconds) => {
  if (seconds == null) return '—'
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export const formatBytes = (bytes) => {
  if (!bytes) return '—'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`
}
