import React, { useCallback } from 'react'
import { Background3D } from './components/Background3D'
import { ContactFooter } from './components/ContactFooter'
import { HeroSection } from './components/HeroSection'
import { Navbar } from './components/Navbar'
import { ServicesSection } from './components/ServicesSection'
import { TechnologySection } from './components/TechnologySection'

export const App: React.FC = () => {
  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  return (
    <div className="relative min-h-screen w-full bg-transparent text-white">
      <Background3D />
      <Navbar onNavigateSection={scrollToSection} />

      <main className="relative z-10 bg-transparent">
        <HeroSection onIntegrateClick={() => scrollToSection('technology')} />
        <ServicesSection />
        <TechnologySection />
      </main>

      <ContactFooter onNavigateSection={scrollToSection} />
    </div>
  )
}

export default App
