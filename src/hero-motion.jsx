import { useEffect, useState } from 'react'
import { burgerSheet, burgerLayers } from './hero-layers.js'
import './hero-motion.css'

const image = '/media/burger-layers.webp'
const heroRatio = 942 / 900

function ease(from, to, value) {
  const progress = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return progress * progress * (3 - 2 * progress)
}

export function useHeroScroll(hero, plate) {
  const [motion, setMotion] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setMotion(!preference.matches)
    preference.addEventListener('change', update)
    update()
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!motion || !ready || !hero.current || !plate.current) return
    const section = hero.current
    const sticky = plate.current
    let frame = 0
    let pin = 0
    let distance = 1

    const render = () => {
      frame = 0
      const position = section.getBoundingClientRect().top
      const progress = Math.max(0, Math.min(1, (pin - position) / distance))
      const spread = ease(.12, .48, progress) * (1 - ease(.6, .93, progress))
      const blend = ease(.07, .19, progress) * (1 - ease(.84, .96, progress))
      section.style.setProperty('--burger-spread', spread.toFixed(4))
      section.style.setProperty('--burger-blend', blend.toFixed(4))
    }

    const update = () => {
      if (!frame) frame = requestAnimationFrame(render)
    }

    const measure = () => {
      const height = sticky.offsetHeight
      pin = Math.min(0, innerHeight - height)
      distance = Math.max(1, section.offsetHeight - height)
      section.style.setProperty('--hero-pin', pin + 'px')
      update()
    }

    const observer = new ResizeObserver(measure)
    observer.observe(sticky)
    addEventListener('scroll', update, { passive: true })
    addEventListener('resize', measure, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      removeEventListener('scroll', update)
      removeEventListener('resize', measure)
      cancelAnimationFrame(frame)
      for (const name of ['--burger-spread', '--burger-blend', '--hero-pin']) section.style.removeProperty(name)
    }
  }, [hero, plate, motion, ready])

  return { motion, running: motion && ready, ready: () => setReady(true), unavailable: () => setReady(false) }
}

export function HeroBurger({ en, scroll }) {
  const { width, height, left, visibleWidth } = burgerSheet
  return <div className="hero-food">
    <div className="hero-disc" aria-hidden="true"/>
    <div className="hero-photo">
      <div className="hero-photo-frame">
        <img className="hero-burger" src="/media/burger.webp" srcSet="/media/burger-small.webp 580w, /media/burger.webp 942w"
          sizes="(max-width: 650px) 68vw, 52vw" alt={en ? 'Double burger with lettuce, tomato and pickles' : 'Dvojni burger s solato, paradižnikom in kumaricami'}
          fetchPriority="high"/>
        {scroll.motion && <div className="hero-photo-layers" aria-hidden="true">
          {burgerLayers.map(({ top, bottom, rest, lift, drift, angle }, index) => <div className="hero-photo-layer" key={top}
            style={{
              '--row-offset': (rest - top * heroRatio / visibleWidth * 100) + '%',
              '--sheet-left': (-left / visibleWidth * 100) + '%',
              '--sheet-width': (width / visibleWidth * 100) + '%',
              '--layer-mask': `inset(${top / height * 100}% 0 ${(1 - bottom / height) * 100}% 0)`,
              '--layer-lift': lift + '%', '--layer-drift': drift + '%', '--layer-angle': angle + 'deg'
            }}>
            <img src={image} alt="" draggable="false" decoding="async" fetchPriority="low"
              onLoad={index === 0 ? scroll.ready : undefined} onError={index === 0 ? scroll.unavailable : undefined}/>
          </div>)}
        </div>}
      </div>
    </div>
    <span className="hero-side mono">45°32′ N<br/>13°43′ E</span>
  </div>
}
