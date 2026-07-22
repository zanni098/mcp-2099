import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import {
  Activity,
  Cpu,
  Globe2,
  MemoryStick,
  Radio,
  ShieldCheck,
  Lock,
  ScanEye,
  Gauge,
  Users,
  Timer,
  Zap,
} from 'lucide-react'
import { useTokens } from '../lib/tokens'
import { useScramble } from '../lib/useScramble'

/* ------------------------------------------------------------------ *
 * Mission Control Dashboard — high-density bento data interface.
 * Pure SVG / DOM / Tailwind + GSAP. No 3D, no chart libraries.
 * ------------------------------------------------------------------ */

const CLUSTER_ID = 'MCP-2099 // ORBITAL-CLUSTER-07'
const REGION = 'SOL-III · GEO-SYNC'

/** Deterministic prng so first paint is stable before intervals kick in. */
function mulberry(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = (): void => setReduced(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/* -------------------------- shared tile shell -------------------------- */

interface TileProps {
  label: string
  icon: ReactNode
  children: ReactNode
  className?: string
  right?: ReactNode
}

function Tile({ label, icon, children, className = '', right }: TileProps) {
  return (
    <div
      className={`bento-tile glass relative flex h-full min-h-0 flex-col overflow-hidden rounded-sm p-4 ${className}`}
    >
      <Brackets />
      <div className="relative z-10 mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-orange">
          <span className="opacity-90">{icon}</span>
          <span className="mono-label text-[10px] text-muted">{label}</span>
        </div>
        {right}
      </div>
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

function Brackets() {
  const c = 'pointer-events-none absolute h-3 w-3 border-orange/40'
  return (
    <>
      <span className={`${c} left-1.5 top-1.5 border-l border-t`} />
      <span className={`${c} right-1.5 top-1.5 border-r border-t`} />
      <span className={`${c} bottom-1.5 left-1.5 border-b border-l`} />
      <span className={`${c} bottom-1.5 right-1.5 border-b border-r`} />
    </>
  )
}

/* ----------------------------- world map ----------------------------- */
/* Coarse land bitmap: '#' = land dot, ' ' = ocean. Roughly continental. */
const WORLD = [
  '                                                            ',
  '     ####        ####################        ###            ',
  '   ########    ####################      #########          ',
  '  ##########   ##############  ###     ############         ',
  '   #########      #########         #################       ',
  '     #######        #####    ####    ###############   ##   ',
  '      #####          ###   #######    ############   ###    ',
  '       ###             #########       #########   ##       ',
  '        ##             ########         #######             ',
  '        #               #######          #####      ####    ',
  '       ##                 ####            ###      ######    ',
  '       ##                  ###             #       #####     ',
  '      ###                  ###                      ###      ',
  '      ###                   ##                               ',
  '       ##                   ##                    ##  ##     ',
  '        #                   #                      ####      ',
  '                            #                       ##       ',
  '                                                            ',
]

interface NodeDef {
  id: string
  region: string
  x: number
  y: number
}

const NODES: NodeDef[] = [
  { id: 'NA-WEST', region: 'CASCADIA-9', x: 0.13, y: 0.24 },
  { id: 'EU-CORE', region: 'HANSA-MERIDIAN', x: 0.48, y: 0.2 },
  { id: 'AF-EQ', region: 'SAHEL-GATE', x: 0.53, y: 0.52 },
  { id: 'AS-EAST', region: 'YANGTZE-PRIME', x: 0.78, y: 0.32 },
  { id: 'OCE-1', region: 'CORAL-BASIN', x: 0.86, y: 0.7 },
  { id: 'SA-SOUTH', region: 'ANDES-DEEP', x: 0.27, y: 0.72 },
]

const ARCS: Array<[number, number]> = [
  [0, 1],
  [1, 3],
  [1, 2],
  [3, 4],
  [0, 5],
]

interface NodeLive {
  latency: number
  load: number
}

function WorldMap() {
  const t = useTokens()
  const [hover, setHover] = useState<number | null>(null)
  const [live, setLive] = useState<NodeLive[]>(() =>
    NODES.map((_, i) => {
      const r = mulberry(i + 7)
      return { latency: 8 + Math.floor(r() * 60), load: 30 + Math.floor(r() * 55) }
    }),
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setLive((prev) =>
        prev.map((n) => ({
          latency: clamp(n.latency + Math.round((Math.random() - 0.5) * 6), 4, 120),
          load: clamp(n.load + Math.round((Math.random() - 0.5) * 8), 6, 99),
        })),
      )
    }, 1600)
    return () => window.clearInterval(id)
  }, [])

  const CELL = 9
  const rows = WORLD.length
  const cols = WORLD[0].length
  const W = cols * CELL
  const H = rows * CELL

  const dots = useMemo(() => {
    const out: Array<{ x: number; y: number }> = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (WORLD[r][c] === '#') out.push({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 })
      }
    }
    return out
  }, [rows, cols])

  const px = (n: NodeDef): number => n.x * W
  const py = (n: NodeDef): number => n.y * H

  return (
    <div className="relative flex flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full"
          style={{ display: 'block' }}
        >
          <defs>
            <radialGradient id="node-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={t.orange} stopOpacity="0.55" />
              <stop offset="100%" stopColor={t.orange} stopOpacity="0" />
            </radialGradient>
          </defs>

          {dots.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={1.15} fill={t.faint} opacity={0.7} />
          ))}

          {ARCS.map(([a, b], i) => {
            const ax = px(NODES[a])
            const ay = py(NODES[a])
            const bx = px(NODES[b])
            const by = py(NODES[b])
            const mx = (ax + bx) / 2
            const my = (ay + by) / 2 - Math.abs(bx - ax) * 0.28
            return (
              <path
                key={i}
                d={`M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`}
                fill="none"
                stroke={t.blue}
                strokeWidth={0.7}
                strokeOpacity={0.5}
                strokeDasharray="2 3"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="0"
                  to="-10"
                  dur="1.4s"
                  repeatCount="indefinite"
                />
              </path>
            )
          })}

          {NODES.map((n, i) => {
            const cx = px(n)
            const cy = py(n)
            const active = hover === i
            return (
              <g
                key={n.id}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                style={{ cursor: 'pointer' }}
              >
                <circle cx={cx} cy={cy} r={14} fill="url(#node-glow)" />
                <circle cx={cx} cy={cy} r={5.5} fill="none" stroke={t.orange} strokeWidth={1}>
                  <animate attributeName="r" from="4" to="10" dur="2s" repeatCount="indefinite" />
                  <animate
                    attributeName="stroke-opacity"
                    from="0.9"
                    to="0"
                    dur="2s"
                    repeatCount="indefinite"
                  />
                </circle>
                <circle cx={cx} cy={cy} r={active ? 3 : 2.2} fill={t.orange} />
                <circle cx={cx} cy={cy} r={12} fill="transparent" />
              </g>
            )
          })}
        </svg>

        {hover !== null && (
          <div
            className="glass pointer-events-none absolute z-20 min-w-[150px] -translate-x-1/2 -translate-y-full rounded-sm border-orange/40 px-3 py-2"
            style={{ left: `${NODES[hover].x * 100}%`, top: `${NODES[hover].y * 100 - 2}%` }}
          >
            <div className="mono-label mb-1 text-[9px] text-orange">{NODES[hover].id}</div>
            <div className="font-mono text-[11px] text-text">{NODES[hover].region}</div>
            <div className="mt-1 flex gap-3 font-mono text-[10px]">
              <span className="text-muted">
                LAT <span className="text-blue">{live[hover].latency}ms</span>
              </span>
              <span className="text-muted">
                LOAD{' '}
                <span className={live[hover].load > 85 ? 'text-warn' : 'text-good'}>
                  {live[hover].load}%
                </span>
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-faint">
        <span>{NODES.length} ACTIVE NODES</span>
        <span className="text-good">◉ MESH SYNCED</span>
      </div>
    </div>
  )
}

