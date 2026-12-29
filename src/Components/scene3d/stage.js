import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// What the 3D scenes share: light, camera and the pieces they are built from.
// White tiles are values, cobalt tiles are keys, ochre is the structure around them.

export const COLORS = {
  cobalt: '#2f45d8',
  ink: '#172036',
  ochre: '#e09a1c',
  white: '#ffffff',
  pale: '#dbe2ff',
  card: '#c6d0ff',
  shadow: '#1b2a8a',
}

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
export const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
export const mix = (a, b, t) => a + (b - a) * t

// labels are painted in canvases, so their fonts must be there first
export const loadSceneFonts = () => Promise.all([
  document.fonts.load('600 50px "IBM Plex Sans"'),
  document.fonts.load('600 50px "IBM Plex Sans Arabic"', 'ع'),
]).catch(() => {})

const paintLabel = (canvas, text, color, size) => {
  // painted on the CPU: some GPUs clip glyphs when many small canvases are drawn in a row
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const font = (px) => `600 ${px}px "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif`
  ctx.font = font(size)
  const room = canvas.width - 40
  const width = ctx.measureText(text).width
  if (width > room) ctx.font = font(Math.floor((size * room) / width))
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 3)
}

const braceGeometry = () => {
  const h = 1.28
  const points = [[0.3, h], [0.1, h - 0.06], [0.02, h - 0.24], [0.02, 0.24], [-0.04, 0.08], [-0.18, 0]]
  const curve = new THREE.CatmullRomCurve3(
    [...points, ...points.slice(0, -1).reverse().map(([x, y]) => [x, -y])].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false, 'catmullrom', 0.4
  )
  return new THREE.TubeGeometry(curve, 72, 0.075, 10)
}

/**
 * @param canvas  the canvas to draw in
 * @param frame   { w, h, y } width and height the camera must keep in view, and the height it looks at
 */
export const createStage = (canvas, frame) => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 4, 60)
  const root = new THREE.Group()
  scene.add(root)

  scene.add(new THREE.HemisphereLight('#ffffff', '#c3ceff', 2.1))
  const sun = new THREE.DirectionalLight('#ffffff', 1.7)
  sun.position.set(-4, 7, 11)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 5
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 })
  scene.add(sun)

  const materials = Object.fromEntries(
    Object.entries(COLORS).map(([name, color]) => [name, new THREE.MeshStandardMaterial({ color, roughness: 0.55 })])
  )

  const desk = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: COLORS.shadow, opacity: 0.22 }))
  desk.position.z = -0.14
  desk.receiveShadow = true
  root.add(desk)

  const geometries = new Map()
  const tileGeometry = (w, h, d) => {
    const id = `${w}/${h}/${d}`
    if (!geometries.has(id)) {
      geometries.set(id, { body: new RoundedBoxGeometry(w, h, d, 4, 0.08), face: new THREE.PlaneGeometry(w, h) })
    }
    return geometries.get(id)
  }

  // a block with a text on its face; setText and setLook change it later
  const tile = (text, look, { w = 1.72, h = 0.52, d = 0.26, size = 50 } = {}) => {
    const { body, face } = tileGeometry(w, h, d)
    const group = new THREE.Group()
    const mesh = new THREE.Mesh(body, materials[look])
    mesh.castShadow = true
    mesh.receiveShadow = true

    const paper = document.createElement('canvas')
    paper.width = Math.round(w * 256)
    paper.height = Math.round(h * 256)
    const color = look === 'cobalt' ? COLORS.white : COLORS.ink
    paintLabel(paper, text, color, size)
    const map = new THREE.CanvasTexture(paper)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    const label = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
    label.position.z = d / 2 + 0.015
    group.add(mesh, label)

    group.userData.body = mesh
    group.userData.setText = (next) => { paintLabel(paper, next, color, size); map.needsUpdate = true }
    group.userData.setLook = (next) => { mesh.material = materials[next] }
    return group
  }

  // a block with nothing on it
  const block = (w, h, d, look) => {
    const mesh = new THREE.Mesh(tileGeometry(w, h, d).body, materials[look])
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  const card = (w, h) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.1, 3, 0.05), materials.card)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  // side: -1 opening brace, 1 closing brace
  const braceShape = braceGeometry()
  const cap = new THREE.SphereGeometry(0.075, 12, 8)
  const brace = (side) => {
    const group = new THREE.Group()
    const parts = [new THREE.Mesh(braceShape, materials.ochre)]
    for (const y of [1.28, -1.28]) {
      const end = new THREE.Mesh(cap, materials.ochre)
      end.position.set(0.3, y, 0)
      parts.push(end)
    }
    parts.forEach((p) => { p.castShadow = true })
    group.add(...parts)
    if (side > 0) group.rotation.z = Math.PI
    return group
  }

  const textures = []
  const picture = (url, onLoad) => {
    const texture = new THREE.TextureLoader().load(url, onLoad)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    textures.push(texture)
    return texture
  }
  // a flat cut-out standing in the scene
  const cutOut = (map, w, h) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.25 })
    )
    mesh.castShadow = true
    return mesh
  }

  const resize = (width, height) => {
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    camera.position.set(0, frame.y, Math.max(frame.h / 2 / tan, frame.w / 2 / tan / camera.aspect))
    camera.lookAt(0, frame.y, 0)
    camera.updateProjectionMatrix()
  }

  // the point of the desk under a position of the canvas, x and y from -0.5 to 0.5
  const raycaster = new THREE.Raycaster()
  const pointAt = (x, y) => {
    raycaster.setFromCamera(new THREE.Vector2(x * 2, -y * 2), camera)
    const ray = raycaster.ray.applyMatrix4(root.matrixWorld.clone().invert())
    return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3())
  }

  const dispose = () => {
    scene.traverse((o) => {
      o.geometry?.dispose()
      if (o.material) { o.material.map?.dispose(); o.material.dispose() }
    })
    Object.values(materials).forEach((m) => m.dispose())
    textures.forEach((t) => t.dispose())
    sun.dispose()
    renderer.dispose()
  }

  return { root, camera, materials, tile, block, card, brace, picture, cutOut, pointAt, resize, dispose, render: () => renderer.render(scene, camera) }
}
