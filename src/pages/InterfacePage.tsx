import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ChevronRight, Cpu, Zap } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTheme } from '../theme/ThemeProvider'
import { useTokens } from '../lib/tokens'
import { SIMPLEX_3D_GLSL, seededRandom } from '../lib/three-utils'
import { useScramble } from '../lib/useScramble'

/* =============================================================
   SHARED POINTER STATE
   A single smoothed pointer vector drives globe + starfield
   parallax. Lives in a ref so the R3F render loop reads it
   without triggering React re-renders.
   ============================================================= */
interface Pointer {
  x: number
  y: number
}

const DOT_COUNT = 4800
const STAR_COUNT = 1200
const GLOBE_RADIUS = 1.72

/* -------------------------------------------------------------
   Fibonacci-sphere point generator -> Float32Array of xyz.
   Deterministic; also emits a per-point "seed" attribute so the
   shader can offset each dot's twinkle/scan phase individually.
   ------------------------------------------------------------- */
function buildSpherePoints(count: number, radius: number): {
  positions: Float32Array
  seeds: Float32Array
} {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    const x = Math.cos(theta) * r
    const z = Math.sin(theta) * r
    positions[i * 3] = x * radius
    positions[i * 3 + 1] = y * radius
    positions[i * 3 + 2] = z * radius
    seeds[i] = seededRandom(i + 1)
  }
  return { positions, seeds }
}

function buildStarfield(count: number): Float32Array {
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    // Shell between r=9 and r=16 so stars sit well behind the globe.
    const u = seededRandom(i * 2 + 11)
    const v = seededRandom(i * 2 + 37)
    const theta = u * Math.PI * 2
    const phi = Math.acos(2 * v - 1)
    const radius = 9 + seededRandom(i * 3 + 5) * 7
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
    positions[i * 3 + 2] = radius * Math.cos(phi)
  }
  return positions
}

/* =============================================================
   DATA-GLOBE — glowing dot cloud on a breathing sphere with a
   vertical interference scanline. Additive blended points.
   ============================================================= */
const globeVert = /* glsl */ `
${SIMPLEX_3D_GLSL}
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
attribute float aSeed;
varying float vSeed;
varying float vScan;
varying float vLat;

void main() {
  vSeed = aSeed;
  vec3 pos = position;
  vec3 dir = normalize(pos);

  // Breathing: whole sphere inhales/exhales on a slow sine, plus a
  // finer noise ripple travelling across the surface.
  float breathe = sin(uTime * 0.9) * 0.045;
  float ripple = snoise(dir * 2.6 + uTime * 0.22) * 0.05;
  pos += dir * (breathe + ripple);

  // Latitude in [0,1] for the sweeping scan band.
  vLat = pos.y / ${GLOBE_RADIUS.toFixed(3)};
  float scanY = sin(uTime * 0.55) ;            // -1..1 sweep
  float band = smoothstep(0.16, 0.0, abs(vLat - scanY));
  vScan = band;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float twinkle = 0.6 + 0.4 * sin(uTime * 2.2 + aSeed * 42.0);
  gl_PointSize = uSize * uPixelRatio * twinkle * (1.0 + band * 1.4) * (1.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`

const globeFrag = /* glsl */ `
precision highp float;
uniform vec3 uOrange;
uniform vec3 uBlue;
uniform vec3 uScanColor;
uniform float uTime;
varying float vSeed;
varying float vScan;
varying float vLat;

void main() {
  // Round soft dot.
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  float alpha = smoothstep(0.5, 0.05, d);
  if (alpha < 0.01) discard;

  // Orange/cyan mix decided per-dot by its seed, with a slow drift.
  float mixT = smoothstep(0.35, 0.75, vSeed + 0.12 * sin(uTime * 0.3 + vSeed * 20.0));
  vec3 col = mix(uOrange, uBlue, mixT);

  // Scanline band flares toward a hot interference color.
  col = mix(col, uScanColor, vScan * 0.9);
  float glow = 0.55 + vScan * 1.6;

  gl_FragColor = vec4(col * glow, alpha);
}
`

interface GlobeUniforms {
  [uniform: string]: THREE.IUniform
  uTime: { value: number }
  uSize: { value: number }
  uPixelRatio: { value: number }
  uOrange: { value: THREE.Color }
  uBlue: { value: THREE.Color }
  uScanColor: { value: THREE.Color }
}

