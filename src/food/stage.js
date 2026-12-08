import {
  ACESFilmicToneMapping, AmbientLight, Color, DataTexture, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer
} from 'three'
import { createFood } from './models.js'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const mix = (from, to, amount) => from + (to - from) * amount

function shadow() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1)
      const index = (y * size + x) * 4
      pixels[index + 3] = 173 * Math.max(0, 1 - radius) ** 2.4
    }
  }
  const map = new DataTexture(pixels, size, size)
  map.needsUpdate = true
  const mesh = new Mesh(new PlaneGeometry(4.4, 3.8), new MeshBasicMaterial({
    map, transparent: true, depthWrite: false, opacity: .73
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -1.13
  return mesh
}

function disposeTree(group) {
  const textures = new Set()
  const materials = new Set()
  const geometries = new Set()
  group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry)
    if (object.material) materials.add(object.material)
    if (object.isInstancedMesh) object.dispose()
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value)
    material.dispose()
  }
  for (const geometry of geometries) geometry.dispose()
  for (const texture of textures) texture.dispose()
}

export function mountFoodStage(container, onStatus) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!context) {
    onStatus('fallback')
    return null
  }

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.21

  const scene = new Scene()
  const camera = new PerspectiveCamera(33, 1, .1, 35)
  const pivot = new Group()
  const contact = shadow()
  const key = new DirectionalLight(0xffdfb8, 3.05)
  const edge = new DirectionalLight(0xffb866, 1.8)
  const fill = new DirectionalLight(0xece5ff, 1.04)
  key.position.set(-3.2, 4.4, 4.7)
  fill.position.set(3.3, 1.2, 3.5)
  edge.position.set(1.7, 3, -3.2)
  scene.add(pivot, contact, key, fill, edge, new AmbientLight(0xffe6bc, .17),
    new HemisphereLight(new Color(0xffe8cb), new Color(0x43332a), 1.04))

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const coarse = matchMedia('(pointer: coarse)')
  let food
  let dish = 'burger'
  let requestedSpread = null
  let spread = 0
  let angle = -.22
  let targetAngle = -.22
  let tilt = 0
  let pointerX = 0
  let pointerY = 0
  let touches = null
  let hasTurned = false
  let frame = 0
  let lastTime = 0
  let visible = false
  let disposed = false
  let lost = false
  let height = 0
  let width = 0
  let scrollSpread = 0

  const updateScroll = () => {
    if (reduced.matches) {
      scrollSpread = 0
      return
    }
    const bounds = container.getBoundingClientRect()
    const progress = (innerHeight * .74 - bounds.top) / (innerHeight * .95 + bounds.height * .44)
    scrollSpread = Math.sin(Math.PI * clamp(progress, 0, 1)) ** 4 * (coarse.matches ? .48 : .76)
  }

  const render = (now) => {
    frame = 0
    if (disposed || lost || !food || width <= 0 || height <= 0) return
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : .016
    lastTime = now
    const smooth = reduced.matches ? 1 : 1 - Math.exp(-7 * dt)
    const active = visible && !document.hidden
    angle = mix(angle, targetAngle, smooth)
    tilt = mix(tilt, reduced.matches ? 0 : pointerY * .13, smooth)
    spread = mix(spread, requestedSpread ?? scrollSpread, smooth)

    if (!reduced.matches && active && !hasTurned && !touches) {
      targetAngle += dt * .117
    }

    const portrait = width / height < 1.05
    const pizza = dish === 'pizza'
    const distance = pizza ? 6.7 : 6.32
    const framing = portrait ? Math.max(0, (1.05 - width / height) * 3.4) : 0
    camera.position.set(0, pizza ? 3.05 : 1.02, distance + spread * 1.51 + framing)
    camera.lookAt(0, pizza ? .055 : -.06, 0)
    pivot.rotation.set((pizza ? .38 : -.045) + tilt, angle + (reduced.matches ? 0 : pointerX * .24), 0)
    for (const layer of food.layers) {
      layer.mesh.position.y = layer.height + layer.spread * spread
    }
    contact.position.y = pizza ? -.31 : -1.18
    contact.scale.setScalar(pizza ? 1.16 : 1)
    contact.material.opacity = .82 - spread * .32
    renderer.render(scene, camera)

    if (active && !reduced.matches) frame = requestAnimationFrame(render)
  }

  const activate = () => {
    if (!frame && !disposed && !lost && (visible || reduced.matches)) frame = requestAnimationFrame(render)
  }

  function show(nextDish) {
    if (food && dish === nextDish) return
    if (food) {
      pivot.remove(food.model)
      disposeTree(food.model)
    }
    dish = nextDish
    food = createFood(dish)
    pivot.add(food.model)
    targetAngle = angle = dish === 'pizza' ? -.32 : -.22
    requestedSpread = null
    spread = 0
    hasTurned = false
    activate()
  }

  function size() {
    width = container.clientWidth
    height = container.clientHeight
    if (width <= 0 || height <= 0) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 600 ? 1.25 : 1.6))
    renderer.setSize(width, height)
    if (!lost && !disposed) render(performance.now())
  }

  const changes = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    lastTime = 0
    updateScroll()
    if (visible && !document.hidden) activate()
  }

  const move = event => {
    const bounds = canvas.getBoundingClientRect()
    if (touches?.id === event.pointerId) {
      const movement = event.clientX - touches.x
      if (Math.abs(movement) > 2) hasTurned = true
      targetAngle += movement * .013
      touches.x = event.clientX
    } else if (event.pointerType === 'mouse') {
      pointerX = clamp((event.clientX - bounds.left) / bounds.width * 2 - 1, -1, 1)
      pointerY = clamp((event.clientY - bounds.top) / bounds.height * 2 - 1, -1, 1)
    }
    activate()
  }
  const start = event => {
    if (!event.isPrimary || event.button > 0) return
    touches = { id: event.pointerId, x: event.clientX }
    canvas.setPointerCapture(event.pointerId)
  }
  const stop = event => {
    if (touches?.id === event.pointerId) touches = null
  }
  const leave = () => {
    pointerX = pointerY = 0
    activate()
  }

  const contextLost = event => {
    event.preventDefault()
    lost = true
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    onStatus('fallback')
  }
  const contextRestored = () => {
    lost = false
    if (!disposed) {
      size()
      onStatus('ready')
      activate()
    }
  }

  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('lostpointercapture', stop)
  canvas.addEventListener('pointerup', stop)
  canvas.addEventListener('pointercancel', stop)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('webglcontextlost', contextLost)
  canvas.addEventListener('webglcontextrestored', contextRestored)
  document.addEventListener('visibilitychange', changes)
  reduced.addEventListener('change', changes)
  coarse.addEventListener('change', changes)
  const onScroll = () => {
    if (visible) updateScroll()
  }
  addEventListener('scroll', onScroll, { passive: true })

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    changes()
  })
  observer.observe(container)
  const resize = new ResizeObserver(() => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    size()
  })
  resize.observe(container)
  container.append(canvas)
  updateScroll()
  show('burger')
  size()
  onStatus('ready')

  return {
    show,
    separate(expanded) {
      requestedSpread = expanded ? 1 : 0
      activate()
    },
    turn(direction) {
      targetAngle += direction * Math.PI / 3.5
      hasTurned = true
      activate()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      resize.disconnect()
      observer.disconnect()
      document.removeEventListener('visibilitychange', changes)
      reduced.removeEventListener('change', changes)
      coarse.removeEventListener('change', changes)
      removeEventListener('scroll', onScroll)
      canvas.removeEventListener('webglcontextlost', contextLost)
      canvas.removeEventListener('webglcontextrestored', contextRestored)
      disposeTree(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    }
  }
}
