import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useTheme } from '../theme/ThemeProvider'
import { useTokens } from '../lib/tokens'
import {
  SIMPLEX_3D_GLSL,
  FBM_GLSL,
  seededRandom,
  remap,
} from '../lib/three-utils'
import { useScramble } from '../lib/useScramble'

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

const PARTICLE_COUNT = 400
const CORE_RADIUS = 1.4
const CORE_DETAIL = 28 // ico subdivision — sharp spikes, safe for perf
const CORE_AMP = 1.05 // max spike displacement
const CONTAINMENT_RADIUS = 2.85
const SHELL_MIN = 2.1
const SHELL_MAX = 4.1
const POINTER_RADIUS = 0.9 // world-space burst radius around pointer

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/* ------------------------------------------------------------------ */
/* Neural Core — displaced icosahedron with firing veins              */
/* ------------------------------------------------------------------ */

const coreVert = /* glsl */ `
${SIMPLEX_3D_GLSL}
uniform float uTime;
uniform float uAmp;
varying float vDisp;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

float spikeField(vec3 dir, float t){
  float n1 = snoise(dir * 1.7 + vec3(0.0, 0.0, t));
  float n2 = snoise(dir * 3.6 + vec3(t * 0.6, 0.0, 0.0));
  float base = (n1 * 0.7 + n2 * 0.3) * 0.5 + 0.5;   // 0..1
  float spikes = pow(base, 3.0);                     // sharpen into points
  float hi = snoise(dir * 6.2 + vec3(t * 1.25));
  spikes += pow(max(hi * 0.5 + 0.5, 0.0), 5.0) * 0.75;
  return spikes;
}

void main(){
  vec3 dir = normalize(position);
  float t = uTime * 0.4;
  float disp = spikeField(dir, t) * uAmp;
  vec3 displaced = position + normal * disp;
  vDisp = disp;
  vWorldNormal = normalize(normalMatrix * normal);
  vLocalPos = displaced;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`

const coreFrag = /* glsl */ `
${SIMPLEX_3D_GLSL}
${FBM_GLSL}
uniform float uTime;
uniform float uAmp;
uniform vec3 uHot;
uniform vec3 uMid;
uniform vec3 uTip;
uniform vec3 uOrange;
varying float vDisp;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

void main(){
  float d = clamp(vDisp / uAmp, 0.0, 1.0);

  // recessed core (deep red) -> mid -> bright orange spike tips
  vec3 col = mix(uHot, uMid, smoothstep(0.0, 0.5, d));
  col = mix(col, uTip, smoothstep(0.45, 1.0, d));

  // branching neural veins that travel over time
  float v = fbm(vLocalPos * 2.3 + vec3(0.0, 0.0, uTime * 0.7));
  float streak = smoothstep(0.5, 0.92, v * 0.5 + 0.5);
  float pulse = 0.5 + 0.5 * sin(uTime * 3.4 + v * 7.0);
  col += uTip * streak * pulse * 1.0;

  // firing hot-spots at spike tips
  col += uOrange * pow(d, 4.0) * (0.6 + 0.4 * pulse);

  // rim / fresnel toward camera
  float fres = pow(1.0 - max(dot(normalize(vWorldNormal), vec3(0.0, 0.0, 1.0)), 0.0), 2.2);
  col += uOrange * fres * 0.45;

  col *= 0.82 + d * 0.65;
  gl_FragColor = vec4(col, 1.0);
}
`

