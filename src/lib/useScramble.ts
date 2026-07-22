import { useEffect, useRef, useState } from 'react'

const GLYPHS = '!<>-_\\/[]{}=+*^?#________01ABCDEFXZ░▒▓█'

interface Options {
  /** Start/replay the scramble when this flips to true. Default: true. */
  active?: boolean
  /** Total decode duration in ms. Default: 1100. */
  duration?: number
  /** ms between scramble frames. Default: 34. */
  tick?: number
}

/**
 * Progressive "decode" scramble: left-to-right reveal of `text` while the
 * not-yet-revealed tail flickers through random glyphs. Returns the current
 * display string. Used by the loader boot sequence and section intros.
 */
export function useScramble(text: string, { active = true, duration = 1100, tick = 34 }: Options = {}): string {
  const [display, setDisplay] = useState(active ? '' : text)
  const raf = useRef<number>(0)
  const timer = useRef<number>(0)

  useEffect(() => {
    if (!active) {
      setDisplay(text)
      return
    }
    let frame = 0
    const totalFrames = Math.max(1, Math.round(duration / tick))
    const run = () => {
      const revealed = Math.floor((frame / totalFrames) * text.length)
      let out = ''
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (ch === ' ' || ch === '\n') out += ch
        else if (i < revealed) out += ch
        else out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
      }
      setDisplay(out)
      frame++
      if (frame <= totalFrames) {
        timer.current = window.setTimeout(() => {
          raf.current = requestAnimationFrame(run)
        }, tick)
      } else {
        setDisplay(text)
      }
    }
    raf.current = requestAnimationFrame(run)
    return () => {
      cancelAnimationFrame(raf.current)
      window.clearTimeout(timer.current)
    }
  }, [text, active, duration, tick])

  return display
}
