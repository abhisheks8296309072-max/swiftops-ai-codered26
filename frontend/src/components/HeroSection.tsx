import React from 'react'
import { motion } from 'framer-motion'

interface HeroSectionProps {
  onIntegrateClick: () => void
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onIntegrateClick }) => {
  return (
    <section
      id="hero"
      className="relative flex min-h-[82vh] w-full items-center overflow-hidden border-b border-white/10 bg-transparent"
    >
      {/* Full-bleed real-world Indian quick-commerce partner mosaic */}
      <div className="pointer-events-none absolute inset-0 grid grid-cols-12 gap-1 opacity-20 mix-blend-luminosity">
        <div className="col-span-12 h-full overflow-hidden md:col-span-6">
          <img
            src="/images/hero-delivery.jpg"
            alt="Indian quick-commerce delivery partner riding safely on an electric scooter"
            className="h-full w-full object-cover object-center"
          />
        </div>
        <div className="hidden h-full overflow-hidden md:col-span-3 md:block">
          <img
            src="/images/hero-handoff.jpg"
            alt="Indian delivery partner handing groceries to a customer at the doorstep"
            className="h-full w-full object-cover object-center"
          />
        </div>
        <div className="hidden h-full overflow-hidden md:col-span-3 md:block">
          <img
            src="/images/hero-pitstop.jpg"
            alt="Indian delivery partners resting and hydrating at a shaded pit-stop"
            className="h-full w-full object-cover object-center"
          />
        </div>
      </div>

      {/* Subtle left-to-right gradient so the spacetime grid stays visible behind the hero */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#05070F]/75 via-[#05070F]/30 to-transparent" />

      {/* Hero Foreground Content */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24">
        <div className="max-w-2xl">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl"
          >
            A Fleet Built Around Its Riders, Ready to Scale with Demand.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.7, delay: 0.08, ease: 'easeOut' }}
            className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg"
          >
            Adaptive quick-commerce dispatch for the Yelahanka–Doddaballapur corridor.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.7, delay: 0.16, ease: 'easeOut' }}
            className="mt-10"
          >
            <button
              type="button"
              onClick={onIntegrateClick}
              className="inline-flex items-center justify-center bg-white px-7 py-3.5 text-sm font-semibold tracking-tight text-[#0A0A0A] shadow-[0_24px_60px_rgba(0,0,0,0.65)] transition duration-300 hover:bg-cyan-50 hover:shadow-[0_0_24px_rgba(0,240,255,0.35)]"
            >
              Integrate with SwiftOps
            </button>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
