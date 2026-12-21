import { memo, useEffect, useRef, useState } from 'react'
import { createAnnotations } from './annotations.js'
import { containRect, isEditable, normalizePoint, topStroke, WIDTH } from './geometry.js'
import { useStrokeCanvas } from './useStrokeCanvas.js'
import { DrawingToolbar } from './DrawingToolbar.jsx'

function useVideoRect(root, hidden) {
  const [rect, setRect] = useState(null)
  useEffect(() => {
    if (hidden) return
    const container = root.current.parentElement
    let video
    const measure = () => {
      const box = video?.getBoundingClientRect()
      const area = box && containRect(box.width, box.height, video.videoWidth, video.videoHeight)
      if (!area) return setRect(null)
      const parent = container.getBoundingClientRect()
      area.left += box.left - parent.left - container.clientLeft
      area.top += box.top - parent.top - container.clientTop
      setRect(area)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    const bind = () => {
      const next = container.querySelector('video')
      if (next === video) return
      if (video) {
        observer.unobserve(video)
        video.removeEventListener('resize', measure)
      }
      video = next
      if (video) {
        observer.observe(video)
        video.addEventListener('resize', measure)
      }
      measure()
    }
    const changes = new MutationObserver(bind)
    changes.observe(container, { childList: true, subtree: true })
    bind()
    return () => {
      changes.disconnect()
      observer.disconnect()
      video?.removeEventListener('resize', measure)
    }
  }, [root, hidden])
  return rect
}

const Stroke = memo(function Stroke({ stroke }) {
  const { points, color, width, tool } = stroke
  const opacity = tool === 'highlighter' ? 0.4 : 1
  if (points.length === 1) return <circle cx={points[0][0]} cy={points[0][1]} r={width / 2} fill={color} opacity={opacity} />
  return <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth={width}
    strokeLinecap="round" strokeLinejoin="round" opacity={opacity} />
})

export function ShareAnnotations({ socket, scheduleId, surface, isHost, canWrite, hidden }) {
  const root = useRef(null)
  const session = useRef(null)
  const pointer = useRef(null)
  const rect = useVideoRect(root, hidden)
  const redraw = useStrokeCanvas()
  const [enabled, setEnabled] = useState(false)
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#ef4444')
  const [width, setWidth] = useState(32)
  const active = enabled && canWrite && !hidden

  useEffect(() => {
    const current = createAnnotations(socket, scheduleId, surface, isHost, redraw)
    session.current = current
    return () => {
      current.dispose()
      session.current = null
    }
  }, [socket, scheduleId, surface, isHost, redraw])

  const undo = () => session.current?.erase(session.current.strokes().at(-1)?.id)
  const clear = () => session.current?.clear()
  useEffect(() => {
    if (!active) {
      pointer.current = null
      session.current?.finish()
      return
    }
    const keydown = event => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.isComposing
        || isEditable(event.target) || document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key !== 'z' || event.shiftKey || !isHost) return
        undo()
      } else if (key === 'p') setTool('pen')
      else if (key === 'h') setTool('highlighter')
      else if (key === 'c' && isHost) clear()
      else if (key === 'escape') setEnabled(false)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [active, isHost])

  const draw = (event, start = false) => {
    if (!active || !session.current) return
    if (start) {
      if (pointer.current || event.button !== 0) return
      event.currentTarget.setPointerCapture?.(event.pointerId)
      pointer.current = { id: event.pointerId, tool }
    }
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width) return
    const point = normalizePoint(box, event.clientX, event.clientY)
    if (pointer.current.tool === 'eraser') {
      const hit = topStroke(session.current.strokes(), point, 8 * WIDTH / box.width)
      if (hit) session.current.erase(hit.id)
    } else if (start) {
      session.current.start({ tool, color, width: tool === 'highlighter' ? width * 4 : width }, point)
    } else session.current.move(point)
  }
  const finish = event => {
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    pointer.current = null
    session.current?.finish()
  }
  return (
    <div ref={root} className="live-annotations" hidden={hidden}>
      {rect && <svg style={rect} viewBox={`0 0 ${WIDTH} ${WIDTH * rect.height / rect.width}`}
        aria-label="Lớp chú thích" className={active ? 'is-drawing' : ''}
        onPointerDown={event => draw(event, true)} onPointerMove={event => draw(event)}
        onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
        {session.current?.strokes().map(stroke =>
          <Stroke key={stroke.id} stroke={stroke} count={stroke.points.length} />)}
      </svg>}
      {session.current?.isFull() && <span className="live-annotation-notice" role="status">Trang đã đầy. Hãy tẩy nét hoặc xoá trang để vẽ tiếp.</span>}
      {canWrite && <DrawingToolbar enabled={enabled} toggle={() => setEnabled(!enabled)}
        {...{ tool, setTool, color, setColor, width, setWidth, isHost, undo, clear }} />}
    </div>
  )
}
