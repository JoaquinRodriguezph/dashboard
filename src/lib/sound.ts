// A soft chime made in the browser with the Web Audio API: no sound files to
// download. Each note is a sine wave that fades in over 10 ms and out over
// ~0.3 s, so it sounds like a gentle "ding", never a beep.

let ctx: AudioContext | null = null

function note(freq: number, start: number, volume = 0.08, length = 0.35): void {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  const t = ctx.currentTime + start
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + length + 0.05)
}

/** "normal": two rising notes. "big" (Hard dailies, bonuses): a three-note arpeggio. "level": a longer fanfare. */
export function playChime(kind: 'normal' | 'big' | 'level'): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    if (kind === 'normal') {
      note(880, 0) // A5
      note(1318.5, 0.08) // E6
    } else if (kind === 'big') {
      note(784, 0) // G5
      note(988, 0.07) // B5
      note(1318.5, 0.14, 0.09, 0.5) // E6
    } else {
      ;[523.3, 659.3, 784, 1046.5].forEach((f, i) => note(f, i * 0.11, 0.09, 0.6)) // C E G C
    }
  } catch {
    /* no audio available: silently skip */
  }
}

/** A short buzz on phones that support it (Android). iPhones ignore it. */
export function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* not supported */
  }
}
