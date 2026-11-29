import { useEffect, useState } from 'react'

// A mouse or trackpad: the device can hover and point precisely. Phones and
// tablets answer "no", even with a stylus.
const query = '(hover: hover) and (pointer: fine)'

/** True on a laptop/desktop (hover popovers make sense), false on touch screens. Updates live. */
export function useCanHover(): boolean {
  const [can, setCan] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setCan(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return can
}
