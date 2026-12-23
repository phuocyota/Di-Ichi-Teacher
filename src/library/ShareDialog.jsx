import React, { useCallback, useEffect, useRef, useState } from 'react'
import { libraryRequest } from '../services/libraryApi.js'

export default function ShareDialog({ lesson, onClose }) {
  const dialog = useRef(null)
  const pending = useRef(null)
  const [teachers, setTeachers] = useState([])
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const path = '/' + encodeURIComponent(lesson.id) + '/shares'
  const request = useCallback(
    async (teacher) => {
      if (pending.current) return
      const controller = new AbortController()
      pending.current = controller
      setBusy(true)
      setError('')
      try {
        const suffix = teacher?.shared
          ? '/' + encodeURIComponent(teacher.id)
          : ''
        const options = !teacher
          ? {}
          : teacher.shared
          ? { method: 'DELETE' }
          : { method: 'POST', body: { teacherId: teacher.id } }
        const result = await libraryRequest(path + suffix, {
          ...options,
          signal: controller.signal,
        })
        if (!Array.isArray(result?.teachers))
          throw new Error('Danh sách giáo viên không hợp lệ')
        if (!controller.signal.aborted) setTeachers(result.teachers)
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message)
      } finally {
        if (pending.current === controller) {
          pending.current = null
          setBusy(false)
        }
      }
    },
    [path],
  )
  useEffect(() => {
    const node = dialog.current
    if (node.showModal) node.showModal()
    else node.open = true
    request()
    return () => {
      pending.current?.abort()
      pending.current = null
      node.close?.()
    }
  }, [request])
  const matches = teachers.filter((t) =>
    (t.name + ' ' + (t.code ?? ''))
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  )
  return (
    <dialog
      ref={dialog}
      className="ll-dialog ll-share"
      aria-label="Chia sẻ bài giảng"
      onCancel={onClose}
    >
      <header>
        <div>
          <h2>Chia sẻ bài giảng</h2>
          <strong data-i18n-skip>{lesson.title}</strong>
        </div>
        <button aria-label="Đóng" onClick={onClose}>
          ✕
        </button>
      </header>
      <p>
        Người nhận có thể xem và tải về nhưng không thể chỉnh sửa. Bài giảng ở
        trạng thái “Ngừng sử dụng” sẽ bị ẩn với người nhận.
      </p>
      <label>
        Tìm theo tên hoặc mã giáo viên
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {error && (
        <div role="alert" className="ll-error">
          {error} <button onClick={() => request()}>Thử lại</button>
        </div>
      )}
      {busy && <p role="status">Đang xử lý…</p>}
      {!busy && !error && !matches.length && (
        <p>
          {teachers.length
            ? 'Không tìm thấy giáo viên phù hợp'
            : 'Chưa có giáo viên khác cùng chi nhánh'}
        </p>
      )}
      {matches.map((t) => (
        <div className="ll-share-row" key={t.id}>
          <strong data-i18n-skip>
            {t.name} · {t.code}
          </strong>
          {t.shared && <span>Đã chia sẻ</span>}
          <button
            className={t.shared ? 'll-danger' : undefined}
            disabled={busy}
            onClick={() => request(t)}
          >
            {t.shared ? 'Thu hồi' : 'Chia sẻ'}
          </button>
        </div>
      ))}
    </dialog>
  )
}
