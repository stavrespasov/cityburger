import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUpRight, Layers, RotateCcw, RotateCw, Scan } from 'lucide-react'
import './food.css'

const images = { burger: '/media/burger.webp', pizza: '/media/pizza.webp' }

export function FoodStudio({ en }) {
  const section = useRef(null)
  const stage = useRef(null)
  const controller = useRef(null)
  const [dish, setDish] = useState('burger')
  const [expanded, setExpanded] = useState(false)
  const [status, setStatus] = useState('loading')
  const words = en ? {
    title: 'Food in 3D.', explore: 'Drag or use the arrows to turn the model.', burger: 'Burger', pizza: 'Pizza',
    controls: '3D model controls', separate: 'Separate layers', assemble: 'Assemble',
    left: 'Turn left', right: 'Turn right', house: 'See the menu', fallback: 'Food photograph'
  } : {
    title: 'Hrana v 3D.', explore: 'Povleci ali uporabi puščici za vrtenje modela.', burger: 'Burger', pizza: 'Pica',
    controls: 'Upravljanje 3D modela', separate: 'Razstavi plasti', assemble: 'Sestavi',
    left: 'Zavrti levo', right: 'Zavrti desno', house: 'Poglej jedilni list', fallback: 'Fotografija jedi'
  }

  useEffect(() => {
    let current = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      import('./stage.js')
        .then(({ mountFoodStage }) => {
          if (!current || !stage.current) return
          controller.current = mountFoodStage(stage.current, setStatus)
        })
        .catch(() => { if (current) setStatus('fallback') })
    }, { rootMargin: '240px' })
    observer.observe(section.current)
    return () => {
      current = false
      observer.disconnect()
      controller.current?.dispose()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    if (status === 'ready') controller.current?.show(dish)
  }, [dish, status])

  const choose = next => {
    if (next === dish) return
    setExpanded(false)
    setDish(next)
  }
  const separate = () => {
    controller.current?.separate(!expanded)
    setExpanded(!expanded)
  }

  return <section className="food-studio" id="3d" ref={section} aria-labelledby="food-studio-title">
    <div className="frame food-studio-frame">
      <div className="food-studio-copy">
        <h2 className="display" id="food-studio-title">{words.title}</h2>
        <div className="food-switch" aria-label={words.controls} role="group">
          {['burger', 'pizza'].map(name => <button key={name} type="button" aria-pressed={name === dish} onClick={() => choose(name)}>{words[name]}</button>)}
        </div>
      </div>
      <div className={'food-stage dish-' + dish} data-state={status}>
        <img key={dish} className="food-stage-fallback" src={images[dish]} alt={words[dish] + ' · ' + words.fallback} loading="lazy"
          aria-hidden={status === 'ready'}/>
        <div className="food-canvas" ref={stage} role="img" aria-hidden={status !== 'ready'} aria-label={words[dish] + ' 3D'}/>
        {status === 'ready' && <div className="food-controls" role="group" aria-label={words.controls}>
          <div className="food-turn">
            <button type="button" aria-label={words.left} onClick={() => controller.current?.turn(-1)}><RotateCcw size={20}/></button>
            <button type="button" aria-label={words.right} onClick={() => controller.current?.turn(1)}><RotateCw size={20}/></button>
          </div>
          <p>{words.explore}</p>
          <button type="button" className="food-explode" aria-pressed={expanded} onClick={separate}><Layers size={18}/>{expanded ? words.assemble : words.separate}</button>
        </div>}
      </div>
      <a className="food-menu-link" href={(en ? '/menu' : '/jedilni-list') + '?category=' + (dish === 'burger' ? 'burgerji' : 'pizze')}>
        {words.house}<ArrowUpRight size={17}/>
      </a>
    </div>
  </section>
}

export function FoodStudioLink({ en }) {
  return <a className="hero-3d-link" href="#3d"><Scan size={18}/>{en ? 'Explore in 3D' : 'Poglej v 3D'}<ArrowDown size={16}/></a>
}
