import { clamp, createStage, ease } from './stage'

// A sheet whose cells spell 404. Cells rise under the pointer.

const DIGITS = {
  4: ['1.1', '1.1', '111', '..1', '..1'],
  0: ['111', '1.1', '1.1', '1.1', '111'],
}
const COLS = 13
const ROWS = 7
const PITCH = 0.64
const MIDDLE = -0.95

// which number, if any, a cell belongs to
const digitAt = (c, r) => {
  const slot = Math.floor((c - 1) / 4)
  const digit = '404'[slot]
  return DIGITS[digit]?.[r - 1]?.[(c - 1) % 4] === '1' ? digit : null
}

export const createMissingSheet = ({ canvas, still }) => {
  const stage = createStage(canvas, { w: 10.1, h: 7.5, y: 0.3 })
  const { root } = stage

  const pieces = []
  const add = (object, x, y, z, order, soft = true) => {
    pieces.push({ object, x, y, z, order, soft, lift: 0 })
    root.add(object)
  }
  const cellX = (c) => (c - (COLS - 1) / 2) * PITCH + 0.2
  const cellY = (r) => MIDDLE + ((ROWS - 1) / 2 - r) * PITCH

  for (let c = 0; c < COLS; c++) {
    add(stage.tile('ABCDEFGHIJKLM'[c], 'pale', { w: 0.58, h: 0.32, d: 0.1, size: 36 }), cellX(c), cellY(-0.8), -0.05, c / COLS, false)
    for (let r = 0; r < ROWS; r++) {
      const digit = digitAt(c, r)
      const look = digit === '0' ? 'ochre' : digit ? 'cobalt' : 'white'
      const depth = digit ? 0.6 : 0.2
      add(stage.block(0.58, 0.58, depth, look), cellX(c), cellY(r), depth / 2 - 0.1, (c / COLS) * 0.6 + (digit ? 0.4 : 0))
    }
  }
  for (let r = 0; r < ROWS; r++) {
    add(stage.tile(String(r + 1), 'pale', { w: 0.4, h: 0.58, d: 0.1, size: 36 }), cellX(-0.86), cellY(r), -0.05, 0, false)
  }

  const height = 2.3
  const sloth = stage.cutOut(stage.picture('/images/brand/mascot-error.webp', () => wake()), (height * 651) / 800, height)
  add(sloth, 1.9, cellY(-0.8) + 0.16 + height / 2 - 0.14, 0.2, 1, false)

  let frame = 0
  let last = 0
  let dead = false
  let visible = true
  let intro = still ? 1 : 0
  let near = null // where the pointer is on the sheet
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }

  const draw = (time) => {
    frame = 0
    if (dead || !visible) return
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016)
    last = time
    let busy = false
    const follow = (value, goal, speed) => {
      if (Math.abs(goal - value) < 0.0005) return goal
      busy = true
      return value + (goal - value) * (1 - Math.exp(-speed * dt))
    }
    if (intro < 1) { intro = Math.min(1, intro + dt / 1.6); busy = true }
    pointer.x = follow(pointer.x, pointer.tx, 5)
    pointer.y = follow(pointer.y, pointer.ty, 5)

    for (const piece of pieces) {
      const { object, x, y, z, order, soft } = piece
      const reach = near && soft ? clamp(1 - Math.hypot(near.x - x, near.y - y) / 1.7) : 0
      piece.lift = follow(piece.lift, reach * reach * 0.8, 10)
      const landing = 1 - ease(clamp(intro * 1.8 - order * 0.8))
      object.position.set(x, y + landing * 1.2, z + piece.lift + landing * 4)
    }
    root.rotation.x = -0.4 - pointer.y * 0.08
    root.rotation.y = -0.28 + pointer.x * 0.12

    stage.render()
    if (busy) wake()
    else last = 0
  }

  function wake() {
    if (!frame && !dead && visible) frame = requestAnimationFrame(draw)
  }

  return {
    resize: (width, height) => {
      if (!width || !height) return
      stage.resize(width, height)
      wake()
    },
    setVisible: (value) => { visible = value; last = 0; wake() },
    setPointer: (x, y) => {
      if (still) return
      const inside = Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5
      near = inside ? stage.pointAt(x, y) : null
      pointer.tx = clamp(x, -0.5, 0.5)
      pointer.ty = clamp(y, -0.5, 0.5)
      wake()
    },
    dispose: () => {
      dead = true
      cancelAnimationFrame(frame)
      stage.dispose()
    },
  }
}