function DataGlobe({ pointer }: { pointer: RefObject<Pointer> }) {
  const groupRef = useRef<THREE.Group>(null)
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const tokens = useTokens()
  const dpr = useThree((s) => s.viewport.dpr)

  const { positions, seeds } = useMemo(() => buildSpherePoints(DOT_COUNT, GLOBE_RADIUS), [])

  const uniforms = useMemo<GlobeUniforms>(
    () => ({
      uTime: { value: 0 },
      uSize: { value: 6.5 },
      uPixelRatio: { value: dpr },
      uOrange: { value: new THREE.Color(tokens.orange) },
      uBlue: { value: new THREE.Color(tokens.blue) },
      uScanColor: { value: new THREE.Color(tokens.coreTip) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Repaint colours instantly on theme toggle.
  useEffect(() => {
    if (!matRef.current) return
    const u = matRef.current.uniforms as unknown as GlobeUniforms
    u.uOrange.value.set(tokens.orange)
    u.uBlue.value.set(tokens.blue)
    u.uScanColor.value.set(tokens.coreTip)
  }, [tokens])

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime
      matRef.current.uniforms.uPixelRatio.value = dpr
    }
    if (groupRef.current) {
      const p = pointer.current ?? { x: 0, y: 0 }
      groupRef.current.rotation.y += 0.0016 // slow auto-spin
      // Ease toward pointer-driven tilt.
      const targetY = p.x * 0.5
      const targetX = -p.y * 0.32
      groupRef.current.rotation.x += (targetX - groupRef.current.rotation.x) * 0.05
      groupRef.current.position.x += (p.x * 0.25 - groupRef.current.position.x) * 0.05
      // Superimpose auto-spin onto eased pointer yaw.
      groupRef.current.rotation.y += (targetY * 0.02)
    }
  })

  return (
    <group ref={groupRef}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
        </bufferGeometry>
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          vertexShader={globeVert}
          fragmentShader={globeFrag}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Structural wireframe icosphere enclosing the dot cloud. */}
      <mesh>
        <icosahedronGeometry args={[GLOBE_RADIUS * 1.06, 2]} />
        <meshBasicMaterial
          color={tokens.wire}
          wireframe
          transparent
          opacity={0.22}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

/* =============================================================
   STARFIELD — far-back points that parallax LESS than the globe.
   ============================================================= */
function Starfield({ pointer }: { pointer: RefObject<Pointer> }) {
  const ref = useRef<THREE.Points>(null)
  const tokens = useTokens()
  const positions = useMemo(() => buildStarfield(STAR_COUNT), [])

  const matRef = useRef<THREE.PointsMaterial>(null)
  useEffect(() => {
    if (matRef.current) matRef.current.color.set(tokens.particleDim)
  }, [tokens])

  useFrame(() => {
    if (!ref.current) return
    const p = pointer.current ?? { x: 0, y: 0 }
    // Smaller factor than the globe -> depth parallax.
    ref.current.rotation.y += 0.0003
    const targetX = p.x * 0.08
    const targetY = -p.y * 0.05
    ref.current.position.x += (targetX - ref.current.position.x) * 0.03
    ref.current.position.y += (targetY - ref.current.position.y) * 0.03
  })

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={matRef}
        color={tokens.particleDim}
        size={0.028}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
      />
    </points>
  )
}

function HeroScene({ pointer }: { pointer: RefObject<Pointer> }) {
  const tokens = useTokens()
  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0, 5.1], fov: 42 }}
    >
      <color attach="background" args={[tokens.bg]} />
      <fog attach="fog" args={[tokens.fog, 8, 18]} />
      <Starfield pointer={pointer} />
      <DataGlobe pointer={pointer} />
    </Canvas>
  )
}

/* =============================================================
   LIVE META ROW — a value that ticks to feel alive.
   ============================================================= */
function useTickingNodes(): number {
  const [nodes, setNodes] = useState(74821)
  useEffect(() => {
    const id = window.setInterval(() => {
      setNodes((n) => {
        const delta = Math.floor((seededRandom(Date.now() % 100000) - 0.42) * 60)
        return Math.max(74000, Math.min(76000, n + delta))
      })
    }, 1400)
    return () => window.clearInterval(id)
  }, [])
  return nodes
}

interface MetaItemProps {
  label: string
  value: string
  accent?: 'orange' | 'blue' | 'good'
}

function MetaItem({ label, value, accent }: MetaItemProps) {
  const accentClass =
    accent === 'orange' ? 'text-orange' : accent === 'blue' ? 'text-blue' : accent === 'good' ? 'text-good' : 'text-text'
  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      <span className="mono-label text-[9px]">{label}</span>
      <span className={`font-mono text-[11px] font-medium tabular-nums ${accentClass}`}>{value}</span>
    </div>
  )
}

/* =============================================================
   PAGE
   ============================================================= */
