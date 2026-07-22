import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Pause,
  Play,
  Trash2,
  Radio,
  Terminal as TerminalIcon,
  ChevronRight,
} from 'lucide-react'
import { useScramble } from '../lib/useScramble'

/* ------------------------------------------------------------------ *
 *  SYSTEM_LOGS — live simulated terminal feed for MCP-2099.
 *  Streams weighted, templated server events, auto-scrolls to newest
 *  only when the viewer is already pinned to the bottom, supports
 *  pause/resume, per-level filtering, and a rolling line cap.
 * ------------------------------------------------------------------ */

type Level = 'INFO' | 'WARN' | 'SEC' | 'SYS'

interface LogLine {
  id: number
  ts: string // HH:MM:SS.mmm
  level: Level
  msg: string
}

const MAX_LINES = 200
const MIN_INTERVAL = 350
const MAX_INTERVAL = 1100

/* Level → token color class for the bracketed tag. */
const LEVEL_COLOR: Record<Level, string> = {
  INFO: 'text-good',
  WARN: 'text-warn',
  SEC: 'text-orange',
  SYS: 'text-blue',
}

/* Weighted pick pool — INFO dominates, SEC/WARN are rare. */
const LEVEL_WEIGHTS: ReadonlyArray<{ level: Level; weight: number }> = [
  { level: 'INFO', weight: 62 },
  { level: 'SYS', weight: 22 },
  { level: 'WARN', weight: 10 },
  { level: 'SEC', weight: 6 },
]
const TOTAL_WEIGHT = LEVEL_WEIGHTS.reduce((a, b) => a + b.weight, 0)

/* Helpers for plausible values. */
const rand = (n: number): number => Math.floor(Math.random() * n)
function pick<T>(arr: readonly T[]): T {
  return arr[rand(arr.length)]
}
const hex = (len: number): string =>
  Array.from({ length: len }, () => '0123456789abcdef'[rand(16)]).join('')
const ip = (): string => `10.${rand(255)}.${rand(255)}.${rand(255)}`
const nodeId = (): string => `nd-${pick(['ax', 'bx', 'cx', 'dx', 'ml'])}-${hex(4)}`
const ms = (): string => (Math.random() * 40 + 0.4).toFixed(2)
const pct = (): string => (Math.random() * 100).toFixed(1)

/* Message template pools per level. Functions so values vary each emit. */
const POOLS: Record<Level, ReadonlyArray<() => string>> = {
  INFO: [
    () => `mcp.gateway accepted stream ${hex(8)} from ${ip()} in ${ms()}ms`,
    () => `node ${nodeId()} heartbeat ok · load ${pct()}% · rtt ${ms()}ms`,
    () => `cache.mesh hit ratio ${pct()}% · warm keys ${rand(90000) + 10000}`,
    () => `sync.delta committed rev ${rand(900000) + 100000} · ${rand(400) + 12} objects`,
    () => `tensor.route balanced ${rand(48) + 4} shards → pool ${pick(['A', 'B', 'C', 'D'])}`,
    () => `session ${hex(6)} bound to region ${pick(['eu-void-1', 'na-orbit-3', 'ap-flux-2'])}`,
    () => `snapshot ${hex(10)} archived · cold-tier ${pct()}% used`,
    () => `inference.batch drained · ${rand(2048) + 64} tok/s · p99 ${ms()}ms`,
    () => `edge ${nodeId()} rejoined quorum · epoch ${rand(9000) + 100}`,
    () => `manifest reconciled · ${rand(300) + 5} services healthy`,
  ],
  SYS: [
    () => `kernel scheduler retuned · quantum ${rand(20) + 2}ms · jitter ${ms()}ms`,
    () => `gc.arena reclaimed ${rand(900) + 40}MB · pause ${ms()}ms`,
    () => `clock drift ${(Math.random() * 2 - 1).toFixed(3)}ms corrected via ntp.mesh`,
    () => `bus ${pick(['0', '1', '2'])} throughput ${pct()}% · queue depth ${rand(64)}`,
    () => `thermal envelope nominal · core ${rand(88) + 30}°C · fans auto`,
    () => `config hot-reload applied · generation ${rand(9000) + 100}`,
    () => `wal flushed · ${rand(50000) + 1000} frames · fsync ${ms()}ms`,
    () => `power rail ${pick(['A', 'B'])} stable · draw ${(Math.random() * 4 + 1).toFixed(2)}kW`,
  ],
  WARN: [
    () => `node ${nodeId()} latency spike · rtt ${(Math.random() * 400 + 120).toFixed(1)}ms`,
    () => `cache.mesh eviction storm · dropped ${rand(9000) + 200} keys`,
    () => `sync.delta retry ${rand(4) + 1}/5 · backpressure on shard ${rand(48)}`,
    () => `queue depth high · ${rand(4000) + 800} pending on gateway ${rand(8)}`,
    () => `disk tier ${pct()}% full · compaction deferred`,
    () => `token budget throttle engaged · rate ${pct()}% of ceiling`,
    () => `heartbeat missed from ${nodeId()} · grace window ${rand(9) + 1}s`,
  ],
  SEC: [
    () => `intrusion attempt blocked from ${ip()} · sig ${hex(6)}`,
    () => `key rotation complete · kid ${hex(8)} · next in ${rand(72) + 1}h`,
    () => `auth denied · 5 failed binds from ${ip()} · source quarantined`,
    () => `cert ${hex(6)} pinned · chain verified to root/mcp-2099`,
    () => `anomalous egress halted · flow ${hex(8)} · ${rand(900) + 20}MB withheld`,
    () => `mfa challenge escalated for principal ${hex(6)}@mcp`,
    () => `firewall.mesh dropped ${rand(9000) + 100} packets · rule ${rand(400)}`,
  ],
}

