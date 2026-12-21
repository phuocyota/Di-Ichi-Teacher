export const WIDTH = 10000

export function containRect(width, height, videoWidth, videoHeight) {
  if (!(width && height && videoWidth && videoHeight)) return null
  const scale = Math.min(width / videoWidth, height / videoHeight)
  const w = videoWidth * scale
  const h = videoHeight * scale
  return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h }
}

export function normalizePoint(rect, clientX, clientY) {
  const scale = WIDTH / rect.width
  const clamp = (value, max) => Math.round(Math.max(0, Math.min(value, max)) * scale + 1e-9)
  return [clamp(clientX - rect.left, rect.width), clamp(clientY - rect.top, rect.height)]
}

const xy = (p) => Array.isArray(p) ? p : [p?.x, p?.y]

// Measure against segments, including isolated dots and zero-length segments.
export function hitTest(stroke, point, radius) {
  const [x, y] = xy(point)
  const limit = (radius + stroke.width / 2) ** 2
  let [a, b] = xy(stroke.points[0])
  for (const p of stroke.points) {
    const [u, v] = xy(p)
    const dx = u - a
    const dy = v - b
    const t = Math.min(1, Math.max(0, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)))
    if ((x - a - t * dx) ** 2 + (y - b - t * dy) ** 2 <= limit) return true
    a = u
    b = v
  }
  return false
}

export function topStroke(items, point, radius) {
  return items.findLast(item => item?.type !== 'image' && Array.isArray(item?.points)
    && item.points.length && hitTest(item, point, radius))
}

export const isEditable = (node) =>
  node instanceof HTMLElement && (node.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName))