/* ------------------------------- meters ------------------------------- */

interface MeterProps {
  name: string
  value: number
  color: string
  history: number[]
}

function Meter({ name, value, color, history }: MeterProps) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="mono-label text-[10px] text-muted">{name}</span>
        <span className="font-mono text-[15px] font-semibold tabular-nums text-text">
          {value.toFixed(0)}
          <span className="ml-0.5 text-[10px] text-faint">%</span>
        </span>
      </div>
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-1.5 w-full">
        <rect x="0" y="0" width="100" height="6" fill={color} opacity={0.12} rx="1" />
        <rect
          x="0"
          y="0"
          width={value}
          height="6"
          fill={color}
          rx="1"
          style={{ transition: 'width 0.9s cubic-bezier(0.4,0,0.2,1)' }}
        />
      </svg>
      <div className="mt-1.5 flex items-end gap-[2px]">
        {history.map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-[1px]"
            style={{
              height: `${clamp(h, 4, 100) * 0.16 + 2}px`,
              background: color,
              opacity: 0.25 + (i / history.length) * 0.55,
              transition: 'height 0.6s ease',
            }}
          />
        ))}
      </div>
    </div>
  )
}

function ResourceTile() {
  const t = useTokens()
  const [cpu, setCpu] = useState(42)
  const [mem, setMem] = useState(63)
  const [cpuHist, setCpuHist] = useState<number[]>(() => Array.from({ length: 20 }, () => 40))
  const [memHist, setMemHist] = useState<number[]>(() => Array.from({ length: 20 }, () => 60))

  useEffect(() => {
    const id = window.setInterval(() => {
      setCpu((v) => {
        const n = clamp(v + (Math.random() - 0.48) * 14, 8, 98)
        setCpuHist((h) => [...h.slice(1), n])
        return n
      })
      setMem((v) => {
        const n = clamp(v + (Math.random() - 0.5) * 6, 20, 95)
        setMemHist((h) => [...h.slice(1), n])
        return n
      })
    }, 1400)
    return () => window.clearInterval(id)
  }, [])

  return (
    <Tile label="COMPUTE / MEMORY" icon={<Cpu size={13} strokeWidth={1.6} />}>
      <div className="flex flex-1 flex-col justify-center gap-5">
        <Meter name="CPU CORES" value={cpu} color={t.orange} history={cpuHist} />
        <div className="flex items-center gap-1.5">
          <MemoryStick size={11} strokeWidth={1.6} className="text-blue" />
          <div className="flex-1">
            <Meter name="MEMORY POOL" value={mem} color={t.blue} history={memHist} />
          </div>
        </div>
      </div>
    </Tile>
  )
}

