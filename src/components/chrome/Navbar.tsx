import { NavLink, useNavigate } from 'react-router-dom'
import { Sun, Moon, ChevronRight, SquareTerminal } from 'lucide-react'
import { useTheme } from '../../theme/ThemeProvider'

const LINKS = [
  { to: '/', label: 'INTERFACE', end: true },
  { to: '/neural', label: 'NEURAL_NET', end: false },
  { to: '/protocol', label: 'PROTOCOL', end: false },
  { to: '/logs', label: 'LOGS', end: false },
]

export default function Navbar() {
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()

  return (
    <header className="fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-4">
      <nav className="glass flex w-full max-w-[1400px] items-center justify-between gap-4 rounded-none px-4 py-2.5 sm:px-5">
        {/* Brand */}
        <NavLink to="/" className="group flex items-center gap-3">
          <span className="flex items-center gap-1.5 font-mono text-orange">
            <SquareTerminal size={17} strokeWidth={2.2} />
            <span className="hidden text-[10px] tracking-[0.3em] text-faint sm:inline">►_</span>
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-mono text-[15px] font-bold tracking-tight text-text">
              MCP<span className="text-orange">.</span>2099
            </span>
            <span className="mono-label mt-0.5 !text-[8px] !tracking-[0.34em] text-faint">
              SYS_ADMIN_VIEW
            </span>
          </span>
        </NavLink>

        {/* Center nav */}
        <div className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                [
                  'group relative flex items-center gap-1 px-3 py-1.5 font-mono text-[11px] tracking-[0.18em] transition-colors',
                  isActive ? 'text-orange' : 'text-muted hover:text-text',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={[
                      'font-mono text-orange transition-all duration-200',
                      isActive
                        ? 'opacity-100'
                        : 'w-0 -translate-x-1 opacity-0 group-hover:w-2.5 group-hover:translate-x-0 group-hover:opacity-100',
                    ].join(' ')}
                  >
                    &gt;
                  </span>
                  {l.label}
                  <span
                    className={[
                      'absolute -bottom-0.5 left-3 h-px bg-orange transition-all duration-300',
                      isActive ? 'w-[calc(100%-1.5rem)]' : 'w-0',
                    ].join(' ')}
                  />
                </>
              )}
            </NavLink>
          ))}
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={toggle}
            aria-label="Toggle theme"
            title="Toggle Theme"
            className="grid h-8 w-8 place-items-center border border-line text-muted transition-colors hover:border-orange/60 hover:text-orange"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <div className="hidden items-center gap-0.5 border border-line px-2 py-[7px] font-mono text-[10px] text-faint sm:flex">
            <span>⌘</span>
            <span>K</span>
          </div>
          <button
            onClick={() => navigate('/dashboard')}
            className="group flex items-center gap-2 bg-text px-3.5 py-2 font-mono text-[11px] font-semibold tracking-[0.16em] text-bg transition-all hover:bg-orange hover:text-white"
          >
            INITIALIZE
            <ChevronRight
              size={14}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </button>
        </div>
      </nav>
    </header>
  )
}