function weightedLevel(): Level {
  let r = rand(TOTAL_WEIGHT)
  for (const { level, weight } of LEVEL_WEIGHTS) {
    if (r < weight) return level
    r -= weight
  }
  return 'INFO'
}

function stamp(): string {
  const d = new Date()
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(
    d.getMilliseconds(),
    3,
  )}`
}

let SEQ = 0
function makeLine(): LogLine {
  const level = weightedLevel()
  return { id: ++SEQ, ts: stamp(), level, msg: pick(POOLS[level])() }
}

const ALL_LEVELS: readonly Level[] = ['INFO', 'WARN', 'SEC', 'SYS']

export default function LogsPage() {
  const [lines, setLines] = useState<LogLine[]>(() =>
    Array.from({ length: 14 }, makeLine),
  )
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState<Set<Level>>(() => new Set<Level>())
  const [emitted, setEmitted] = useState(0)

  const scrollRef = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const pausedRef = useRef(paused)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  const title = useScramble('SYSTEM_LOGS', { duration: 900 })

  /* Emit loop with self-scheduling randomized interval. */
  useEffect(() => {
    let cancelled = false

    const schedule = (): void => {
      const delay = MIN_INTERVAL + Math.random() * (MAX_INTERVAL - MIN_INTERVAL)
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return
        if (!pausedRef.current) {
          const next = makeLine()
          setLines((prev) => {
            const merged = [...prev, next]
            return merged.length > MAX_LINES
              ? merged.slice(merged.length - MAX_LINES)
              : merged
          })
          setEmitted((n) => n + 1)
        }
        schedule()
      }, delay)
    }

    schedule()
    return () => {
      cancelled = true
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  /* Track whether the viewer is pinned to the bottom. */
  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    atBottomRef.current = distance < 24
  }, [])

  /* Auto-scroll only when already at bottom (do not yank the viewport). */
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !atBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [lines])

  const visible = useMemo(
    () => lines.filter((l) => !hidden.has(l.level)),
    [lines, hidden],
  )

  const toggleLevel = (lvl: Level): void =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(lvl)) next.delete(lvl)
      else next.add(lvl)
      return next
    })

  const clear = (): void => {
    setLines([])
    atBottomRef.current = true
  }

  return (
    <section className="grid-bg relative min-h-screen w-full px-4 pb-16 pt-24 sm:px-6 lg:px-8">
      <div className="mx-auto flex h-[calc(100vh-9.5rem)] max-w-6xl flex-col">
        {/* ---------- Header bar ---------- */}
        <header className="glass hair flex flex-wrap items-center gap-x-6 gap-y-3 rounded-t-lg border-b-0 px-4 py-3">
          <div className="flex items-center gap-3">
            <TerminalIcon className="h-4 w-4 text-orange" strokeWidth={1.75} />
            <h1 className="font-mono text-sm font-semibold tracking-tightest text-text">
              {title}
            </h1>
            <span className="mono-label text-faint">// LIVE_FEED</span>
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  paused ? 'bg-faint' : 'animate-blink bg-good'
                }`}
              />
              <span className="mono-label text-muted">
                {paused ? 'HALTED' : 'STREAMING'}
              </span>
            </span>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Level filter chips */}
            <div className="flex items-center gap-1">
              {ALL_LEVELS.map((lvl) => {
                const active = !hidden.has(lvl)
                return (
                  <button
                    key={lvl}
                    onClick={() => toggleLevel(lvl)}
                    aria-pressed={active}
                    className={`hair rounded px-2 py-1 font-mono text-[10px] font-medium tracking-wider transition-colors ${
                      active
                        ? `${LEVEL_COLOR[lvl]} border-line bg-panel`
                        : 'border-line text-faint opacity-50 hover:opacity-80'
                    }`}
                  >
                    [{lvl}]
                  </button>
                )
              })}
            </div>

            {/* Pause / Resume */}
            <button
              onClick={() => setPaused((p) => !p)}
              className="hair flex items-center gap-1.5 rounded border-line bg-panel px-2.5 py-1 font-mono text-[10px] font-medium tracking-wider text-text transition-colors hover:border-orange/40 hover:text-orange"
            >
              {paused ? (
                <>
                  <Play className="h-3 w-3" strokeWidth={2} /> RESUME
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3" strokeWidth={2} /> PAUSE
                </>
              )}
            </button>

            {/* Clear */}
            <button
              onClick={clear}
              className="hair flex items-center gap-1.5 rounded border-line bg-panel px-2.5 py-1 font-mono text-[10px] font-medium tracking-wider text-muted transition-colors hover:border-orange/40 hover:text-orange"
            >
              <Trash2 className="h-3 w-3" strokeWidth={2} /> CLEAR
            </button>
          </div>
        </header>

        {/* Meta strip */}
        <div className="hair flex items-center justify-between border-x border-line bg-panel/60 px-4 py-1.5">
          <span className="mono-label flex items-center gap-1.5 text-faint">
            <Radio className="h-3 w-3 text-orange" strokeWidth={2} />
            root@mcp-2099 · buffer {visible.length}/{lines.length}
          </span>
          <span className="mono-label text-faint">
            EMITTED <span className="text-blue">{emitted.toLocaleString()}</span>
            <span className="mx-2 text-line">|</span>
            CAP <span className="text-muted">{MAX_LINES}</span>
          </span>
        </div>

        {/* ---------- Terminal body ---------- */}
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="glass grid-bg-fine hair relative flex-1 overflow-y-auto border-x border-line bg-panel/80 font-mono text-[12px] leading-relaxed"
        >
          {/* faint scanline sweep */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            <div className="animate-scan absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange/30 to-transparent" />
          </div>

          <div className="relative z-0 px-3 py-2">
            {visible.length === 0 ? (
              <div className="flex h-full min-h-[10rem] items-center justify-center py-10">
                <span className="mono-label text-faint">
                  {lines.length === 0
                    ? '// buffer cleared — awaiting events'
                    : '// all levels filtered out'}
                </span>
              </div>
            ) : (
              visible.map((line) => (
                <div
                  key={line.id}
                  className="group flex items-start gap-2 whitespace-pre-wrap px-1 py-[1px] hover:bg-orange/[0.04]"
                >
                  <span className="w-12 shrink-0 select-none text-right text-faint tabular-nums">
                    {String(line.id).padStart(5, '0')}
                  </span>
                  <span className="shrink-0 select-none text-muted tabular-nums">
                    {line.ts}
                  </span>
                  <span
                    className={`w-14 shrink-0 font-semibold ${LEVEL_COLOR[line.level]}`}
                  >
                    [{line.level}]
                  </span>
                  <span className="min-w-0 flex-1 break-words text-text/90">
                    {line.msg}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ---------- Prompt line ---------- */}
        <div className="glass hair flex items-center gap-2 rounded-b-lg border-t-0 px-4 py-2.5 font-mono text-[12px]">
          <ChevronRight className="h-3.5 w-3.5 text-good" strokeWidth={2.5} />
          <span className="text-good">root@mcp-2099</span>
          <span className="text-faint">:</span>
          <span className="text-blue">~</span>
          <span className="text-muted">$</span>
          <span className="animate-blink text-orange">_</span>
        </div>
      </div>
    </section>
  )
}
