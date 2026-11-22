import { useEffect, useState, type RefObject } from "react"

// True while the element intersects the viewport. Used by <City> to pause its
// frameloop off-screen when the page doesn't pass `paused` itself (RULES: pause off-screen).
export function useOnScreen(ref: RefObject<Element | null>, enabled = true): boolean {
  const [onScreen, setOnScreen] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, enabled])
  return onScreen
}
