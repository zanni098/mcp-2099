import { useEffect, useState } from 'react'

function useUptime() {
  const [t, setT] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setT((v) => v + 1), 1000)
    return () => window.clearInterval(id)
  }, [])
  const h = String(Math.floor(t / 3600)).padStart(2, '0')
  const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0')
  const s = String(t % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}

export default function Footer() {
  const uptime = useUptime()
  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-bg/70 px-5 py-2 font-mono text-[10px] tracking-[0.18em] text-faint backdrop-blur-sm">
      <div className="flex items-center gap-2">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange opacity-70" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-orange" />
        </span>
        <span className="text-muted">LIVE_SIMULATION</span>
      </div>

      <div className="hidden items-center gap-6 md:flex">
        <span>SESSION {uptime}</span>
        <span className="text-line">|</span>
        <span>LAT 12ms</span>
        <span className="text-line">|</span>
        <span>NODE_CLUSTER::07</span>
      </div>

      <div className="flex items-center gap-2">
        <span>MODE_INTERACTION:</span>
        <span className="text-good">ENABLED</span>
      </div>
    </footer>
  )
}
