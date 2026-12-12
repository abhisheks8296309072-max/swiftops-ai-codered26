import React, { useState } from 'react'
import { Menu, X } from 'lucide-react'

interface NavbarProps {
  onNavigateSection: (sectionId: string) => void
}

const DRAWER_LINKS: Array<{ label: string; targetId: string }> = [
  { label: 'About SwiftOps AI', targetId: 'about-swiftops' },
  { label: 'Yelahanka–Doddaballapur Corridor', targetId: 'corridor-operations' },
  { label: 'Rider Welfare', targetId: 'rider-welfare' },
]

export const Navbar: React.FC<NavbarProps> = ({ onNavigateSection }) => {
  const [drawerOpen, setDrawerOpen] = useState(false)

  const handleLinkClick = (sectionId: string) => {
    setDrawerOpen(false)
    onNavigateSection(sectionId)
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#070B14]/70 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        {/* Left: Bold geometric wordmark */}
        <button
          type="button"
          onClick={() => handleLinkClick('hero')}
          className="text-left text-base font-extrabold tracking-[0.22em] text-white transition duration-300 hover:text-cyan-300 hover:drop-shadow-[0_0_12px_rgba(0,240,255,0.45)]"
        >
          SWIFTOPS AI
        </button>

        {/* Right: Working Navigation Links + Menu Toggle */}
        <div className="flex items-center gap-6 sm:gap-8">
          <nav className="flex items-center gap-5 text-sm font-medium text-slate-300 sm:gap-8">
            <button
              type="button"
              onClick={() => handleLinkClick('technology')}
              className="transition duration-300 hover:text-white hover:drop-shadow-[0_0_10px_rgba(0,240,255,0.45)]"
            >
              Technology
            </button>
            <button
              type="button"
              onClick={() => handleLinkClick('services')}
              className="transition duration-300 hover:text-white hover:drop-shadow-[0_0_10px_rgba(0,240,255,0.45)]"
            >
              Services
            </button>
            <button
              type="button"
              onClick={() => handleLinkClick('contact')}
              className="transition duration-300 hover:text-white hover:drop-shadow-[0_0_10px_rgba(0,240,255,0.45)]"
            >
              Contact
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={drawerOpen}
            className="flex h-9 w-9 items-center justify-center border border-white/10 bg-[#070B14]/75 text-white backdrop-blur-md transition duration-300 hover:border-cyan-400/50 hover:shadow-[0_0_14px_rgba(0,240,255,0.22)]"
          >
            {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Full-width dark dropdown drawer directly beneath the header */}
      {drawerOpen && (
        <div className="w-full border-t border-white/10 bg-[#070B14]/85 px-6 py-6 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:gap-10">
              {DRAWER_LINKS.map((item) => (
                <button
                  key={item.targetId}
                  type="button"
                  onClick={() => handleLinkClick(item.targetId)}
                  className="text-left text-sm font-medium text-slate-300 transition hover:text-[#FF5722]"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-xs text-slate-500">
              Yelahanka–Doddaballapur • SH-9
            </span>
          </div>
        </div>
      )}
    </header>
  )
}
