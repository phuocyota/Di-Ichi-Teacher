import { useCallback, useEffect, useReducer, useRef } from 'react'

// Coalesce mutations of the current stroke into one React render per frame.
export function useStrokeCanvas() {
  const frame = useRef(null)
  const [, render] = useReducer(value => value + 1, 0)
  useEffect(() => () => {
    cancelAnimationFrame(frame.current)
    frame.current = null
  }, [])
  return useCallback(() => {
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      render()
    })
  }, [])
}
