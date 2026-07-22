import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useTokens } from '../../lib/tokens'
import { useScramble } from '../../lib/useScramble'

/* ------------------------------------------------------------------ *
 * MCP-2099 // CINEMATIC KERNEL LOADER
 * Full-screen boot overlay: Digital Void backdrop + holographic rings
 * + decoding status line, climbing % and boot log. Fades+blurs out and
 * calls onComplete exactly once.
 * ------------------------------------------------------------------ */

const BOOT_MS = 2400
const FADE_MS = 700

const PHASES = [
  { at: 0, label: 'INITIALIZING_KERNEL', log: 'kernel.map -> paging enabled // ok' },
  { at: 22, label: 'LOADING_ASSETS', log: 'mount /dev/holo0 -> 4096 shards // ok' },
  { at: 46, label: 'CALIBRATING_SHADERS', log: 'glsl.jit -> warp 32x compiled // ok' },
  { at: 72, label: 'LINKING_NODES', log: 'mesh.link -> 12 nodes handshaked // ok' },
  { at: 100, label: 'SYSTEM_READY', log: 'watchdog -> heartbeat nominal // ok' },
] as const

function phaseIndexFor(pct: number): number {
  let idx = 0
  for (let i = 0; i < PHASES.length; i++) {
    if (pct >= PHASES[i].at) idx = i
  }
  return idx
}

/* ------------------------------------------------------------------ *
 * WEBGL — Digital Void background (radial ripples + scanlines)
 * ------------------------------------------------------------------ */

const BG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const BG_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec3 uBg;
  uniform vec3 uOrange;
  uniform vec3 uBlue;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    p.x *= 1.7;
    float d = length(p);

    // Slowly expanding concentric rings, very low contrast.
    float rings = sin(d * 46.0 - uTime * 1.6);
    rings = rings * 0.5 + 0.5;
    float ripple = pow(rings, 7.0) * smoothstep(0.95, 0.05, d) * 0.055;

    // Faint horizontal scanlines.
    float scan = sin(vUv.y * 1100.0) * 0.5 + 0.5;
    scan = pow(scan, 3.0) * 0.018;

    vec3 tint = mix(uOrange, uBlue, 0.35 + 0.2 * sin(uTime * 0.4));
    vec3 col = uBg + tint * ripple + vec3(scan);

    // Central bloom + vignette.
    col += uOrange * smoothstep(0.42, 0.0, d) * 0.03;
    col *= smoothstep(1.15, 0.15, d);

    gl_FragColor = vec4(col, 1.0);
  }
`

function VoidBackground() {
  const tokens = useTokens()
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBg: { value: new THREE.Color(tokens.bg) },
      uOrange: { value: new THREE.Color(tokens.orange) },
      uBlue: { value: new THREE.Color(tokens.blue) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    uniforms.uBg.value.set(tokens.bg)
    uniforms.uOrange.value.set(tokens.orange)
    uniforms.uBlue.value.set(tokens.blue)
  }, [tokens, uniforms])

  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh position={[0, 0, -5]}>
      <planeGeometry args={[42, 42]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={BG_VERT}
        fragmentShader={BG_FRAG}
        depthWrite={false}
      />
    </mesh>
  )
}

/* ------------------------------------------------------------------ *
 * WEBGL — Holographic instrument ring
 * ------------------------------------------------------------------ */

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const RING_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uTicks;
  uniform vec3 uOrange;
  uniform vec3 uBlue;
  varying vec2 vUv;

  void main() {
    // vUv.x -> around the circumference, vUv.y -> around the tube.
    float tube = 1.0 - abs(vUv.y - 0.5) * 2.0;
    tube = smoothstep(0.0, 0.85, tube);

    // Scanline bands sweeping around the ring.
    float bands = sin(vUv.x * 90.0 - uTime * uSpeed * 6.0);
    bands = smoothstep(0.35, 1.0, bands);

    // Data-artifact tick marks / dashed instrument segments.
    float ticks = step(0.78, fract(vUv.x * uTicks));

    // Emissive breathing.
    float breathe = 0.55 + 0.45 * sin(uTime * 2.2);

    // Neon orange primary with subtle cyan drift.
    vec3 col = mix(uOrange, uBlue, 0.12 + 0.14 * sin(uTime * 0.8 + vUv.x * 6.2831));

    float intensity = (0.28 + bands * 0.55 + ticks * 0.8) * tube * breathe;
    gl_FragColor = vec4(col * intensity, intensity);
  }
`

interface RingProps {
  radius: number
  tube: number
  ticks: number
  speed: number
  spin: number
  tilt: number
}

