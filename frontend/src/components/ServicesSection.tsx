import React from 'react'
import { motion } from 'framer-motion'

const SERVICE_PILLARS: Array<{
  id: string
  index: string
  title: string
  summary: string
}> = [
  {
    id: 'about-swiftops',
    index: '01',
    title: 'About SwiftOps AI',
    summary:
      'A unified dispatch layer balancing hyperlocal SLA speed with rider safety, replacing blind nearest-rider heuristics with joint fatigue and route optimization.',
  },
  {
    id: 'corridor-operations',
    index: '02',
    title: 'Yelahanka–Doddaballapur Corridor',
    summary:
      'Engineered for long arterial stretches along SH-9 connecting Yelahanka New Town, Singanayakanahalli, Rajanukunte, and Doddaballapur dark stores.',
  },
  {
    id: 'rider-welfare',
    index: '03',
    title: 'Rider Welfare',
    summary:
      'Hard fatigue guardrails route strained riders to shaded, penalty-free hydration pit-stops without sacrificing shift earnings or acceptance standing.',
  },
]

export const ServicesSection: React.FC = () => {
  return (
    <section
      id="services"
      className="border-b border-white/10 bg-transparent px-6 py-20"
    >
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          >
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#FF5722]">
              Services
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Operational Dispatch, Built for Corridor Scale
            </h2>
          </motion.div>
          <p className="max-w-md text-sm text-slate-400">
            End-to-end fleet orchestration across North Bengaluru quick-commerce hubs.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {SERVICE_PILLARS.map((pillar, idx) => (
            <motion.div
              key={pillar.id}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.7, delay: idx * 0.08, ease: 'easeOut' }}
            >
              <article
                id={pillar.id}
                style={{ animationDelay: `${idx * -1.8}s` }}
                className="floating-panel h-full border border-white/10 bg-[#070B14]/65 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md transition duration-300 hover:border-cyan-400/35 hover:shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
              >
                <span className="font-mono text-xs font-semibold text-[#FF5722]">
                  {pillar.index}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-white">
                  {pillar.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-400">
                  {pillar.summary}
                </p>
              </article>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
