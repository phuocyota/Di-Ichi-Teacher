import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Film, Play, RefreshCw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '../../components/Common/PageHeader.jsx'
import { Card } from '../../components/Common/Card.jsx'
import { getClassroomErrorMessage, isFeatureDisabledError } from '../../services/classroomApi.js'
import {
  deleteRecording,
  formatBytes,
  formatDuration,
  getRecordingUrl,
  getTeacherRecordings,
  isRecordingLive,
  recordingStatusLabels,
} from '../../services/recordingApi.js'

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const formatDate = (value) => (value ? dateTime.format(new Date(value)) : '—')

const statusClass = {
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
}

/** Bản ghi các buổi học online giáo viên dạy hoặc được phân công: xem, tải, xoá. */
export const ClassroomRecordingsPage = () => {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [disabled, setDisabled] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [confirming, setConfirming] = useState('')
  const [busy, setBusy] = useState('')
  const version = useRef(0)

  const load = useCallback(async () => {
    const current = ++version.current
    setLoading(true)
    try {
      const result = await getTeacherRecordings()
      if (current !== version.current) return
      setItems(result)
      setError('')
      setDisabled(false)
    } catch (requestError) {
      if (current !== version.current) return
      if (isFeatureDisabledError(requestError)) setDisabled(true)
      else setError(getClassroomErrorMessage(requestError))
    } finally {
      if (current === version.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const versions = version
    void load()
    // Bộ đếm request, không phải DOM ref: bỏ kết quả về sau khi rời trang.
    return () => { versions.current++ }
  }, [load])

  const play = async (item) => {
    if (busy) return
    setBusy(item.id)
    try {
      const { url } = await getRecordingUrl(item.id, 'playback')
      setPlaying({ ...item, url })
    } catch (requestError) {
      toast.error('Không thể mở bản ghi', { description: getClassroomErrorMessage(requestError) })
    } finally {
      setBusy('')
    }
  }

  const download = async (item) => {
    if (busy) return
    setBusy(item.id)
    try {
      const { url } = await getRecordingUrl(item.id, 'download')
      // Máy chủ trả Content-Disposition: attachment nên trang hiện tại không bị chuyển đi.
      window.location.assign(url)
    } catch (requestError) {
      toast.error('Không thể tải bản ghi', { description: getClassroomErrorMessage(requestError) })
    } finally {
      setBusy('')
    }
  }

  const remove = async (item) => {
    if (busy) return
    setBusy(item.id)
    try {
      await deleteRecording(item.id)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      if (playing?.id === item.id) setPlaying(null)
      toast.success('Đã xoá bản ghi')
    } catch (requestError) {
      toast.error('Không thể xoá bản ghi', { description: getClassroomErrorMessage(requestError) })
    } finally {
      setBusy('')
      setConfirming('')
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Bản ghi lớp học" description="Xem lại và tải video các buổi học online đã ghi." />
      {loading && !items.length && (
        <Card><p className="py-8 text-center font-bold text-slate-500">Đang tải bản ghi...</p></Card>
      )}
      {disabled && (
        <Card><p className="py-8 text-center font-bold text-slate-500">Chức năng ghi hình lớp học chưa được bật.</p></Card>
      )}
      {error && (
        <Card>
          <div className="text-center">
            <p className="font-bold text-red-600">{error}</p>
            <button type="button" onClick={load} className="mt-4 inline-flex items-center gap-2 font-bold text-orange-600">
              <RefreshCw size={17} />Thử lại
            </button>
          </div>
        </Card>
      )}
      {!loading && !error && !disabled && !items.length && (
        <Card><p className="py-8 text-center font-bold text-slate-500">Chưa có bản ghi nào.</p></Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <Card key={item.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600">
                <Film size={24} aria-hidden="true" />
              </div>
              <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${statusClass[item.status] || 'bg-amber-50 text-amber-700'}`}>
                {isRecordingLive(item) ? 'Đang ghi hình' : recordingStatusLabels[item.status]}
              </span>
            </div>
            <h2 className="mt-4 text-lg font-black text-slate-950" data-i18n-skip>{item.className || 'Lớp học'}</h2>
            {item.courseName && <p className="font-bold text-orange-600" data-i18n-skip>{item.courseName}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-600">
              <div className="col-span-2"><dt className="sr-only">Buổi học</dt><dd className="font-semibold">{formatDate(item.scheduleStartAt || item.startedAt || item.createdAt)}</dd></div>
              <div><dt className="text-xs text-slate-400">Thời lượng</dt><dd className="font-semibold">{formatDuration(item.durationSeconds)}</dd></div>
              <div><dt className="text-xs text-slate-400">Dung lượng</dt><dd className="font-semibold">{formatBytes(item.sizeBytes)}</dd></div>
            </dl>
            {item.error && <p className="mt-2 text-sm font-semibold text-red-600">{item.error}</p>}
            {confirming === item.id ? (
              <div className="mt-4 rounded-xl bg-red-50 p-3">
                <p className="text-sm font-bold text-red-700">Xoá bản ghi này? Không thể khôi phục.</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={busy === item.id} onClick={() => remove(item)} className="rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white disabled:opacity-60">Xoá</button>
                  <button type="button" onClick={() => setConfirming('')} className="rounded-xl bg-white px-3 py-2 text-sm font-bold text-slate-700">Huỷ</button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={!item.canPlay || Boolean(busy)} onClick={() => play(item)} className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">
                  <Play size={16} aria-hidden="true" />Xem
                </button>
                <button type="button" disabled={!item.canPlay || Boolean(busy)} onClick={() => download(item)} className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 px-3 py-2 text-sm font-bold text-orange-700 disabled:cursor-not-allowed disabled:opacity-50">
                  <Download size={16} aria-hidden="true" />Tải về
                </button>
                {item.canManage && !isRecordingLive(item) && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => setConfirming(item.id)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
                    <Trash2 size={16} aria-hidden="true" />Xoá
                  </button>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>
      {playing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-label="Xem bản ghi">
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl bg-slate-900 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <p className="font-black" data-i18n-skip>{playing.className || 'Bản ghi lớp học'} · {formatDate(playing.scheduleStartAt || playing.startedAt)}</p>
              <button type="button" onClick={() => setPlaying(null)} aria-label="Đóng" className="grid h-10 w-10 place-items-center rounded-xl bg-slate-800 hover:bg-slate-700">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <video key={playing.url} src={playing.url} controls autoPlay playsInline className="aspect-video w-full bg-black" />
          </div>
        </div>
      )}
    </div>
  )
}