/* --------------------------- network area chart --------------------------- */

function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return ''
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] ?? p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`
  }
  return d
}

function NetworkTile() {
  const t = useTokens()
  const N = 40
  const [data, setData] = useState<number[]>(() => {
    const r = mulberry(11)
    return Array.from({ length: N }, () => 40 + r() * 40)
  })

  useEffect(() => {
    const id = window.setInterval(() => {
      setData((prev) => {
        const last = prev[prev.length - 1]
        const next = clamp(last + (Math.random() - 0.5) * 24, 12, 100)
        return [...prev.slice(1), next]
      })
    }, 900)
    return () => window.clearInterval(id)
  }, [])

  const W = 300
  const H = 100
  const pts = data.map((v, i) => ({ x: (i / (N - 1)) * W, y: H - (v / 100) * (H - 8) - 4 }))
  const line = smoothPath(pts)
  const area = `${line} L ${W} ${H} L 0 ${H} Z`

  const current = data[data.length - 1]
  const prev = data[data.length - 2] ?? current
  const throughput = (current / 100) * 48 + 2
  const delta = ((current - prev) / 100) * 48
  const gid = 'net-fill'

  return (
    <Tile
      label="NETWORK TRAFFIC"
      icon={<Radio size={13} strokeWidth={1.6} />}
      right={<span className="font-mono text-[10px] tabular-nums text-faint">INGRESS · EGRESS</span>}
    >
      <div className="mb-2 flex items-end justify-between">
        <div>
          <span className="font-mono text-[26px] font-semibold tabular-nums text-text">
            {throughput.toFixed(1)}
          </span>
          <span className="ml-1 font-mono text-[11px] text-muted">Gb/s</span>
        </div>
        <span
          className={`font-mono text-[12px] tabular-nums ${delta >= 0 ? 'text-good' : 'text-warn'}`}
        >
          {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(2)}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-full min-h-[80px] w-full"
        >
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={t.orange} stopOpacity="0.4" />
              <stop offset="100%" stopColor={t.orange} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line
              key={g}
              x1="0"
              y1={H * g}
              x2={W}
              y2={H * g}
              stroke={t.line}
              strokeWidth={0.5}
              strokeDasharray="2 4"
            />
          ))}
          <path d={area} fill={`url(#${gid})`} />
          <path d={line} fill="none" stroke={t.orange} strokeWidth={1.6} />
          <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={2.6} fill={t.orange}>
            <animate attributeName="r" from="2.6" to="5" dur="1s" repeatCount="indefinite" />
            <animate attributeName="opacity" from="1" to="0.2" dur="1s" repeatCount="indefinite" />
          </circle>
        </svg>
      </div>
    </Tile>
  )
}

/* ------------------------------- security ------------------------------- */

interface ShieldRowProps {
  label: string
  status: string
  icon: ReactNode
}

function ShieldRow({ label, status, icon }: ShieldRowProps) {
  return (
    <div className="flex items-center justify-between border-t border-line py-1.5 first:border-t-0">
      <span className="flex items-center gap-2 font-mono text-[11px] text-muted">
        <span className="text-good">{icon}</span>
        {label}
      </span>
      <span className="mono-label text-[9px] text-good">{status}</span>
    </div>
  )
}

