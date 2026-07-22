import { useEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import {
  Lock,
  ShieldCheck,
  FileCode2,
  Handshake,
  Boxes,
  BadgeCheck,
  Copy,
  Check,
  CircleCheck,
  KeyRound,
  Cpu,
} from 'lucide-react'
import type { ReactNode, MouseEvent as ReactMouseEvent } from 'react'
import { useTokens } from '../lib/tokens'

/* ============================================================
   MCP-2099 // PROTOCOL SPECIFICATION
   Documentation layout, neon-accented framed cards. No 3D.
   ============================================================ */

type Accent = 'orange' | 'blue'

/** Dotted corner brackets drawn at each corner of a framed card. */
function CornerBrackets({ accent }: { accent: Accent }) {
  const color = accent === 'orange' ? 'border-orange/60' : 'border-blue/60'
  const base = `pointer-events-none absolute h-3 w-3 ${color} transition-all duration-500`
  return (
    <>
      <span className={`${base} left-0 top-0 border-l border-t`} />
      <span className={`${base} right-0 top-0 border-r border-t`} />
      <span className={`${base} bottom-0 left-0 border-b border-l`} />
      <span className={`${base} bottom-0 right-0 border-b border-r`} />
    </>
  )
}

interface CardProps {
  title: string
  icon: ReactNode
  accent: Accent
  span?: string
  children: ReactNode
}

/** Framed glass card with corner brackets, mono header + hover-intensified neon accent line. */
function Card({ title, icon, accent, span, children }: CardProps) {
  const accentText = accent === 'orange' ? 'text-orange' : 'text-blue'
  const accentGlow =
    accent === 'orange'
      ? 'group-hover:shadow-[0_0_60px_-12px_rgb(255,77,0,0.55)]'
      : 'group-hover:shadow-[0_0_60px_-12px_rgb(0,243,255,0.5)]'
  const lineFrom =
    accent === 'orange' ? 'from-orange/70 via-orange/20' : 'from-blue/70 via-blue/20'

  return (
    <article
      data-card
      className={`group glass bracketed relative flex flex-col overflow-hidden p-6 transition-transform duration-500 ${accentGlow} ${
        span ?? ''
      }`}
    >
      <CornerBrackets accent={accent} />
      {/* accent top line — brightens on hover */}
      <span
        className={`pointer-events-none absolute left-0 top-0 h-px w-full bg-gradient-to-r ${lineFrom} to-transparent opacity-50 transition-opacity duration-500 group-hover:opacity-100`}
      />
      <header className="mb-5 flex items-center gap-2.5">
        <span className={`${accentText} transition-transform duration-500 group-hover:scale-110`}>
          {icon}
        </span>
        <h2 className="mono-label !text-[11px] !text-text">{title}</h2>
        <span
          className={`ml-auto h-1 w-1 animate-blink rounded-full ${
            accent === 'orange' ? 'bg-orange' : 'bg-blue'
          }`}
        />
      </header>
      {children}
    </article>
  )
}

/* ---------- ENCRYPTION LAYER ---------- */

const SPEC_ROWS: ReadonlyArray<{ k: string; v: string; note?: string }> = [
  { k: 'Algorithm', v: 'XChaCha20-Poly1305' },
  { k: 'Key Exchange', v: 'ML-KEM-1024', note: 'quantum-resistant' },
  { k: 'Key Size', v: '256-bit' },
  { k: 'Rotation', v: '24h / per-session' },
]

function EncryptionCard() {
  return (
    <Card title="ENCRYPTION_LAYER" icon={<Lock size={15} />} accent="orange">
      <p className="mb-5 text-[13px] leading-relaxed text-muted">
        End-to-end authenticated encryption on every agent link. Post-quantum key
        establishment wrapped over a streaming AEAD cipher — forward-secret,
        nonce-misuse resistant.
      </p>
      <div className="hair overflow-hidden rounded-sm border">
        <table className="w-full border-collapse font-mono text-[12px]">
          <tbody>
            {SPEC_ROWS.map((r) => (
              <tr key={r.k} className="hair border-b last:border-b-0">
                <td className="w-[42%] bg-panel/40 px-3 py-2 text-muted">{r.k}</td>
                <td className="px-3 py-2 text-text">
                  {r.v}
                  {r.note && <span className="ml-2 text-blue/80">// {r.note}</span>}
                </td>
              </tr>
            ))}
            <tr>
              <td className="w-[42%] bg-panel/40 px-3 py-2 text-muted">Status</td>
              <td className="px-3 py-2">
                <span className="inline-flex items-center gap-2 text-good">
                  <span className="h-2 w-2 animate-blink rounded-full bg-good shadow-[0_0_8px_currentColor]" />
                  ACTIVE
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center gap-2 text-faint">
        <ShieldCheck size={13} className="text-orange/70" />
        <span className="mono-label !text-[9px]">HANDSHAKE_INTEGRITY · SEALED</span>
      </div>
    </Card>
  )
}

/* ---------- SMART CONTRACT ---------- */

const CONTRACT_ADDR = '0x9F2c00Ae1F4b7DcAf99b2C0e51aB3fE7092C4A11'
const INTERFACE_SNIPPET =
  'interface IMCP2099 { function register(bytes32 agentId) external; }'

/** Solidity-ish snippet rendered with light token coloring. */
function ContractCode() {
  const kw = 'text-orange'
  const ty = 'text-blue'
  const cm = 'text-faint'
  const fn = 'text-text'
  return (
    <pre className="overflow-x-auto rounded-sm border border-line bg-[#040404] p-4 font-mono text-[11.5px] leading-[1.7] text-muted">
      <code>
        <span className={cm}>// SPDX-License-Identifier: MCP-2099</span>
        {'\n'}
        <span className={kw}>interface</span> <span className={ty}>IMCP2099</span> {'{'}
        {'\n'}
        {'  '}
        <span className={kw}>function</span> <span className={fn}>register</span>(
        <span className={ty}>bytes32</span> agentId) <span className={kw}>external</span>;
        {'\n'}
        {'  '}
        <span className={kw}>function</span> <span className={fn}>attest</span>(
        <span className={ty}>bytes</span> calldata proof) <span className={kw}>external</span>{' '}
        <span className={kw}>returns</span> (<span className={ty}>bool</span>);
        {'\n'}
        {'  '}
        <span className={kw}>function</span> <span className={fn}>invoke</span>(
        <span className={ty}>bytes32</span> session, <span className={ty}>bytes</span> calldata
        {'\n'}
        {'    '}payload) <span className={kw}>external</span> <span className={kw}>payable</span>;
        {'\n'}
        {'  '}
        <span className={kw}>event</span> <span className={fn}>SessionSealed</span>(
        <span className={ty}>bytes32</span> <span className={kw}>indexed</span> id);
        {'\n'}
        {'}'}
      </code>
    </pre>
  )
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const onCopy = () => {
    const done = () => {
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(done)
    } else {
      done()
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={`Copy ${label}`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-panel/60 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted transition-colors hover:border-blue/50 hover:text-blue"
    >
      {copied ? <Check size={12} className="text-good" /> : <Copy size={12} />}
      {copied ? 'COPIED' : 'COPY'}
    </button>
  )
}

function ContractCard() {
  return (
    <Card title="SMART_CONTRACT" icon={<FileCode2 size={15} />} accent="blue" span="lg:col-span-2">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="hair flex min-w-0 flex-1 items-center gap-3 rounded-sm border bg-panel/40 px-3 py-2">
          <span className="mono-label !text-[9px] shrink-0 text-blue/80">ADDR</span>
          <code className="truncate font-mono text-[12px] text-text">{CONTRACT_ADDR}</code>
        </div>
        <CopyButton value={CONTRACT_ADDR} label="contract address" />
        <div className="hair flex items-center gap-2 rounded-sm border bg-panel/40 px-3 py-2">
          <Cpu size={13} className="text-blue/70" />
          <span className="font-mono text-[11px] text-muted">MCP-Chain · EVM</span>
        </div>
      </div>
      <ContractCode />
      <div className="mt-3 flex items-center justify-between">
        <span className="mono-label !text-[9px]">BYTECODE_VERIFIED · v9.2099</span>
        <CopyButton value={INTERFACE_SNIPPET} label="interface" />
      </div>
    </Card>
  )
}

/* ---------- HANDSHAKE SEQUENCE ---------- */

const HANDSHAKE: ReadonlyArray<{ step: string; detail: string }> = [
  { step: 'CLIENT_HELLO', detail: 'Advertise cipher suites + agent identity claim' },
  { step: 'KEY_EXCHANGE', detail: 'ML-KEM-1024 encapsulation, derive session secret' },
  { step: 'ATTESTATION', detail: 'Remote attestation proof verified on-chain' },
  { step: 'SESSION_ESTABLISHED', detail: 'AEAD channel sealed — traffic flows' },
]

function HandshakeCard() {
  return (
    <Card title="HANDSHAKE_SEQUENCE" icon={<Handshake size={15} />} accent="orange">
      <ol className="relative flex flex-col gap-5">
        {HANDSHAKE.map((h, i) => {
          const last = i === HANDSHAKE.length - 1
          return (
            <li key={h.step} className="relative flex gap-4 pl-1">
              {!last && (
                <span className="absolute left-[13px] top-7 h-[calc(100%+4px)] w-px bg-gradient-to-b from-orange/50 to-line" />
              )}
              <span
                className={`relative z-10 flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border font-mono text-[11px] ${
                  last
                    ? 'border-good/60 bg-good/10 text-good'
                    : 'border-orange/50 bg-orange/10 text-orange'
                }`}
              >
                {last ? <Check size={13} /> : i + 1}
              </span>
              <div className="pt-0.5">
                <div className="flex items-center gap-2 font-mono text-[12px] text-text">
                  {h.step}
                  {last && <CircleCheck size={13} className="text-good" />}
                </div>
                <p className="mt-0.5 text-[12px] leading-snug text-muted">{h.detail}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

/* ---------- DATA PACKET ---------- */

interface Field {
  name: string
  bytes: string
  span: number
  accent: Accent | 'muted'
}

const PACKET: ReadonlyArray<Field> = [
  { name: 'HEADER', bytes: '0x00–0x07', span: 2, accent: 'blue' },
  { name: 'NONCE', bytes: '0x08–0x1B', span: 3, accent: 'orange' },
  { name: 'PAYLOAD', bytes: '0x1C–0x7B', span: 6, accent: 'muted' },
  { name: 'MAC', bytes: '0x7C–0x8B', span: 2, accent: 'blue' },
]

function PacketCard() {
  const fill: Record<Field['accent'], string> = {
    orange: 'border-orange/50 bg-orange/10 text-orange',
    blue: 'border-blue/50 bg-blue/10 text-blue',
    muted: 'border-line bg-panel/50 text-muted',
  }
  return (
    <Card title="DATA_PACKET" icon={<Boxes size={15} />} accent="blue" span="lg:col-span-2">
      <p className="mb-4 text-[13px] leading-relaxed text-muted">
        Fixed-frame wire format. Each session frame carries an authenticated header,
        a fresh 20-byte nonce, the encrypted payload, and a Poly1305 tag.
      </p>
      {/* byte-layout segments */}
      <div className="mb-3 flex w-full overflow-hidden rounded-sm">
        {PACKET.map((f) => (
          <div
            key={f.name}
            style={{ flexGrow: f.span }}
            className={`flex flex-col items-center justify-center gap-1 border px-1 py-3 font-mono transition-colors first:rounded-l-sm last:rounded-r-sm ${fill[f.accent]}`}
          >
            <span className="text-[11px] font-medium tracking-wide">{f.name}</span>
            <span className="text-[9px] opacity-70">{f.bytes}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between font-mono text-[10px] text-faint">
        <span>OFFSET 0x00</span>
        <span className="mono-label !text-[9px]">140 BYTES · BIG-ENDIAN</span>
        <span>0x8B</span>
      </div>
    </Card>
  )
}

/* ---------- COMPLIANCE / ATTESTATION ---------- */

const BADGES: ReadonlyArray<{ label: string; sub: string; icon: ReactNode }> = [
  { label: 'SOC2 TYPE II', sub: 'AUDITED', icon: <BadgeCheck size={15} /> },
  { label: 'QUANTUM-SAFE', sub: 'ML-KEM', icon: <KeyRound size={15} /> },
  { label: 'ZERO-TRUST', sub: 'PER-CALL', icon: <ShieldCheck size={15} /> },
]

function ComplianceCard() {
  return (
    <Card title="ATTESTATION" icon={<BadgeCheck size={15} />} accent="orange">
      <p className="mb-5 text-[13px] leading-relaxed text-muted">
        Continuously attested. Every agent invocation is independently verifiable
        against the compliance ledger.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {BADGES.map((b) => (
          <div
            key={b.label}
            className="hair group/badge flex flex-col items-center gap-2 rounded-sm border bg-panel/40 px-3 py-4 text-center transition-colors hover:border-orange/50"
          >
            <span className="text-orange transition-transform duration-300 group-hover/badge:scale-110">
              {b.icon}
            </span>
            <span className="font-mono text-[11px] text-text">{b.label}</span>
            <span className="mono-label !text-[8px]">{b.sub}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

/* ============================================================
   PAGE
   ============================================================ */

export default function ProtocolPage() {
  // Read tokens so the page participates in theme changes (repaints on toggle).
  useTokens()
  const scope = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const reduce =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      gsap.from('[data-head]', {
        opacity: 0,
        y: reduce ? 0 : 18,
        duration: 0.7,
        ease: 'power3.out',
      })

      gsap.from('[data-card]', {
        opacity: 0,
        y: reduce ? 0 : 34,
        duration: 0.7,
        ease: 'power3.out',
        stagger: 0.09,
        delay: 0.15,
      })
    },
    { scope },
  )

  // Card hover raise — pointer-driven; brightening handled via CSS group-hover.
  const onEnter = (e: ReactMouseEvent<HTMLElement>) => {
    const card = (e.target as HTMLElement).closest('[data-card]')
    if (card) gsap.to(card, { y: -6, duration: 0.35, ease: 'power2.out' })
  }
  const onLeave = (e: ReactMouseEvent<HTMLElement>) => {
    const card = (e.target as HTMLElement).closest('[data-card]')
    if (card) gsap.to(card, { y: 0, duration: 0.4, ease: 'power2.out' })
  }

  return (
    <section
      ref={scope}
      className="relative min-h-screen px-5 pb-20 pt-28 sm:px-8"
      onMouseOver={onEnter}
      onMouseOut={onLeave}
    >
      <div className="grid-bg-fine pointer-events-none absolute inset-0 opacity-40" />

      <div className="relative mx-auto max-w-6xl">
        {/* HEADER */}
        <header data-head className="mb-12 border-b border-line pb-8">
          <div className="mb-3 flex items-center gap-3">
            <span className="mono-label text-blue">// SPECIFICATION_v9.2099</span>
            <span className="h-px flex-1 bg-line" />
            <span className="mono-label !text-[9px] flex items-center gap-1.5 text-good">
              <span className="h-1.5 w-1.5 animate-blink rounded-full bg-good" />
              LIVE
            </span>
          </div>
          <h1 className="tracking-tightest text-5xl font-semibold text-text sm:text-7xl">
            PROTO<span className="neon-orange">COL</span>
          </h1>
          <p className="mt-4 max-w-2xl text-balance text-[15px] leading-relaxed text-muted">
            The MCP-2099 secure agent protocol — a quantum-resistant, zero-trust
            transport binding cryptographic identity, on-chain attestation, and
            sealed session channels into a single verifiable handshake.
          </p>
        </header>

        {/* CARD GRID */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <EncryptionCard />
          <ContractCard />
          <HandshakeCard />
          <PacketCard />
          <ComplianceCard />
        </div>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 font-mono text-[10px] text-faint">
          <span>MCP-2099 · PROTOCOL SPECIFICATION</span>
          <span className="mono-label !text-[9px]">DOC_HASH 0x7f·a2·9c·e1 · IMMUTABLE</span>
        </footer>
      </div>
    </section>
  )
}
