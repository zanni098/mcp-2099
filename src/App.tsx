import { useState } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Navbar from './components/chrome/Navbar'
import Footer from './components/chrome/Footer'
import CinematicLoader from './components/loader/CinematicLoader'
import InterfacePage from './pages/InterfacePage'
import NeuralNetPage from './pages/NeuralNetPage'
import ProtocolPage from './pages/ProtocolPage'
import LogsPage from './pages/LogsPage'
import DashboardPage from './pages/DashboardPage'

export default function App() {
  const [booted, setBooted] = useState(false)
  const location = useLocation()

  return (
    <>
      {/* Global technical grid + vignette backdrop */}
      <div className="pointer-events-none fixed inset-0 -z-10 grid-bg" aria-hidden />
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        aria-hidden
        style={{
          background:
            'radial-gradient(120% 120% at 50% -10%, transparent 55%, rgb(var(--bg)) 100%)',
        }}
      />

      {!booted && <CinematicLoader onComplete={() => setBooted(true)} />}

      {booted && (
        <>
          <Navbar />
          <main className="relative min-h-screen">
            <div key={location.pathname} className="route-enter">
              <Routes location={location}>
                <Route path="/" element={<InterfacePage />} />
                <Route path="/neural" element={<NeuralNetPage />} />
                <Route path="/protocol" element={<ProtocolPage />} />
                <Route path="/logs" element={<LogsPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="*" element={<InterfacePage />} />
              </Routes>
            </div>
          </main>
          <Footer />
        </>
      )}
    </>
  )
}
