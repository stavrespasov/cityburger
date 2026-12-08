import {
  Color, DataTexture, DoubleSide, Group, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  Object3D, PlaneGeometry, RepeatWrapping, RGBAFormat, SphereGeometry
} from 'three'

const tau = Math.PI * 2

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function grain() {
  const size = 96
  const pixels = new Uint8Array(size * size * 4)
  const random = randomSource(278)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = (y * size + x) * 4
      const fine = random()
      const coarse = Math.sin(x / 2.8 + Math.cos(y / 5)) * Math.cos(y / 3.2)
      const value = 156 + fine * 83 + coarse * 12
      pixels.set([value, value, value, 255], index)
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.repeat.set(3, 2)
  texture.needsUpdate = true
  return texture
}

function paint(geometry, light, dark, shade) {
  const positions = geometry.attributes.position
  const colors = new Float32Array(positions.count * 3)
  const first = new Color(light)
  const last = new Color(dark)
  const mixed = new Color()
  for (let i = 0; i < positions.count; i++) {
    mixed.copy(first).lerp(last, Math.max(0, Math.min(1, shade(positions.getX(i), positions.getY(i), positions.getZ(i)))))
    mixed.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', positions.clone().copyArray(colors))
}

function profile(points, detail = 80, irregularity = 0, phase = 0) {
  const geometry = new LatheGeometry(points.map(([x, y]) => ({ x, y })), detail)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const y = positions.getY(i)
    const z = positions.getZ(i)
    const angle = Math.atan2(x, z)
    const variation = Math.sin(angle * 3 + phase) * .52 + Math.sin(angle * 7 - y * 8 + phase) * .27 +
      Math.sin(angle * 19 + y * 22) * .14 + Math.cos(angle * 29 - y * 15) * .07
    const radius = 1 + variation * irregularity
    const edge = Math.min(1, Math.hypot(x, z) * 2)
    positions.setXYZ(i, x * radius, y + variation * irregularity * .42 * edge, z * radius)
  }
  if (irregularity) {
    geometry.computeVertexNormals()
    const normals = geometry.attributes.normal
    for (let i = 0; i < points.length; i++) {
      const opposite = detail * points.length + i
      const x = normals.getX(i) + normals.getX(opposite)
      const y = normals.getY(i) + normals.getY(opposite)
      const z = normals.getZ(i) + normals.getZ(opposite)
      const length = Math.hypot(x, y, z) || 1
      normals.setXYZ(i, x / length, y / length, z / length)
      normals.setXYZ(opposite, x / length, y / length, z / length)
    }
  }
  return geometry
}

function mottling(x, y, z) {
  return .5 + .21 * Math.sin(x * 13 + Math.cos(z * 8)) * Math.cos(z * 15 - y * 10) +
    .13 * Math.sin(x * 34 + z * 41 - y * 20) + .08 * Math.cos(x * 26 - z * 28)
}

function surface(geometry, settings, colors) {
  if (colors) paint(geometry, ...colors)
  return new Mesh(geometry, new MeshStandardMaterial({ roughness: .69, vertexColors: Boolean(colors), ...settings }))
}

function sesame(surfaceMesh) {
  const random = randomSource(1988)
  const shape = new SphereGeometry(1, 8, 5)
  const material = new MeshStandardMaterial({ roughness: .68, color: 0xffe6aa })
  const count = 116
  const seeds = new InstancedMesh(shape, material, count)
  const stamp = new Object3D()
  const top = [[.01, .77], [.28, .754], [.52, .708], [.72, .625], [.91, .49], [1.035, .335], [1.105, .17]]
  for (let i = 0; i < count; i++) {
    const radius = .985 * Math.sqrt(random())
    const angle = tau * random()
    const pair = top.findIndex(([r]) => r > radius)
    const [r0, y0] = top[Math.max(0, pair - 1)]
    const [r1, y1] = top[Math.max(1, pair)]
    const height = y0 + (y1 - y0) * (radius - r0) / (r1 - r0)
    stamp.position.set(radius * Math.sin(angle), height + .014, radius * Math.cos(angle))
    stamp.rotation.set(Math.sin(angle) * radius * .55, angle + random() * Math.PI, Math.cos(angle) * radius * .5)
    stamp.scale.set(.026 + random() * .012, .012, .013 + random() * .006)
    stamp.updateMatrix()
    seeds.setMatrixAt(i, stamp.matrix)
    seeds.setColorAt(i, new Color().setHSL(.095 + random() * .04, .38, .68 + random() * .29))
  }
  surfaceMesh.add(seeds)
}

function cheeseSheet(phase) {
  const geometry = new PlaneGeometry(2.03, 2.01, 30, 30)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const z = positions.getY(i)
    const radial = Math.hypot(x, z)
    const drip = Math.max(0, radial - .99) ** 2 * (.63 + .11 * Math.cos((x - z) * 4))
    positions.setXYZ(i, x * (1 - .08 * (z * z)), .13 - drip + .013 * Math.sin(x * 6 + z * 8 + phase), z)
  }
  geometry.computeVertexNormals()
  const slab = surface(geometry, { side: DoubleSide, roughness: .37 }, [0xffbb39, 0xd77a14, (x, y, z) => .23 + (1 - y * 6) * .22 + mottling(x, y, z) * .13])
  slab.rotation.y = phase
  return slab
}

