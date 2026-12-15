import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

/** Misst die Breite eines Elements (ResizeObserver), damit SVG-Text scharf und lesbar bleibt. */
export function useBreite<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [breite, setBreite] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setBreite(Math.round(el.getBoundingClientRect().width))
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((eintraege) => {
      const b = Math.round(eintraege[0]?.contentRect.width ?? 0)
      setBreite((alt) => (alt === b ? alt : b))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, breite]
}