function SecurityTile() {
  const [blocked, setBlocked] = useState(184203)
  const [rate, setRate] = useState(12)

  useEffect(() => {
    const id = window.setInterval(() => {
      const bump = Math.floor(Math.random() * 40) + 1
      setBlocked((b) => b + bump)
      setRate(bump)
    }, 2100)
    return () => window.clearInterval(id)
  }, [])

  return (
    <Tile
      label="SECURITY GRID"
      icon={<ShieldCheck size={13} strokeWidth={1.6} />}
      right={<span className="animate-blink font-mono text-[10px] text-good">● LIVE</span>}
    >
      <div className="mb-3">
        <div className="mono-label text-[9px] text-faint">THREATS BLOCKED / 24H</div>
        <div className="neon-orange font-mono text-[30px] font-semibold leading-tight tabular-nums text-text">
          {blocked.toLocaleString()}
        </div>
        <div className="font-mono text-[10px] text-warn">+{rate} intercepted just now</div>
      </div>
      <div className="mt-auto">
        <ShieldRow label="FIREWALL" status="OK" icon={<ShieldCheck size={12} strokeWidth={1.6} />} />
        <ShieldRow label="ENCRYPTION" status="AES-2099" icon={<Lock size={12} strokeWidth={1.6} />} />
        <ShieldRow label="INTRUSION" status="NONE" icon={<ScanEye size={12} strokeWidth={1.6} />} />
      </div>
    </Tile>
  )
}

/* ------------------------------ small tiles ------------------------------ */

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const W = 100
  const H = 30
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const span = max - min || 1
  const pts = data.map((v, i) => ({
    x: (i / (data.length - 1)) * W,
    y: H - ((v - min) / span) * (H - 4) - 2,
  }))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-8 w-full">
      <path d={smoothPath(pts)} fill="none" stroke={color} strokeWidth={1.4} />
    </svg>
  )
}