function greens(radius, color, dark, phase) {
  const geometry = new PlaneGeometry(2, 2, 45, 45)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const px = positions.getX(i)
    const py = positions.getY(i)
    const angle = Math.atan2(px, py)
    const disk = Math.max(Math.abs(px), Math.abs(py))
    const rim = radius * (1 + .085 * Math.sin(7 * angle + phase) + .045 * Math.cos(16 * angle))
    const ripple = Math.sin(angle * 11 + disk * 6 + phase) * .085 + Math.cos(angle * 23 + disk * 12) * .036
    positions.setXYZ(i, Math.sin(angle) * disk * rim, ripple * disk ** 2 + .028 * Math.cos(px * 19 + py * 9), Math.cos(angle) * disk * rim)
  }
  geometry.computeVertexNormals()
  return surface(geometry, { side: DoubleSide, roughness: .55 }, [color, dark, (x, y, z) => mottling(x, y, z) * .8])
}

function ingredientStack() {
  const model = new Group()
  const layers = []
  const texture = grain()

  function layer(mesh, height, spread) {
    mesh.position.y = height
    model.add(mesh)
    layers.push({ mesh, height, spread })
  }

  const base = profile([[.001, -.23], [.49, -.23], [.83, -.21], [1.02, -.14], [1.09, -.045],
    [1.105, .048], [1.07, .108], [.93, .12], [.45, .123], [.001, .123]], 76, .037, .9)
  layer(surface(base, { map: texture, bumpMap: texture, bumpScale: .024, roughness: .59 },
    [0xf8b14d, 0x7d310e, (x, y, z) => .21 + Math.max(0, -y) * 1.65 + mottling(x, y, z) * .33]), -.83, -1.02)

  const meat = (phase) => {
    const geometry = profile([[.001, -.127], [.8, -.127], [1.02, -.109], [1.1, -.055], [1.11, .016],
      [1.055, .082], [.94, .115], [.74, .124], [.001, .123]], 87, .095, phase)
    return surface(geometry, { map: texture, bumpMap: texture, bumpScale: .052, roughness: .76 },
      [0x914622, 0x25110a, (x, y, z) => .12 + mottling(x, y, z) * .82 + Math.max(0, -y) * .9])
  }
  layer(meat(3.2), -.617, -.76)
  layer(cheeseSheet(.38), -.566, -.535)
  layer(meat(.8), -.382, -.32)
  layer(cheeseSheet(1.13), -.335, -.05)
  const pickles = new Group()
  for (let i = 0; i < 5; i++) {
    const phase = i * 1.256
    const slice = surface(profile([[.001, -.034], [.25, -.031], [.31, -.013], [.302, .027], [.248, .039], [.001, .043]], 30, .11, phase),
      { roughness: .34, bumpMap: texture, bumpScale: .012 },
      [0xc1ab45, 0x49611d, (x, y, z) => Math.hypot(x, z) * 2 + mottling(x, y, z) * .28])
    slice.position.set(.66 * Math.cos(phase), .014 * Math.cos(phase * 2), .64 * Math.sin(phase))
    slice.rotation.y = phase
    pickles.add(slice)
  }
  layer(pickles, -.182, .19)
  const tomatoes = new Group()
  for (let i = 0; i < 3; i++) {
    const angle = i * 2.094 + .45
    const slice = surface(profile([[.001, -.053], [.52, -.048], [.6, -.041], [.634, -.018], [.635, .029],
      [.587, .052], [.46, .06], [.001, .06]], 48, .034, angle),
      { roughness: .3, bumpMap: texture, bumpScale: .017 },
      [0xf15f2d, 0xa6160e, (x, y, z) => .15 + mottling(x, y, z) * .65])
    slice.position.set(.46 * Math.cos(angle), .018 * i, .43 * Math.sin(angle))
    tomatoes.add(slice)
  }
  layer(tomatoes, -.099, .43)
  layer(greens(1.16, 0xa3b930, 0x2d5612, .4), -.023, .69)
  const secondGreen = greens(1.122, 0x669922, 0x274312, 2.7)
  layer(secondGreen, .046, .82)

  const top = profile([[.001, .006], [.57, .006], [.95, .011], [1.068, .04], [1.105, .17], [1.035, .335],
    [.91, .49], [.72, .625], [.52, .708], [.28, .754], [.01, .77], [.001, .77]], 100, .023, .4)
  const bun = surface(top, { map: texture, bumpMap: texture, bumpScale: .025, roughness: .46 },
    [0xffab48, 0x8c3210, (x, y, z) => .04 + y * .93 + mottling(x, y, z) * .36])
  sesame(bun)
  layer(bun, .122, 1.08)
  return { model, layers }
}

