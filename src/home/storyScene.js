import * as THREE from 'three'
import { clamp, createStage, ease, mix } from '../Components/scene3d/stage'

// The home page scene: one set of tiles arranged in five ways.
// 0 the sheet, 1 one object per row, 2 a nested object, 3 one request per object, 4 a graph.
// Frames are drawn only while something moves.

const STATES = 5
// width and height the camera must keep in view
const FRAME = { w: 8.5, h: 6.5, y: 0.45 }
// lean of the whole scene in each state [x, y]
const LEAN = [[-0.42, -0.3], [-0.3, -0.36], [-0.26, -0.3], [-0.36, -0.26], [-0.34, -0.2]]

const at = (x, y, z = 0, s = 1) => ({ x, y, z, s })
const hiddenAt = (x, y, z = 0) => at(x, y, z, 0)

/* ------------------------------------------------------------- arrangements */

const sheetX = (c) => (c - 1.5) * 1.8 + 0.2
const sheetY = (r) => 0.55 - r * 0.6
// objects are stacked like a deck, the first one in front
const deck = (r) => ({ x: (r - 1) * 0.4 - 0.1, y: (r - 1) * 0.92 - 0.75, z: (2 - r) * 0.95 })
const requestY = (r) => 0.35 - r * 1.15
const graphY = (r) => 1.75 - r * 1.75

const valuePoses = (r, c) => {
  const d = deck(r)
  const nested = c > 1
  const row = nested ? c + 1 : c
  return [
    at(sheetX(c), sheetY(r + 1)),
    at(d.x + 0.9, d.y + 0.9 - c * 0.6, d.z),
    at(d.x + (nested ? 1.3 : 0.75), d.y + 1.2 - row * 0.6, d.z),
    at(-2.3 + c * 0.05, requestY(r) - c * 0.05, (3 - c) * 0.21),
    at(nested ? 2.9 : 0, graphY(r) + (c % 2 ? -0.29 : 0.29)),
  ]
}

const keyPoses = (r, c) => {
  const d = deck(r)
  const nested = c > 1
  const row = nested ? c + 1 : c
  return [
    // the three copies of a header sit inside each other until each object takes its own
    at(sheetX(c), sheetY(0), -r * 0.03, 1 - r * 0.04),
    at(d.x - 0.9, d.y + 0.9 - c * 0.6, d.z),
    at(d.x + (nested ? -0.5 : -1.05), d.y + 1.2 - row * 0.6, d.z),
    hiddenAt(-2.3, requestY(r)),
    hiddenAt(nested ? 2.9 : 0, graphY(r)),
  ]
}

const groupPoses = (r) => {
  const d = deck(r)
  return [
    hiddenAt(sheetX(2.5), sheetY(r + 1)),
    hiddenAt(d.x - 0.9, d.y - 0.3, d.z),
    at(d.x - 1.05, d.y, d.z),
    hiddenAt(-2.3, requestY(r)),
    hiddenAt(1.6, graphY(r)),
  ]
}

// side: -1 opening brace, 1 closing brace; sy stretches it to the height it encloses
const bracePoses = (r, side) => {
  const d = deck(r)
  return [
    { ...hiddenAt(side * 4, sheetY(r + 1)), sy: 1 },
    { ...at(d.x + side * 2.1, d.y, d.z), sy: 1 },
    { ...at(d.x + (side < 0 ? -2.25 : 2.75), d.y, d.z), sy: 1.24 },
    { ...at(-2.25 + side * 1.2, requestY(r) - 0.05, 0.1, 0.9), sy: 0.4 },
    { ...hiddenAt(0.1 + side * 1.2, graphY(r)), sy: 0.5 },
  ]
}

// the card behind each object, so the ones further back do not show through
const cardPoses = (r) => {
  const d = deck(r)
  return [
    hiddenAt(d.x, sheetY(r + 1), d.z - 0.2),
    at(d.x, d.y, d.z - 0.2),
    { ...at(d.x + 0.25, d.y, d.z - 0.2), sx: 1.2, sy: 1.24 },
    hiddenAt(-2.3, requestY(r), -0.05),
    hiddenAt(0, graphY(r), -0.05),
  ]
}