function HoloRing({ radius, tube, ticks, speed, spin, tilt }: RingProps) {
  const tokens = useTokens()
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uTicks: { value: ticks },
      uOrange: { value: new THREE.Color(tokens.orange) },
      uBlue: { value: new THREE.Color(tokens.blue) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    uniforms.uOrange.value.set(tokens.orange)
    uniforms.uBlue.value.set(tokens.blue)
  }, [tokens, uniforms])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (matRef.current) matRef.current.uniforms.uTime.value = t
    if (meshRef.current) meshRef.current.rotation.z = t * spin
  })

  return (
    <mesh ref={meshRef} rotation={[tilt, 0, 0]}>
      <torusGeometry args={[radius, tube, 10, 260]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={RING_VERT}
        fragmentShader={RING_FRAG}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

function LoaderScene() {
  return (
    <>
      <VoidBackground />
      <HoloRing radius={1.55} tube={0.05} ticks={54} speed={1} spin={0.4} tilt={0.35} />
      <HoloRing radius={2.05} tube={0.02} ticks={90} speed={-0.7} spin={-0.28} tilt={-0.2} />
    </>
  )
}

/* ------------------------------------------------------------------ *
 * COMPONENT
 * ------------------------------------------------------------------ */

export default function CinematicLoader({ onComplete }: { onComplete: () => void }) {
  const tokens = useTokens()
  const rootRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(false)
  const [progress, setProgress] = useState(0)
  const [logs, setLogs] = useState<string[]>([PHASES[0].log])
  const loggedRef = useRef<number>(0)

  const reduced = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  const phaseIdx = phaseIndexFor(progress)
  const phase = PHASES[phaseIdx]

  const statusText = useScramble(phase.label, {
    active: true,
    duration: 640,
    tick: 30,
  })

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    onComplete()
  }, [onComplete])

  // Safety net: guarantee boot completes even if requestAnimationFrame is
  // throttled to a halt (e.g. the tab/pane is backgrounded, which pauses rAF
  // and would otherwise freeze the progress ramp). finish() is idempotent, so
  // this never double-fires when the normal rAF path completes first.
  useEffect(() => {
    const id = window.setTimeout(finish, BOOT_MS + FADE_MS + 700)
    return () => window.clearTimeout(id)
  }, [finish])

  // Drive the boot progress (0 -> 100) with rAF and easing.
  useEffect(() => {
    if (reduced) {
      setProgress(100)
      setLogs(PHASES.map((p) => p.log))
      return
    }
    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / BOOT_MS)
      // easeInOutCubic — slow ramp, accelerate, settle.
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      setProgress(Math.round(eased * 100))
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [reduced])

  // Append boot-log lines as phase thresholds are crossed.
  useEffect(() => {
    if (phaseIdx > loggedRef.current) {
      loggedRef.current = phaseIdx
      setLogs((prev) => [...prev, PHASES[phaseIdx].log])
    }
  }, [phaseIdx])

  // When ready, fade + blur the whole overlay, then complete exactly once.
  useGSAP(
    () => {
      if (progress < 100) return
      const node = rootRef.current
      if (reduced || !node) {
        const id = window.setTimeout(finish, reduced ? 260 : 0)
        return () => window.clearTimeout(id)
      }
      const tl = gsap.timeline({ delay: 0.35 })
      tl.to(node, {
        opacity: 0,
        filter: 'blur(14px)',
        duration: FADE_MS / 1000,
        ease: 'power2.inOut',
        onComplete: finish,
      })
      return () => {
        tl.kill()
      }
    },
    { dependencies: [progress, reduced], scope: rootRef },
  )

  const pctLabel = String(progress).padStart(3, '0')

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 overflow-hidden bg-bg"
      style={{ willChange: 'opacity, filter' }}
      role="progressbar"
      aria-label="System boot"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* WebGL layer */}
      <div className="pointer-events-none absolute inset-0">
        <Canvas
          gl={{ antialias: true, alpha: false }}
          dpr={[1, 2]}
          camera={{ position: [0, 0, 6], fov: 46 }}
          style={{ width: '100%', height: '100%' }}
        >
          <color attach="background" args={[tokens.bg]} />
          <LoaderScene />
        </Canvas>
      </div>

      {/* Scan sweep + technical grid */}
      <div className="grid-bg-fine pointer-events-none absolute inset-0 opacity-40" />
      <div className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-px bg-orange/40" />

      {/* HTML overlay */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-6">
        {/* Corner registration marks */}
        <div className="mono-label absolute left-5 top-5 text-[10px] text-faint">
          MCP.2099 // KERNEL v9.0
        </div>
        <div className="mono-label absolute right-5 top-5 text-[10px] text-faint">
          NODE ID // 0x2099-AF3C
        </div>

        {/* Decoding status line */}
        <div className="mb-5 flex items-center gap-3">
          <span className="h-1.5 w-1.5 animate-blink rounded-full bg-orange" />
          <span className="font-mono text-[13px] tracking-[0.32em] text-orange neon-orange">
            {statusText}
          </span>
        </div>

        {/* Large climbing percentage */}
        <div className="flex items-baseline gap-2 font-mono tracking-tightest">
          <span className="text-7xl font-light tabular-nums text-text sm:text-8xl">
            {pctLabel}
          </span>
          <span className="text-2xl text-muted">%</span>
        </div>

        {/* Thin progress bar */}
        <div className="mt-6 h-px w-[min(420px,72vw)] bg-line">
          <div
            className="h-full bg-orange"
            style={{
              width: `${progress}%`,
              boxShadow: `0 0 8px ${tokens.orange}`,
              transition: 'width 90ms linear',
            }}
          />
        </div>

        {/* Boot log */}
        <div className="mt-8 h-24 w-[min(420px,72vw)] space-y-1 overflow-hidden font-mono text-[10px] leading-relaxed text-faint">
          {logs.map((line, i) => (
            <div
              key={i}
              className="animate-fade-up flex gap-2"
              style={{ opacity: i === logs.length - 1 ? 1 : 0.55 }}
            >
              <span className="text-blue/70">›</span>
              <span className="text-muted">{line}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Footer telemetry */}
      <div className="mono-label pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-6 text-[10px] text-faint">
        <span>SECURE_BOOT // VERIFIED</span>
        <span className="text-orange/70">■</span>
        <span>SHARD 4096/4096</span>
        <span className="text-orange/70">■</span>
        <span>LAT 4.2ms</span>
      </div>
    </div>
  )
}
