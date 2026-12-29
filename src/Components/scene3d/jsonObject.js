import { clamp, createStage, ease } from './stage'

// A form being filled in, as the JSON object it becomes: one key and one value tile per field.
// Never pass it a secret: a password field only gets a mask.

const ROW = 0.68
const KEY = { w: 1.75, h: 0.56 }
const VALUE = { w: 3.2, h: 0.56 }
const SLOTH = { h: 2.3, ratio: { main: 652 / 800, error: 651 / 800, success: 781 / 800 } }

const shorten = (text, max = 30) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

// view: what the camera keeps in view, see createStage; a short box needs more room around the object
export const createJsonObject = ({ canvas, still, names, view = { w: 7.4, h: 5.7, y: 0.55 } }) => {
  const stage = createStage(canvas, view)
  const { root } = stage

  const moving = [] // { object, now: {x, y, z, s, sy}, goal }
  const add = (object, start) => {
    const item = { object, now: { x: 0, y: 0, z: 0, s: 1, sy: 1, ...start } }
    item.goal = { ...item.now }
    moving.push(item)
    root.add(object)
    return item
  }

  const card = add(stage.card(5.5, 2.6), { z: -0.2 })
  const braces = [-1, 1].map((side) => add(stage.brace(side), { x: side * 2.85 }))
  const rows = names.map((name) => ({
    name,
    label: name,
    text: '',
    key: add(stage.tile(name, 'cobalt', KEY), { x: -1.68, s: 0 }),
    value: add(stage.tile('', 'pale', VALUE), { x: 0.88, s: 0 }),
  }))

  const poses = Object.fromEntries(
    Object.keys(SLOTH.ratio).map((pose) => [pose, stage.picture(`/images/brand/mascot-${pose}.webp`, () => wake())])
  )
  const sloth = add(stage.cutOut(poses.main, SLOTH.h, SLOTH.h), { x: 1.4, z: 0.2 })

  let frame = 0
  let last = 0
  let dead = false
  let visible = true
  let intro = still ? 1 : 0
  let shake = 0
  let status = 'idle'
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }

  const draw = (time) => {
    frame = 0
    if (dead || !visible) return
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016)
    last = time
    let busy = false
    const follow = (value, goal, speed) => {
      if (still || Math.abs(goal - value) < 0.0005) return goal
      busy = true
      return value + (goal - value) * (1 - Math.exp(-speed * dt))
    }

    if (intro < 1) { intro = Math.min(1, intro + dt / 1.2); busy = true }
    if (shake > 0) { shake = Math.max(0, shake - dt / 0.5); busy = true }
    pointer.x = follow(pointer.x, pointer.tx, 5)
    pointer.y = follow(pointer.y, pointer.ty, 5)

    moving.forEach(({ object, now, goal }, i) => {
      for (const prop in now) now[prop] = follow(now[prop], goal[prop], 11)
      const landing = 1 - ease(clamp(intro * 1.6 - (i / moving.length) * 0.6))
      object.visible = now.s > 0.01
      object.position.set(now.x, now.y + landing * 1.2, now.z + landing * 4)
      object.scale.set(now.s * (now.sx ?? 1), now.s * now.sy, now.s)
    })
    // a refused form shakes its head
    root.position.x = Math.sin(shake * Math.PI * 6) * shake * 0.16
    root.rotation.x = -0.3 - pointer.y * 0.1
    root.rotation.y = -0.26 + pointer.x * 0.16

    stage.render()
    if (busy) wake()
    else last = 0
  }

  function wake() {
    if (!frame && !dead && visible) frame = requestAnimationFrame(draw)
  }

  return {
    // fields: { name: text } for the fields of the form, in any order; focus: name of the field in use
    // labels: optional { name: text } written on the key tiles instead of the names
    update: ({ fields, focus, status: next, labels }) => {
      const shown = rows.filter((row) => row.name in fields)
      const height = shown.length * ROW
      const middle = -0.75
      let line = 0
      for (const row of rows) {
        const present = row.name in fields
        const y = middle + height / 2 - (line + 0.5) * ROW
        if (present) line++
        const label = labels?.[row.name] ?? row.name
        if (label !== row.label) {
          row.label = label
          row.key.object.userData.setText(shorten(label, 14)) // key tiles are narrower
        }
        const text = fields[row.name] ?? ''
        if (text !== row.text) {
          row.text = text
          row.value.object.userData.setText(shorten(text))
          row.value.object.userData.setLook(text ? 'white' : 'pale')
        }
        const lift = focus === row.name ? 0.42 : 0
        Object.assign(row.key.goal, { y, s: present ? 1 : 0, z: lift })
        // an empty value lies flat, a filled one stands out
        Object.assign(row.value.goal, { y, s: present ? 1 : 0, z: lift + (text ? 0 : -0.1) })
      }
      const tall = height + 0.42
      card.goal.y = middle
      card.goal.sy = tall / 2.6
      braces.forEach((b) => { b.goal.y = middle; b.goal.sy = (tall + 0.1) / 2.7 })

      const pose = next === 'error' || next === 'success' ? next : 'main'
      sloth.object.material.map = poses[pose]
      sloth.now.sx = SLOTH.ratio[pose]
      sloth.goal.sx = SLOTH.ratio[pose]
      sloth.goal.y = middle + tall / 2 + SLOTH.h / 2 - 0.14
      if (next === 'error' && status !== 'error' && !still) shake = 1
      status = next
      wake()
    },
    resize: (width, height) => {
      if (!width || !height) return
      stage.resize(width, height)
      wake()
    },
    setVisible: (value) => { visible = value; last = 0; wake() },
    // x and y from -0.5 to 0.5 over the scene
    setPointer: (x, y) => {
      if (still) return
      pointer.tx = clamp(x, -1, 1)
      pointer.ty = clamp(y, -0.7, 0.7)
      wake()
    },
    dispose: () => {
      dead = true
      cancelAnimationFrame(frame)
      stage.dispose()
    },
  }
}