function leaf() {
  const geometry = new PlaneGeometry(1, 1, 8, 14)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const z = positions.getY(i)
    const width = Math.sin(Math.PI * (z + .5)) ** .84
    positions.setXYZ(i, x * width * .32, .022 + width * .062 + x * x * .095 + Math.sin(z * 12) * .014, z * .49)
  }
  geometry.computeVertexNormals()
  return geometry
}

function pizza() {
  const model = new Group()
  const texture = grain()
  const layers = []
  const dough = profile([[.001, -.17], [1.35, -.17], [1.57, -.152], [1.666, -.105], [1.72, -.03],
    [1.715, .064], [1.67, .125], [1.592, .145], [1.523, .114], [1.46, .036], [1.43, .005],
    [.68, .01], [.001, .012]], 108, .047, .3)
  const crust = surface(dough, { map: texture, bumpMap: texture, bumpScale: .035, roughness: .79 },
    [0xf7b65f, 0x5e2a16, (x, y, z) => Math.max(0, mottling(x, y, z) - .56) * 2.3 + .14 + Math.max(0, -y) * 1.55])
  model.add(crust)
  layers.push({ mesh: crust, height: 0, spread: -.36 })

  const sauce = surface(profile([[.001, .002], [1.37, .001], [1.49, .006], [1.473, .035], [1.355, .046], [.68, .05], [.001, .05]], 92, .048, 3.4),
    { bumpMap: texture, bumpScale: .024, roughness: .45 }, [0xba3721, 0x761708, (x, y, z) => mottling(x, y, z)])
  sauce.position.y = .016
  model.add(sauce)
  layers.push({ mesh: sauce, height: .016, spread: -.04 })

  const cheese = new Group()
  const cheeseMaterial = new MeshStandardMaterial({ color: 0xffd793, roughness: .52, bumpMap: texture, bumpScale: .02 })
  const random = randomSource(2088)
  const allTop = profile([[.001, .02], [1.24, .02], [1.42, .03], [1.425, .05], [1.35, .065], [.94, .067], [.25, .075], [.001, .072]], 93, .057, 2.6)
  cheese.add(surface(allTop, { bumpMap: texture, bumpScale: .025, roughness: .53 }, [0xffdb9f, 0xc36a29,
    (x, y, z) => .1 + mottling(x, y, z) * .84]))
  const cheeseTexture = new InstancedMesh(new SphereGeometry(1, 8, 6), cheeseMaterial, 82)
  const stamp = new Object3D()
  for (let i = 0; i < cheeseTexture.count; i++) {
    const angle = random() * tau
    const radius = Math.sqrt(random()) * 1.38
    stamp.position.set(Math.sin(angle) * radius, .07, Math.cos(angle) * radius)
    stamp.rotation.y = angle
    stamp.scale.set(.045 + random() * .10, .016 + random() * .016, .041 + random() * .065)
    stamp.updateMatrix()
    cheeseTexture.setMatrixAt(i, stamp.matrix)
    cheeseTexture.setColorAt(i, new Color().setHSL(.072 + random() * .075, .37 + random() * .29, .41 + random() * .54))
  }
  cheese.add(cheeseTexture)
  cheese.position.y = .027
  model.add(cheese)
  layers.push({ mesh: cheese, height: .027, spread: .26 })

  const garnishes = new Group()
  const topping = surface(profile([[.001, -.012], [.156, -.018], [.207, .003], [.21, .03], [.175, .046], [.001, .043]], 32, .132, 2.1),
    { map: texture, bumpMap: texture, bumpScale: .019, roughness: .61 }, [0xc24f28, 0x681b10, (x, y, z) => mottling(x, y, z) + Math.hypot(x, z) * .55])
  const toppingPositions = [[-.88, -.61], [-.3, -.92], [.42, -1.02], [.97, -.43], [.34, -.22], [-.36, -.23],
    [-1.12, .09], [-.81, .57], [-.17, .45], [.39, .87], [.58, .36], [1.1, .34], [-.46, 1.03], [.05, -1.27]]
  for (const [x, z] of toppingPositions) {
    const slice = topping.clone()
    const scale = .8 + random() * .31
    slice.scale.set(scale, scale * .58, scale)
    slice.position.set(x, .015 * random(), z)
    slice.rotation.y = random() * tau
    garnishes.add(slice)
  }

  const basil = surface(leaf(), { side: DoubleSide, roughness: .47 }, [0x8dbd4a, 0x1e4b21, (x, y, z) => .32 + .3 * Math.sin(z * 44) ** 2 + Math.abs(x) * 2])
  for (const [x, z, angle] of [[-.94, .15, .55], [-.38, -.65, -.17], [.11, .24, 1.2], [.69, -.62, 1.9], [.8, .51, .65], [-.51, .82, -1.1]]) {
    const piece = basil.clone()
    piece.position.set(x, .054, z)
    piece.rotation.y = angle
    garnishes.add(piece)
  }
  garnishes.position.y = .123
  model.add(garnishes)
  layers.push({ mesh: garnishes, height: .123, spread: .68 })
  return { model, layers }
}

export function createFood(dish) {
  return dish === 'pizza' ? pizza() : ingredientStack()
}