function RequestsTile() {
  const t = useTokens()
  const [data, setData] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 60 + Math.random() * 30),
  )
  const [val, setVal] = useState(742)

  useEffect(() => {
    const id = window.setInterval(() => {
      setVal((v) => {
        const n = clamp(v + (Math.random() - 0.5) * 120, 320, 1400)
        setData((d) => [...d.slice(1), n / 14])
        return n
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  return (
    <Tile label="REQUESTS / SEC" icon={<Zap size={13} strokeWidth={1.6} />}>
      <div className="font-mono text-[24px] font-semibold tabular-nums text-text">
        {val.toFixed(0)}
      </div>
      <div className="mt-auto">
        <Sparkline data={data} color={t.blue} />
      </div>
    </Tile>
  )
}

interface StatTileProps {
  label: string
  icon: ReactNode
  value: string
  sub: string
  accent?: string
}

function StatTile({ label, icon, value, sub, accent }: StatTileProps) {
  return (
    <Tile label={label} icon={icon}>
      <div className="flex flex-1 flex-col justify-center">
        <div
          className="font-mono text-[24px] font-semibold tabular-nums text-text"
          style={accent ? { color: accent } : undefined}
        >
          {value}
        </div>
        <div className="font-mono text-[10px] text-faint">{sub}</div>
      </div>
    </Tile>
  )
}

function UptimeTile() {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setSecs((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [])
  const base = 812 * 86400 + secs
  const d = Math.floor(base / 86400)
  const h = Math.floor((base % 86400) / 3600)
  const m = Math.floor((base % 3600) / 60)
  const s = base % 60
  return (
    <StatTile
      label="UPTIME"
      icon={<Timer size={13} strokeWidth={1.6} />}
      value={`${d}d`}
      sub={`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} · 99.999%`}
    />
  )
}

function SessionsTile() {
  const [n, setN] = useState(28418)
  useEffect(() => {
    const id = window.setInterval(() => {
      setN((v) => clamp(v + Math.round((Math.random() - 0.45) * 60), 20000, 40000))
    }, 1700)
    return () => window.clearInterval(id)
  }, [])
  return (
    <StatTile
      label="ACTIVE SESSIONS"
      icon={<Users size={13} strokeWidth={1.6} />}
      value={n.toLocaleString()}
      sub="peers across mesh"
    />
  )
}

function CoreGauge() {
  const t = useTokens()
  const [load, setLoad] = useState(58)
  useEffect(() => {
    const id = window.setInterval(() => {
      setLoad((v) => clamp(v + (Math.random() - 0.5) * 12, 12, 96))
    }, 1300)
    return () => window.clearInterval(id)
  }, [])

  const R = 34
  const CX = 50
  const CY = 50
  const START = 135
  const SWEEP = 270
  const circ = 2 * Math.PI * R
  const arcLen = (SWEEP / 360) * circ
  const dash = (load / 100) * arcLen
  const color = load > 85 ? t.warn : t.orange

  return (
    <Tile label="CORE LOAD" icon={<Gauge size={13} strokeWidth={1.6} />}>
      <div className="flex flex-1 items-center justify-center">
        <div className="relative">
          <svg viewBox="0 0 100 100" className="h-[104px] w-[104px]">
            <circle
              cx={CX}
              cy={CY}
              r={R}
              fill="none"
              stroke={t.line}
              strokeWidth={7}
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${circ}`}
              transform={`rotate(${START} ${CX} ${CY})`}
            />
            <circle
              cx={CX}
              cy={CY}
              r={R}
              fill="none"
              stroke={color}
              strokeWidth={7}
              strokeLinecap="round"
              strokeDasharray={`${dash} ${circ}`}
              transform={`rotate(${START} ${CX} ${CY})`}
              style={{ transition: 'stroke-dasharray 0.9s cubic-bezier(0.4,0,0.2,1)' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[22px] font-semibold tabular-nums text-text">
              {load.toFixed(0)}
              <span className="text-[11px] text-faint">%</span>
            </span>
            <span className="mono-label text-[8px] text-faint">NOMINAL</span>
          </div>
        </div>
      </div>
    </Tile>
  )
}

/* ------------------------------- header ------------------------------- */

function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

function Header() {
  const now = useClock()
  const title = useScramble('MISSION_CONTROL', { duration: 1200 })
  const clock = now.toISOString().slice(11, 19)
  const stardate = (2099 + now.getUTCMonth() / 12).toFixed(3)
  return (
    <div className="bento-tile mb-4 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="tracking-tightest font-sans text-3xl font-semibold text-text sm:text-4xl">
          {title}
        </h1>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
          <span>{CLUSTER_ID}</span>
          <span className="text-faint">·</span>
          <span>{REGION}</span>
          <span className="text-faint">·</span>
          <span className="tabular-nums text-blue">
            {clock} UTC / SD {stardate}
          </span>
        </div>
      </div>
      <div className="glass flex items-center gap-2 rounded-full border-good/40 px-3 py-1.5">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-good" />
        </span>
        <span className="mono-label text-[10px] text-good">SYSTEMS NOMINAL</span>
      </div>
    </div>
  )
}

/* -------------------------------- page -------------------------------- */

export default function DashboardPage() {
  const scope = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()

  useGSAP(
    () => {
      if (reduced) return
      gsap.from('.bento-tile', {
        y: 26,
        opacity: 0,
        duration: 0.6,
        stagger: 0.05,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
    },
    { scope, dependencies: [reduced] },
  )

  const gridStyle: CSSProperties = {
    display: 'grid',
    gap: '1rem',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gridAutoRows: 'minmax(150px, auto)',
  }

  return (
    <section
      ref={scope}
      className="grid-bg-fine relative mx-auto min-h-screen w-full max-w-[1400px] px-4 pb-16 pt-24 sm:px-6 sm:pt-28"
    >
      <Header />

      <div style={gridStyle}>
        <div className="col-span-4 row-span-2 lg:col-span-2">
          <Tile
            label="GLOBAL NODE MAP"
            icon={<Globe2 size={13} strokeWidth={1.6} />}
            right={<span className="font-mono text-[10px] text-faint">LAT/LONG · REALTIME</span>}
          >
            <WorldMap />
          </Tile>
        </div>

        <div className="col-span-2 row-span-2 lg:col-span-1">
          <NetworkTile />
        </div>

        <div className="col-span-2 row-span-2 lg:col-span-1">
          <SecurityTile />
        </div>

        <div className="col-span-2 lg:col-span-1">
          <ResourceTile />
        </div>

        <div className="col-span-2 lg:col-span-1">
          <CoreGauge />
        </div>

        <div className="col-span-2 lg:col-span-1">
          <RequestsTile />
        </div>

        <div className="col-span-2 lg:col-span-1">
          <UptimeTile />
        </div>

        <div className="col-span-2 lg:col-span-1">
          <SessionsTile />
        </div>

        <div className="col-span-2 lg:col-span-3">
          <StatTile
            label="THROUGHPUT LEDGER"
            icon={<Activity size={13} strokeWidth={1.6} />}
            value="1.284 EB"
            sub="processed this cycle · 0 dropped frames · quorum 7/7"
          />
        </div>
      </div>
    </section>
  )
}