export default function InterfacePage() {
  const navigate = useNavigate()
  const { theme } = useTheme()
  const pointer = useRef<Pointer>({ x: 0, y: 0 })
  const rootRef = useRef<HTMLDivElement>(null)
  const nodes = useTickingNodes()

  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Pointer tracking -> smoothed target written into the ref.
  useEffect(() => {
    if (reduced) return
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1
      const ny = (e.clientY / window.innerHeight) * 2 - 1
      pointer.current = { x: nx, y: ny }
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [reduced])

  const tag = useScramble('MODEL_CONTEXT_PROTOCOL // GEN-2099', { duration: 1400 })

  // GSAP entrance stagger.
  useGSAP(
    () => {
      if (reduced) return
      gsap.from('[data-anim]', {
        yPercent: 60,
        opacity: 0,
        filter: 'blur(10px)',
        duration: 1.1,
        ease: 'power4.out',
        stagger: 0.11,
        delay: 0.15,
      })
    },
    { scope: rootRef, dependencies: [reduced] },
  )

  return (
    <section
      ref={rootRef}
      className="relative flex min-h-screen w-full items-center overflow-hidden"
    >
      {/* --- 3D BACKGROUND --- */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <HeroScene pointer={pointer} />
        {/* Vignette + bottom fade so type reads cleanly over the globe. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(90% 80% at 50% 45%, transparent 40%, rgb(var(--bg) / 0.35) 72%, rgb(var(--bg) / 0.9) 100%)',
          }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-40"
          style={{ background: 'linear-gradient(to top, rgb(var(--bg)) 6%, transparent 100%)' }}
        />
        {/* Sweeping interference line over the whole hero. */}
        {!reduced && (
          <div className="absolute inset-0 overflow-hidden opacity-60">
            <div className="h-px w-full animate-scan bg-gradient-to-r from-transparent via-orange/40 to-transparent" />
          </div>
        )}
      </div>

      {/* --- FOREGROUND CONTENT --- */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-24 pt-28 sm:px-10">
        {/* Eyebrow */}
        <div data-anim className="mb-7 flex items-center gap-3">
          <span className="inline-block h-1.5 w-1.5 animate-blink bg-orange" />
          <span className="mono-label text-[10px] text-orange/80">{tag || ' '}</span>
          <span className="hidden h-px flex-1 bg-line sm:block" />
        </div>

        {/* Headline */}
        <h1
          className="max-w-4xl font-sans font-black leading-[0.86] tracking-tightest text-balance"
          style={{ fontSize: 'clamp(3rem, 9vw, 8.5rem)' }}
        >
          <span
            data-anim
            className="relative block"
            style={{
              background: 'linear-gradient(180deg, rgb(var(--text)) 30%, rgb(var(--text) / 0.72) 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            Engineering,
          </span>
          <span data-anim className="relative block">
            {/* Localized glow behind the accent line. */}
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-x-6 inset-y-0 -z-10 blur-3xl"
              style={{ background: 'radial-gradient(60% 70% at 30% 50%, rgb(var(--orange) / 0.4), transparent 70%)' }}
            />
            <span
              style={{
                background: 'linear-gradient(100deg, rgb(var(--text)) 0%, rgb(var(--orange)) 62%, rgb(var(--orange)) 100%)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              Supercharged.
            </span>
          </span>
        </h1>

        {/* Sub-headline */}
        <p
          data-anim
          className="mt-8 max-w-xl font-mono text-[13px] leading-relaxed text-muted sm:text-sm"
        >
          MCP-2099 is the sovereign runtime for autonomous engineering fleets —
          context-native tooling, sub-millisecond model routing, and a live neural
          mesh spanning{' '}
          <span className="text-blue">every node in Sol-3</span>.
        </p>

        {/* CTAs */}
        <div data-anim className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            onClick={() => navigate('/dashboard')}
            className="group relative flex items-center justify-center gap-2 overflow-hidden bg-orange px-7 py-3.5 font-mono text-[12px] font-semibold uppercase tracking-widest text-bg transition-transform duration-200 hover:-translate-y-px active:translate-y-0"
          >
            <span
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-full"
              aria-hidden
            />
            <Cpu className="h-3.5 w-3.5" strokeWidth={2.5} />
            INITIALIZE_SYSTEM
            <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" strokeWidth={2.5} />
          </button>

          <button
            onClick={() => navigate('/neural')}
            className="group flex items-center justify-center gap-2 border border-line px-7 py-3.5 font-mono text-[12px] font-semibold uppercase tracking-widest text-text transition-colors duration-200 hover:border-blue/60 hover:text-blue"
          >
            <Zap className="h-3.5 w-3.5 text-blue transition-transform duration-200 group-hover:scale-110" strokeWidth={2.5} />
            VIEW NEURAL_NET
          </button>
        </div>

        {/* Meta / live-stats row */}
        <div
          data-anim
          className="mt-14 flex max-w-3xl flex-wrap items-center gap-x-7 gap-y-3 border-t border-line pt-5"
        >
          <MetaItem label="BUILD" value="v9.2099.03" accent="orange" />
          <span className="hidden h-3 w-px bg-line sm:block" />
          <MetaItem label="UPTIME" value="99.999%" accent="good" />
          <span className="hidden h-3 w-px bg-line sm:block" />
          <MetaItem label="ACTIVE_NODES" value={nodes.toLocaleString()} accent="blue" />
          <span className="hidden h-3 w-px bg-line sm:block" />
          <MetaItem label="REGION" value="SOL-3" />
        </div>
      </div>

      {/* Corner brackets framing the hero. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
        <span className="absolute left-6 top-24 h-6 w-6 border-l border-t border-orange/40" />
        <span className="absolute right-6 top-24 h-6 w-6 border-r border-t border-orange/40" />
        <span className="absolute bottom-16 left-6 h-6 w-6 border-b border-l border-orange/40" />
        <span className="absolute bottom-16 right-6 h-6 w-6 border-b border-r border-orange/40" />
      </div>

      {/* Theme-keyed remount hint so the scene background attr flips cleanly. */}
      <span className="hidden" aria-hidden data-theme-key={theme} />
    </section>
  )
}
