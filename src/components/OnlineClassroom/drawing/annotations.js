const MAX_POINTS = 2000
const MAX_CHARS = 300000
const CHUNK = 400

function validSegment(data) {
  return typeof data.id === 'string' && data.id.length > 0 && data.id.length <= 128
    && ['pen', 'highlighter'].includes(data.tool) && typeof data.color === 'string' && /^#[a-f\d]{6}$/i.test(data.color)
    && Number.isInteger(data.width) && data.width > 0 && data.width <= 1000
    && Number.isSafeInteger(data.seq) && data.seq >= 0 && typeof data.done === 'boolean'
    && Array.isArray(data.points) && data.points.length <= MAX_POINTS
    && data.points.every(p => Array.isArray(p) && p.length === 2
      && p.every(Number.isSafeInteger) && p[0] >= 0 && p[0] <= 10000 && p[1] >= 0 && p[1] <= 100000)
}

// One session per publication. Only transmitted points enter late-join snapshots.
export function createAnnotations(socket, scheduleId, surface, isHost, redraw) {
  const entries = new Map()
  const erased = new Set()
  const recipients = new Set()
  const queue = new Set()
  let full = false
  let chars = 2
  let batchTimer
  let snapshotTimer
  let active
  const ready = () => socket?.connected && socket.classroomReady
  const emit = (name, data) => {
    if (ready()) socket.emit('annotation:' + name, { scheduleId, data: { surface, ...data } })
  }

  function hasSpace(size) {
    if (chars + size <= MAX_CHARS) return true
    full = true
    redraw()
    return false
  }

  function add({ id, tool, color, width }) {
    const stroke = { surface, id, tool, color, width, points: [], seq: -1, done: false }
    // Reserve room for the sequence number and array separator.
    const size = JSON.stringify(stroke).length + 18
    if (!hasSpace(size)) return
    const entry = { stroke, size, sent: 0 }
    chars += size
    entries.set(id, entry)
    return entry
  }

  function append(entry, point) {
    const size = JSON.stringify(point).length + 1
    if (entry.stroke.points.length >= MAX_POINTS || !hasSpace(size)) return false
    chars += size
    entry.size += size
    entry.stroke.points.push(point)
    return true
  }

  function remove(ids) {
    for (const id of ids) {
      const entry = entries.get(id)
      if (!entry) continue
      if (entry === active) active = null
      if (!entry.local && !entry.stroke.done) erased.add(id)
      full = false
      chars -= entry.size
      entries.delete(id)
      queue.delete(entry)
    }
    redraw()
  }

  function reset() {
    remove([...entries.keys()])
    clearTimeout(batchTimer)
    batchTimer = null
  }

  // A single clock also limits bursts of short strokes to 10 events/s.
  function schedule() {
    if (batchTimer || !queue.size) return
    batchTimer = setTimeout(() => {
      batchTimer = null
      const entry = queue.values().next().value
      if (!entry) return
      const { stroke, sent } = entry
      const points = stroke.points.slice(sent, sent + CHUNK)
      entry.sent += points.length
      const caughtUp = entry.sent === stroke.points.length
      if (caughtUp) queue.delete(entry)
      stroke.seq++
      emit('stroke', { ...stroke, points, done: caughtUp && stroke.done })
      schedule()
    }, 100)
  }

  function finish() {
    if (!active) return
    active.stroke.done = true
    queue.add(active)
    active = null
    schedule()
    redraw()
  }

  function move(point) {
    if (!active) return
    const last = active.stroke.points.at(-1)
    if (last && Math.hypot(last[0] - point[0], last[1] - point[1]) < 2) return
    if (!append(active, point)) {
      if (last) return finish()
      chars -= active.size
      entries.delete(active.stroke.id)
      active = null
      return
    }
    queue.add(active)
    schedule()
    redraw()
  }

  function receive(data) {
    if (!validSegment(data) || erased.has(data.id)) return
    let entry = entries.get(data.id)
    if (!entry && data.points.length) entry = add(data)
    if (!entry || entry.local) return
    // Gateway authorization is asynchronous. A final segment may arrive before an earlier one.
    entry.segments ??= new Map()
    if (entry.segments.has(data.seq) || (entry.stroke.done && data.seq > entry.stroke.seq)) return
    if (!data.points.length && !data.done) return
    const { stroke } = entry
    const offset = stroke.points.length
    for (const p of data.points) {
      if (!append(entry, p)) break
    }
    const length = stroke.points.length - offset
    if (length || data.done) entry.segments.set(data.seq, length)
    if (data.seq < stroke.seq) {
      let index = 0
      for (const [seq, count] of entry.segments) if (seq < data.seq) index += count
      stroke.points.splice(index, 0, ...stroke.points.splice(offset))
    } else {
      stroke.seq = data.seq
      stroke.done = data.done
    }
    entry.sent = stroke.points.length
    if (!entry.sent) remove([data.id])
    redraw()
  }

  function request({ requesterId }) {
    if (!isHost || !requesterId) return
    recipients.add(requesterId)
    if (snapshotTimer) return
    snapshotTimer = setTimeout(() => {
      snapshotTimer = null
      const data = { [surface]: [...entries.values()].filter(e => e.sent).map(({ stroke, sent }) =>
        ({ ...stroke, points: stroke.points.slice(0, sent), done: stroke.done && sent === stroke.points.length })) }
      if (ready()) {
        for (const to of recipients) socket.emit('annotation:snapshot', { scheduleId, to, data })
      }
      recipients.clear()
    }, 300)
  }

  const handlers = {
    stroke: ({ data }) => { if (data?.surface === surface) receive(data) },
    erase: ({ data }) => { if (data?.surface === surface && Array.isArray(data.ids)) remove(data.ids) },
    clear: ({ data }) => { if (data?.surface == null || data.surface === surface) reset() },
    'snapshot-request': request,
  }
  const listeners = Object.entries(handlers).map(([name, handle]) => {
    const listener = event => { if (event?.scheduleId === scheduleId) handle(event) }
    socket?.on('annotation:' + name, listener)
    return [name, listener]
  })
  return {
    isFull: () => full,
    strokes: () => [...entries.values()].map(entry => entry.stroke),
    start(style, point) {
      if (!ready() || active) return
      active = add({ ...style, id: crypto.randomUUID() })
      if (!active) return
      active.local = true
      move(point)
    },
    move,
    finish,
    erase(id) {
      if (!isHost || !ready() || !entries.has(id)) return
      remove([id])
      emit('erase', { ids: [id] })
    },
    clear() {
      if (!isHost || !ready()) return
      reset()
      emit('clear', {})
    },
    dispose() {
      clearTimeout(batchTimer)
      clearTimeout(snapshotTimer)
      for (const [name, listener] of listeners) socket?.off('annotation:' + name, listener)
    },
  }
}
