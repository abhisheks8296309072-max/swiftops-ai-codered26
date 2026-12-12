import React from 'react'

interface ContactFooterProps {
  onNavigateSection: (sectionId: string) => void
}

export const ContactFooter: React.FC<ContactFooterProps> = ({
  onNavigateSection,
}) => {
  return (
    <footer
      id="contact"
      className="relative z-10 border-t border-white/10 bg-[#070B14]/70 px-6 py-16 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 md:flex-row md:items-end">
        <div>
          <div className="text-sm font-extrabold tracking-[0.22em] text-white">
            SWIFTOPS AI
          </div>
          <p className="mt-3 max-w-md text-sm text-slate-400">
            Adaptive quick-commerce dispatch for the Yelahanka–Doddaballapur corridor, North Bengaluru.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:items-end">
          <a
            href="mailto:integrations@swiftops.ai"
            className="font-mono text-sm font-medium text-white transition hover:text-[#FF5722]"
          >
            integrations@swiftops.ai
          </a>
          <div className="flex items-center gap-6 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigateSection('technology')}
              className="transition hover:text-white"
            >
              Technology
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('services')}
              className="transition hover:text-white"
            >
              Services
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('hero')}
              className="transition hover:text-white"
            >
              Back to Top ↑
            </button>
          </div>
        </div>
      </div>
    </footer>
  )
}
