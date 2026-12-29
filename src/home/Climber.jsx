"use client";

import React, { useEffect, useRef } from 'react'
import './climber.css'

// The sloth climbs down a rope tied to the page to keep up with the reader, back up when
// they scroll up, then walks along the JSON card of the example and sits on it.
// Once that is out of sight, it comes back on top of the closing block, from the side to the middle.
// All poses are in mascot-moves.webp: 12 cells, feet on the same line.
const CELLS = 12
const CLIMB = [0, 1, 2, 3]
const HANG = 4
const SLEEP = 5
const WALK = [6, 7, 8, 9]
const WAVE = 10
const SIT = 11

const ROPE_AT = 56 / 260 // where the rope and the ground line are in a cell
const FEET_AT = 320 / 380
const WIDE = '(min-width: 64rem)'

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const mod = (v, n) => ((v % n) + n) % n

const Climber = () => {
  const layerRef = useRef(null)
  const ropeRef = useRef(null)
  const lineRef = useRef(null)
  const slothRef = useRef(null)

  useEffect(() => {
    const layer = layerRef.current
    const rope = ropeRef.current
    const line = lineRef.current
    const sloth = slothRef.current
    const home = layer.parentElement
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let path = null
    let at = null // distance along the path: down the rope, then along the card
    let closing = false // on the closing block, where `at` counts from outside the screen
    let step = 0
    let way = 1
    let frame = 0
    let last = 0
    let timers = []

    // everything is measured from the top of the page and from its end side
    const measure = () => {
      const page = home.getBoundingClientRect()
      const rtl = getComputedStyle(home).direction === 'rtl'
      const fromEnd = (r) => (rtl ? r.left - page.left : page.right - r.right)
      const wide = window.matchMedia(WIDE).matches
      const width = sloth.offsetWidth
      const height = sloth.offsetHeight
      const story = home.querySelector('.story').getBoundingClientRect()
      const card = home.querySelector('.demo > .code').getBoundingClientRect()

      let top = 0
      let bottom = story.bottom - page.top - height * 0.3
      let ropeEnd = width * 0.95
      let walk = 0
      if (wide) {
        bottom = card.top - page.top
        // by the edge of the screen, clear of the scene
        ropeEnd = Math.min(fromEnd(card) + width * 0.5, width * 1.1)
        // stop before the file name of the card, and before the title above it
        const title = document.createRange()
        title.selectNodeContents(home.querySelector('#demo-title'))
        const text = title.getBoundingClientRect()
        const limit = rtl
          ? Math.min(card.right - width * 1.2, text.left - width * 0.6) - page.left
          : page.right - Math.max(card.left + width * 1.2, text.right + width * 0.6)
        walk = Math.max(0, limit - (ropeEnd - width * (0.5 - ROPE_AT)))
      } else {
        top = home.querySelector('.steps').getBoundingClientRect().top - page.top
      }
      // on large screens the card is far from the rope: a tightrope leads to it
      const gap = wide ? fromEnd(card) : 0
      line.hidden = gap < width * 0.8
      line.style.top = `${bottom}px`
      line.style.width = `${gap + 4}px`

      const block = home.querySelector('.closing').getBoundingClientRect().top - page.top
      path = {
        block,
        middle: page.width / 2 + width / 2,
        gone: bottom + height * 0.17, // the page is past the first path from here
        pageHeight: page.height,
        rtl, wide, width, height, pageWidth: page.width, top, bottom, ropeEnd, walk,
        first: top + height * (wide ? 1.4 : 1), // below the header
      }
      rope.style.top = `${top}px`
      rope.style.height = `${bottom - top + (wide ? 0 : height * 0.2)}px`
      rope.style.left = `${rtl ? ropeEnd : page.width - ropeEnd}px`
    }

    // where the reader is on the path
    const goal = () => {
      const view = window.innerHeight
      const scrolled = -home.getBoundingClientRect().top
      const { top, bottom, first, walk, wide } = path
      const through = clamp(scrolled / Math.max(1, bottom - view), 0, 1)
      const feet = scrolled + view * (wide ? 0.42 + through * 0.18 : 0.8)
      if (feet <= bottom || !walk) return clamp(feet, Math.min(first, bottom), bottom)
      return bottom + clamp((feet - bottom) / clamp(walk * 0.55, view * 0.3, view * 0.42), 0, 1) * walk
    }

    // the same for the closing block; below zero while the first path is still in sight
    const closingGoal = () => {
      const view = window.innerHeight
      const scrolled = -home.getBoundingClientRect().top
      const { block, gone, middle, pageHeight } = path
      const begin = Math.min(view * 0.92, block - gone)
      const highest = block - (pageHeight - view) // where the block is at the end of the page
      const stop = Math.min(begin - 60, Math.max(view * 0.4, highest + 10))
      return Math.min(1, (begin - (block - scrolled)) / (begin - stop)) * middle
    }

    const onGround = () => closing || at > path.bottom

    const show = (cell) => {
      const { rtl, width, height, pageWidth, bottom, ropeEnd, block } = path
      const walking = onGround()
      const anchor = walking ? 0.5 : ROPE_AT
      const start = closing ? -width / 2 : ropeEnd - width * (0.5 - ROPE_AT)
      const end = walking ? start + at - (closing ? 0 : bottom) : ropeEnd
      const ground = closing ? block : Math.min(at, bottom)
      const x = rtl ? end : pageWidth - end
      // drawn facing the text on the rope, and facing right on the ground
      const faces = WALK.includes(cell) ? -way * (rtl ? -1 : 1) : rtl ? -1 : 1
      sloth.style.transformOrigin = `${anchor * 100}% 0`
      sloth.style.transform = `translate(${x - anchor * width}px, ${ground - height * FEET_AT}px) scaleX(${faces})`
      sloth.style.backgroundPositionX = `${(cell / (CELLS - 1)) * 100}%`
    }

    const rest = () => {
      const { bottom, walk } = path
      timers.forEach(clearTimeout)
      if (closing) {
        timers = [setTimeout(() => show(WAVE), 250)]
        if (at >= path.middle - 1) timers.push(setTimeout(() => show(SIT), 3000))
      } else if (at > bottom) {
        timers = [setTimeout(() => show(at >= bottom + walk - 1 ? SIT : WAVE), 250)]
      } else {
        timers = [setTimeout(() => show(HANG), 500), setTimeout(() => show(SLEEP), 7000)]
      }
    }

    const tick = (now) => {
      frame = 0
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
      last = now
      const view = window.innerHeight
      const across = closingGoal()
      if (!closing && across > 0) {
        closing = true
        at = 0
      } else if (closing && across <= 0 && (at < path.width * 0.12 || path.block + home.getBoundingClientRect().top > view)) {
        closing = false
        at = goal()
        show(onGround() ? SIT : HANG)
      }
      const to = closing ? Math.max(0, across) : goal()
      // after a jump, come back in from just outside the screen
      if (!closing && Math.abs(to - at) > view * 1.3) at = to - Math.sign(to - at) * view * 0.8

      const gap = to - at
      if (Math.abs(gap) < 0.6) {
        at = to
        last = 0
        rest()
        return
      }
      timers.forEach(clearTimeout)
      let move = gap * (1 - Math.exp(-(closing && gap < 0 ? 9 : 4.5) * dt))
      // a stroll to the middle, whatever the speed of the scroll
      if (closing) move = Math.min(move, path.width * 2.6 * dt)
      at += move
      way = Math.sign(move)
      const walking = onGround()
      // the limbs follow the distance covered, but never faster than the eye can read
      step += way * Math.min(Math.abs(move) / (path.width * (walking ? 0.22 : 0.16)), 11 * dt)
      show(walking ? WALK[mod(Math.floor(step * way), 4)] : CLIMB[mod(-Math.floor(step), 4)])
      frame = requestAnimationFrame(tick)
    }

    const wake = () => { if (!frame && !still) frame = requestAnimationFrame(tick) }

    const settle = () => {
      measure()
      if (at === null || still) {
        closing = !still && closingGoal() > 0
        at = still ? path.first : closing ? 0 : goal()
        show(onGround() ? WAVE : HANG)
        layer.classList.add('is-ready')
      } else {
        at = Math.min(at, closing ? path.middle : path.bottom + path.walk)
        show(onGround() ? WAVE : HANG)
      }
      wake()
    }

    const size = new ResizeObserver(settle) // also fires once now, and when fonts or language change the layout
    size.observe(home)
    if (!still) window.addEventListener('scroll', wake, { passive: true })
    return () => {
      size.disconnect()
      window.removeEventListener('scroll', wake)
      cancelAnimationFrame(frame)
      timers.forEach(clearTimeout)
    }
  }, [])

  return (
    <div className="climber" ref={layerRef} aria-hidden="true">
      <span className="climber__rope" ref={ropeRef} />
      <span className="climber__line" ref={lineRef} hidden />
      <span className="climber__sloth" ref={slothRef} />
    </div>
  )
}

export default Climber