const nestedBracePoses = (r, side) => {
  const d = deck(r)
  const open = { ...at(d.x + (side < 0 ? -1.58 : 2.36), d.y - 0.9, d.z, 0.85), sy: 0.52 }
  const shut = { ...open, s: 0 }
  return [shut, shut, open, shut, shut]
}

const only = (state, pose) => Array.from({ length: STATES }, (_, i) => (i === state ? pose : { ...pose, s: 0 }))

/* --------------------------------------------------------------- building */

/**
 * @param canvas  the canvas to draw in
 * @param labels  { columns: [4 keys], group: nested key }
 * @param rows    3 rows of 4 values
 * @param still   true to jump between states without motion
 */
export const createStoryScene = ({ canvas, labels, rows, still }) => {
  const stage = createStage(canvas, FRAME)
  const { root, camera, materials } = stage

  const items = []
  const hoverable = []
  const add = (object, poses, order = 0) => {
    const item = { object, poses, order, lift: 0 }
    object.traverse((o) => { o.userData.item = item })
    items.push(item)
    root.add(object)
  }

  const tile = (...args) => {
    const group = stage.tile(...args)
    hoverable.push(group.userData.body)
    return group
  }

  // sheet coordinates: A B C D and row numbers, gone once the rows become objects
  labels.columns.forEach((_, c) => {
    add(tile('ABCD'[c], 'pale', { h: 0.34, d: 0.1, size: 40 }), only(0, at(sheetX(c), sheetY(-0.86), -0.05)), c / 4)
  })
  for (let r = 0; r < 4; r++) {
    add(tile(String(r + 1), 'pale', { w: 0.42, d: 0.1, size: 40 }), only(0, at(sheetX(0) - 1.15, sheetY(r), -0.05)), r / 4)
  }

  rows.forEach((row, r) => {
    row.forEach((value, c) => {
      const order = (r * 4 + c) / 12
      add(tile(value, 'white'), valuePoses(r, c), order)
      add(tile(labels.columns[c], 'cobalt'), keyPoses(r, c), order)
    })
    add(tile(labels.group, 'ochre'), groupPoses(r), r / 3)
    add(stage.card(4, 2.6), cardPoses(r), r / 3)
  })

  for (let r = 0; r < 3; r++) {
    for (const side of [-1, 1]) {
      add(stage.brace(side), bracePoses(r, side), r / 3)
      add(stage.brace(side), nestedBracePoses(r, side), r / 3)
    }
  }

  // sending: the endpoint and one answer per request
  add(tile('POST /clients', 'cobalt', { w: 3.1, h: 0.62, size: 60 }), only(3, at(0.2, 1.5)), 0.2)
  for (let r = 0; r < 3; r++) {
    add(tile('201', 'white', { w: 0.95 }), only(3, at(3.1, requestY(r) - 0.05)), 0.4 + r * 0.3)
  }
  // graph: the root node
  add(tile('data.json', 'cobalt', { h: 0.62 }), only(4, at(-2.95, 0)), 0)

  // lines draw themselves while their state settles in
  const links = []
  const link = (state, from, to) => {
    const middle = (from[0] + to[0]) / 2
    const curve = new THREE.CubicBezierCurve3(
      ...[from, [middle, from[1]], [middle, to[1]], to].map(([x, y]) => new THREE.Vector3(x, y, -0.02))
    )
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.045, 8), materials.ochre)
    mesh.castShadow = true
    root.add(mesh)
    links.push({ state, mesh, curve })
  }
  for (let r = 0; r < 3; r++) {
    link(3, [-0.75, requestY(r) - 0.05], [2.6, requestY(r) - 0.05])
    link(4, [-2.09, 0], [-0.86, graphY(r)])
    link(4, [0.86, graphY(r)], [2.04, graphY(r)])
  }
  // a dot travels along each request
  links.filter((l) => l.state === 3).forEach((l, r) => {
    l.dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), materials.white)
    l.dot.castShadow = true
    l.offset = r * 0.27
    root.add(l.dot)
  })

  /* ------------------------------------------------------------- animating */

  let target = 0
  let progress = 0
  let intro = still ? 1 : 0
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
  let hovered = null
  let visible = true
  let frame = 0
  let last = 0
  let dead = false
  const raycaster = new THREE.Raycaster()

  const place = (now) => {
    const from = Math.min(Math.floor(progress), STATES - 2)
    const f = progress - from

    for (const { object, poses, order, lift } of items) {
      const a = poses[from]
      const b = poses[from + 1]
      // tiles leave one after the other
      const t = ease(clamp(f * 1.5 - order * 0.5))
      const travel = a.s && b.s ? Math.min(1, Math.hypot(b.x - a.x, b.y - a.y) / 3) : 0
      const landing = 1 - ease(clamp(intro * 1.7 - order * 0.7))
      const s = mix(a.s, b.s, t)
      object.visible = s > 0.01
      object.position.set(
        mix(a.x, b.x, t),
        mix(a.y, b.y, t) + landing * 1.5,
        mix(a.z, b.z, t) + Math.sin(t * Math.PI) * travel * 1.1 + landing * 4 + lift * 0.22
      )
      object.scale.set(s * mix(a.sx ?? 1, b.sx ?? 1, t), s * mix(a.sy ?? 1, b.sy ?? 1, t), s)
    }

    for (const { state, mesh, curve, dot, offset } of links) {
      const drawn = clamp(1 - Math.abs(progress - state) * 1.6)
      mesh.visible = drawn > 0.01
      mesh.geometry.setDrawRange(0, Math.floor((mesh.geometry.index.count * drawn) / 48) * 48)
      if (dot) {
        dot.visible = drawn > 0.95 && !still
        if (dot.visible) curve.getPoint(ease((now / 1900 + offset) % 1), dot.position)
      }
    }

    const t = ease(f)
    root.rotation.x = mix(LEAN[from][0], LEAN[from + 1][0], t) - pointer.y * 0.09
    root.rotation.y = mix(LEAN[from][1], LEAN[from + 1][1], t) + pointer.x * 0.13
  }

  const draw = (now) => {
    frame = 0
    if (dead || !visible) return
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    let moving = false

    const follow = (value, goal, speed) => {
      if (still || Math.abs(goal - value) < 0.0005) return goal
      moving = true
      return value + (goal - value) * (1 - Math.exp(-speed * dt))
    }
    progress = follow(progress, still ? Math.round(target) : target, 7)
    pointer.x = follow(pointer.x, pointer.tx, 5)
    pointer.y = follow(pointer.y, pointer.ty, 5)
    for (const item of items) item.lift = follow(item.lift, item === hovered ? 1 : 0, 14)
    if (intro < 1) {
      intro = Math.min(1, intro + dt / 1.5)
      moving = true
    }

    place(now)
    stage.render()
    // requests keep travelling while the sending state is shown
    if (moving || (!still && Math.abs(progress - 3) < 0.05)) wake()
    else last = 0
  }

  function wake() {
    if (!frame && !dead && visible) frame = requestAnimationFrame(draw)
  }

  const resize = (width, height) => {
    if (!width || !height) return
    stage.resize(width, height)
    wake()
  }

  return {
    resize,
    setProgress: (value) => { target = clamp(value, 0, STATES - 1); wake() },
    setVisible: (value) => { visible = value; last = 0; wake() },
    // x and y from -0.5 to 0.5; no arguments when the pointer leaves
    setPointer: (x, y) => {
      if (still) return
      pointer.tx = x ?? 0
      pointer.ty = y ?? 0
      hovered = null
      if (x !== undefined) {
        raycaster.setFromCamera(new THREE.Vector2(x * 2, -y * 2), camera)
        const hit = raycaster.intersectObjects(hoverable, false).find((h) => h.object.parent.visible)
        hovered = hit?.object.userData.item ?? null
      }
      wake()
    },
    dispose: () => {
      dead = true
      cancelAnimationFrame(frame)
      stage.dispose()
    },
  }
}
