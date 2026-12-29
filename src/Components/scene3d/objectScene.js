// An object of the user's data as the rows of the 3D JSON object (FormScene):
// one slot per key, the last one counts the keys left over.

export const OBJECT_SLOTS = ['k0', 'k1', 'k2', 'k3', 'k4']
// the boxes of the tools are shorter than the contact page: keep five rows and the sloth in view
export const OBJECT_FRAME = { w: 7.6, h: 6.6, y: 0.35 }

const describe = (value, t) => {
  if (Array.isArray(value)) return `[ ${value.length} ]`
  if (value && typeof value === 'object') return `{ ${t('reshape.keys', { count: Object.keys(value).length })} }`
  return value === null ? 'null' : String(value)
}

/** @returns {{ labels: object, fields: object }} for FormScene */
export const objectScene = (item, t) => {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { labels: { k0: 'value' }, fields: { k0: item === undefined ? '' : JSON.stringify(item) } }
  }
  const entries = Object.entries(item)
  const shown = entries.length > OBJECT_SLOTS.length ? entries.slice(0, OBJECT_SLOTS.length - 1) : entries
  const labels = {}
  const fields = {}
  shown.forEach(([key, value], i) => {
    labels[OBJECT_SLOTS[i]] = key
    fields[OBJECT_SLOTS[i]] = describe(value, t)
  })
  if (shown.length < entries.length) {
    const last = OBJECT_SLOTS[OBJECT_SLOTS.length - 1]
    labels[last] = '…'
    fields[last] = `+ ${t('reshape.keys', { count: entries.length - shown.length })}`
  }
  return { labels, fields }
}