function NeuralCore({ reduced }: { reduced: boolean }) {
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const tokens = useTokens()

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: CORE_AMP },
      uHot: { value: new THREE.Color(tokens.coreHot) },
      uMid: { value: new THREE.Color(tokens.coreMid) },
      uTip: { value: new THREE.Color(tokens.coreTip) },
      uOrange: { value: new THREE.Color(tokens.orange) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // repaint on theme change
  useEffect(() => {
    if (!matRef.current) return
    const u = matRef.current.uniforms
    u.uHot.value = new THREE.Color(tokens.coreHot)
    u.uMid.value = new THREE.Color(tokens.coreMid)
    u.uTip.value = new THREE.Color(tokens.coreTip)
    u.uOrange.value = new THREE.Color(tokens.orange)
  }, [tokens])

  useFrame((_, delta) => {
    if (!matRef.current) return
    matRef.current.uniforms.uTime.value += delta * (reduced ? 0.12 : 1)
  })

  return (
    <mesh>
      <icosahedronGeometry args={[CORE_RADIUS, CORE_DETAIL]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={coreVert}
        fragmentShader={coreFrag}
      />
    </mesh>
  )
}

/* ------------------------------------------------------------------ */
/* Containment sphere — faint rotating geodesic wireframe             */
/* ------------------------------------------------------------------ */

function ContainmentSphere({ reduced }: { reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null)
  const tokens = useTokens()

  useFrame((_, delta) => {
    if (!ref.current) return
    const s = reduced ? 0.1 : 1
    ref.current.rotation.y -= delta * 0.06 * s
    ref.current.rotation.x += delta * 0.02 * s
  })

  return (
    <mesh ref={ref}>
      <icosahedronGeometry args={[CONTAINMENT_RADIUS, 2]} />
      <meshBasicMaterial
        color={tokens.wire}
        wireframe
        transparent
        opacity={0.28}
        depthWrite={false}
      />
    </mesh>
  )
}

/* ------------------------------------------------------------------ */
/* Particle field — repelling orbiting nodes with pointer burst       */
/* ------------------------------------------------------------------ */

const pointsVert = /* glsl */ `
attribute float aIsDot;
attribute float aSeed;
attribute float aGlow;
uniform float uPixelScale;
varying float vIsDot;
varying float vGlow;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float base = mix(5.5, 4.0, aIsDot);
  float size = base + aSeed * 2.5 + aGlow * 12.0;
  gl_PointSize = size * uPixelScale / max(-mv.z, 0.1);
  vIsDot = aIsDot;
  vGlow = aGlow;
}
`

const pointsFrag = /* glsl */ `
uniform vec3 uParticle;
uniform vec3 uDot;
uniform vec3 uOrange;
varying float vIsDot;
varying float vGlow;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  if (vIsDot > 0.5) {
    if (length(c) > 0.5) discard;      // orange dots are round
  }
  vec3 base = mix(uParticle, uDot, vIsDot);
  vec3 col = mix(base, uOrange, clamp(vGlow * 1.6, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(vGlow - 0.35, 0.0, 1.0) * 0.9);
  float alpha = mix(0.82, 1.0, clamp(vGlow, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`

interface ParticleState {
  pos: Float32Array
  vel: Float32Array
  glow: Float32Array
  isDot: Float32Array
  seed: Float32Array
}

function ParticleField({ reduced }: { reduced: boolean }) {
  const pointsRef = useRef<THREE.Points>(null)
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const tokens = useTokens()
  const { gl } = useThree()

  // reusable scratch objects (no per-frame allocation)
  const scratch = useMemo(
    () => ({
      plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
      hit: new THREE.Vector3(),
      local: new THREE.Vector3(),
      ray: new THREE.Raycaster(),
    }),
    [],
  )

  const state = useMemo<ParticleState>(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3)
    const vel = new Float32Array(PARTICLE_COUNT * 3)
    const glow = new Float32Array(PARTICLE_COUNT)
    const isDot = new Float32Array(PARTICLE_COUNT)
    const seed = new Float32Array(PARTICLE_COUNT)
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const r = remap(seededRandom(i * 3 + 1), 0, 1, SHELL_MIN, SHELL_MAX)
      const theta = seededRandom(i * 7 + 2) * Math.PI * 2
      const phi = Math.acos(2 * seededRandom(i * 11 + 3) - 1)
      const sx = r * Math.sin(phi) * Math.cos(theta)
      const sy = r * Math.sin(phi) * Math.sin(theta)
      const sz = r * Math.cos(phi)
      pos[i * 3] = sx
      pos[i * 3 + 1] = sy
      pos[i * 3 + 2] = sz
      // gentle initial tangential velocity around Y axis
      vel[i * 3] = -sz * 0.04
      vel[i * 3 + 1] = (seededRandom(i * 13 + 4) - 0.5) * 0.02
      vel[i * 3 + 2] = sx * 0.04
      glow[i] = 0
      isDot[i] = seededRandom(i * 17 + 5) < 0.18 ? 1 : 0 // ~18% orange dots
      seed[i] = seededRandom(i * 19 + 6)
    }
    return { pos, vel, glow, isDot, seed }
  }, [])

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(state.pos, 3))
    g.setAttribute('aGlow', new THREE.BufferAttribute(state.glow, 1))
    g.setAttribute('aIsDot', new THREE.BufferAttribute(state.isDot, 1))
    g.setAttribute('aSeed', new THREE.BufferAttribute(state.seed, 1))
    return g
  }, [state])

  const uniforms = useMemo(
    () => ({
      uPixelScale: { value: 18 },
      uParticle: { value: new THREE.Color(tokens.particle) },
      uDot: { value: new THREE.Color(tokens.dot) },
      uOrange: { value: new THREE.Color(tokens.orange) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    if (matRef.current) {
      matRef.current.uniforms.uPixelScale.value = 18 * Math.min(gl.getPixelRatio(), 2)
    }
  }, [gl])

  useEffect(() => {
    if (!matRef.current) return
    const u = matRef.current.uniforms
    u.uParticle.value = new THREE.Color(tokens.particle)
    u.uDot.value = new THREE.Color(tokens.dot)
    u.uOrange.value = new THREE.Color(tokens.orange)
  }, [tokens])

  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame((frameState, rawDelta) => {
    const pts = pointsRef.current
    if (!pts) return
    const dt = Math.min(rawDelta, 0.05) * (reduced ? 0.35 : 1)
    const { pos, vel, glow } = state

    // pointer -> world plane -> group-local space
    let hasPointer = false
    if (Math.abs(frameState.pointer.x) < 1.2 && Math.abs(frameState.pointer.y) < 1.2) {
      scratch.ray.setFromCamera(frameState.pointer, frameState.camera)
      if (scratch.ray.ray.intersectPlane(scratch.plane, scratch.hit)) {
        pts.worldToLocal(scratch.local.copy(scratch.hit))
        hasPointer = true
      }
    }
    const pr2 = POINTER_RADIUS * POINTER_RADIUS

    // O(n^2) repulsion so particles never clump
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const ix = i * 3
      let fx = 0
      let fy = 0
      let fz = 0
      const px = pos[ix]
      const py = pos[ix + 1]
      const pz = pos[ix + 2]

      for (let j = i + 1; j < PARTICLE_COUNT; j++) {
        const jx = j * 3
        const dx = px - pos[jx]
        const dy = py - pos[jx + 1]
        const dz = pz - pos[jx + 2]
        const d2 = dx * dx + dy * dy + dz * dz + 0.0001
        if (d2 > 0.55) continue // ignore distant pairs (cheap skip)
        const f = 0.0016 / d2
        const nx = dx * f
        const ny = dy * f
        const nz = dz * f
        fx += nx
        fy += ny
        fz += nz
        vel[jx] -= nx
        vel[jx + 1] -= ny
        vel[jx + 2] -= nz
      }

      // radial containment toward the shell + gentle orbit around Y
      const dist = Math.sqrt(px * px + py * py + pz * pz) + 0.0001
      const target = (SHELL_MIN + SHELL_MAX) * 0.5
      const radialErr = (dist - target) / dist
      fx += -px * radialErr * 0.02 - pz * 0.006
      fy += -py * radialErr * 0.02
      fz += -pz * radialErr * 0.02 + px * 0.006

      vel[ix] += fx
      vel[ix + 1] += fy
      vel[ix + 2] += fz

      // pointer burst -> light up + slight outward kick
      if (hasPointer) {
        const dx = px - scratch.local.x
        const dy = py - scratch.local.y
        const dz = pz - scratch.local.z
        const pd2 = dx * dx + dy * dy + dz * dz
        if (pd2 < pr2) {
          const k = 1 - pd2 / pr2
          glow[i] = Math.min(1, glow[i] + k * 0.9)
          vel[ix] += dx * k * 0.01
          vel[ix + 1] += dy * k * 0.01
          vel[ix + 2] += dz * k * 0.01
        }
      }
    }

    // integrate + damp + fade glow
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const ix = i * 3
      vel[ix] *= 0.94
      vel[ix + 1] *= 0.94
      vel[ix + 2] *= 0.94
      pos[ix] += vel[ix] * dt * 12
      pos[ix + 1] += vel[ix + 1] * dt * 12
      pos[ix + 2] += vel[ix + 2] * dt * 12
      glow[i] *= 0.955 // slow fade back to base color
    }

    const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute
    const glowAttr = pts.geometry.getAttribute('aGlow') as THREE.BufferAttribute
    posAttr.needsUpdate = true
    glowAttr.needsUpdate = true
  })

  return (
    <points ref={pointsRef} geometry={geometry}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={pointsVert}
        fragmentShader={pointsFrag}
        transparent
        depthWrite={false}
      />
    </points>
  )
}

/* ------------------------------------------------------------------ */
/* Scene group — auto rotation + mouse parallax                       */
/* ------------------------------------------------------------------ */

function CoreGroup({ reduced }: { reduced: boolean }) {
  const groupRef = useRef<THREE.Group>(null)
  const spin = useRef(0)

  useFrame((frameState, delta) => {
    const g = groupRef.current
    if (!g) return
    spin.current += delta * (reduced ? 0.02 : 0.14)
    const px = frameState.pointer.x
    const py = frameState.pointer.y
    // parallax easing toward pointer
    g.rotation.y += (spin.current + px * 0.35 - g.rotation.y) * 0.06
    g.rotation.x += (-py * 0.22 - g.rotation.x) * 0.06
  })

  return (
    <group ref={groupRef}>
      <NeuralCore reduced={reduced} />
      <ContainmentSphere reduced={reduced} />
      <ParticleField reduced={reduced} />
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Live metric hook                                                   */
/* ------------------------------------------------------------------ */

function useFluctuate(base: number, delta: number, decimals: number, ms = 1400): string {
  const [val, setVal] = useState(base)
  useEffect(() => {
    if (prefersReducedMotion()) {
      setVal(base)
      return
    }
    const id = window.setInterval(() => {
      setVal(base + (Math.random() - 0.5) * 2 * delta)
    }, ms)
    return () => window.clearInterval(id)
  }, [base, delta, ms])
  return val.toFixed(decimals)
}

/* ------------------------------------------------------------------ */
/* Metric rail item                                                   */
/* ------------------------------------------------------------------ */

interface MetricProps {
  label: string
  value: string
  unit: string
}

function Metric({ label, value, unit }: MetricProps) {
  return (
    <div className="text-right">
      <div className="mono-label mb-1.5 text-faint">{label}</div>
      <div className="font-sans text-4xl font-light tracking-tight tabular-nums text-text sm:text-5xl">
        {value}
        <span className="ml-1 font-mono text-sm font-normal text-orange">{unit}</span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

export default function NeuralNetPage() {
  const { theme } = useTheme()
  const tokens = useTokens()
  const reduced = prefersReducedMotion()

  const status = useScramble('COGNIZANT', { duration: 1600 })

  const load = useFluctuate(94.2, 0.4, 1, 1200)
  const firing = useFluctuate(402, 6, 0, 1000)
  const thoughts = useFluctuate(8.2, 0.15, 1, 1600)
  const coreTemp = useFluctuate(41.2, 0.3, 1, 1800)

  return (
    <section className="relative min-h-screen overflow-hidden bg-bg text-text">
      {/* technical grid backdrop */}
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />

      {/* interactive centerpiece canvas */}
      <div className="absolute inset-0 z-0">
        <Canvas
          key={theme}
          camera={{ position: [0, 0, 6.2], fov: 46, near: 0.1, far: 100 }}
          dpr={[1, 2]}
          gl={{ antialias: true, alpha: true }}
        >
          <CoreGroup reduced={reduced} />
        </Canvas>
      </div>

      {/* radial vignette to seat the core */}
      <div
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle at 50% 46%, transparent 30%, rgba(5,5,5,0.55) 78%)'
              : 'radial-gradient(circle at 50% 46%, transparent 34%, rgba(234,236,240,0.6) 80%)',
        }}
      />

      {/* ---------- overlay content (pointer-events-none) ---------- */}
      <div className="pointer-events-none relative z-10">
        {/* TOP-LEFT title block */}
        <div className="animate-fade-up absolute left-6 top-24 max-w-md sm:left-10 sm:top-28">
          <div className="mono-label mb-4 flex items-center gap-2 text-blue">
            <span className="animate-blink inline-block h-1.5 w-1.5 bg-orange" />
            CLUSTER // 01_SENTIENT
          </div>
          <h1 className="font-sans text-6xl font-bold leading-[0.92] tracking-tightest sm:text-7xl">
            <span className="block text-text">Sentient</span>
            <span className="neon-orange block text-orange">Core v9</span>
          </h1>
          <p className="text-balance mt-6 max-w-sm font-mono text-[13px] leading-relaxed text-muted">
            Primary neural cluster visualizing real-time thought processing and
            decision tree branching.
          </p>
          <p className="mt-4 font-mono text-xs text-muted">
            Status:{' '}
            <span className="tabular-nums text-orange">{status}</span>
          </p>
        </div>

        {/* RIGHT-RAIL metrics */}
        <div className="absolute right-6 top-28 flex flex-col items-end gap-8 sm:right-10 sm:top-32">
          <Metric label="Processing Load" value={load} unit="%" />
          <Metric label="Synaptic Firing Rate" value={firing} unit="THz" />
          <Metric label="Active Thoughts" value={thoughts} unit="M" />
        </div>

        {/* BOTTOM-LEFT tag */}
        <div className="absolute bottom-20 left-6 sm:left-10">
          <div className="glass hair inline-flex items-center gap-3 rounded-sm px-3 py-2 font-mono text-[11px] text-muted">
            <span className="animate-blink inline-block h-1.5 w-1.5 rounded-full bg-good" />
            <span className="text-good">NEURAL_STREAM</span>
            <span className="text-faint">//</span>
            <span>
              CORE_TEMP <span className="tabular-nums text-orange">{coreTemp}</span>
              <span className="text-faint">C</span>
            </span>
          </div>
        </div>
      </div>

      {/* scanline sweep for extra life */}
      <div
        className="animate-scan pointer-events-none absolute inset-x-0 top-16 z-[2] h-px"
        style={{
          background: `linear-gradient(90deg, transparent, ${tokens.orange}66, transparent)`,
        }}
      />
    </section>
  )
}
