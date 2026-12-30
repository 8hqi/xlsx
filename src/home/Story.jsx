"use client";

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import Mascot from '../Components/Mascot'
import { COLUMNS, ROWS } from './sample'
import { useLocalePath } from '@/landing/useLocalePath'

const STEPS = [
  { id: 'convert', href: '/excel-to-json' },
  { id: 'reshape', href: '/json-structure' },
  { id: 'send', href: '/test-api' },
  { id: 'visualize', href: '/visualizer' },
]

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

// Hero and the four steps, next to a 3D scene that follows the scroll:
// the sheet of the hero becomes objects, then a nested object, requests and a graph.
const Story = () => {
  const { t, i18n } = useTranslation()
  const to = useLocalePath()
  const storyRef = useRef(null)
  const stageRef = useRef(null)
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const progressRef = useRef(0)
  const [active, setActive] = useState(0) // 0 the hero, 1 to 4 the steps
  const [status, setStatus] = useState('loading') // loading | ready | failed

  const copy = {
    convert: { title: t('home.steps.convert.title'), text: t('home.steps.convert.text'), link: t('home.steps.convert.link') },
    reshape: { title: t('home.steps.reshape.title'), text: t('home.steps.reshape.text'), link: t('home.steps.reshape.link') },
    send: { title: t('home.steps.send.title'), text: t('home.steps.send.text'), link: t('home.steps.send.link') },
    visualize: { title: t('home.steps.visualize.title'), text: t('home.steps.visualize.text'), link: t('home.steps.visualize.link') },
  }

  // where the reader is, from 0 (hero) to 4 (last step)
  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const story = storyRef.current
      const stage = stageRef.current
      if (!story || !stage) return
      const panels = [...story.querySelectorAll('[data-panel]')].map((el) => el.getBoundingClientRect())
      const view = window.innerHeight
      const beside = stage.offsetHeight > view * 0.7 // on small screens the stage sits above the text
      const line = beside ? view / 2 : (stage.offsetHeight + view) / 2
      const centers = panels.map((r) => r.top + r.height / 2)
      if (!beside) centers[0] = panels[0].bottom + stage.offsetHeight / 2

      let value = 0
      for (let i = 0; i < centers.length - 1; i++) {
        const f = clamp((line - centers[i]) / (centers[i + 1] - centers[i]), 0, 1)
        value += clamp((f - 0.22) / 0.56, 0, 1) // each state rests while its text is read
      }
      progressRef.current = value
      setActive(Math.round(value))
      sceneRef.current?.setProgress(value)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  // three.js is loaded after the page is readable; the scene is rebuilt when the language changes
  useEffect(() => {
    let cancelled = false
    let cleanUp = () => {}
    const stage = stageRef.current

    const start = async () => {
      const [{ createStoryScene }, { loadSceneFonts }] = await Promise.all([import('./storyScene'), import('../Components/scene3d/stage')])
      await loadSceneFonts()
      if (cancelled) return

      const scene = createStoryScene({
        canvas: canvasRef.current,
        labels: { columns: COLUMNS.map((c) => t(`home.demo.columns.${c}`)), group: t('home.demo.defaultKey') },
        rows: ROWS.map((row) => COLUMNS.map((c) => row[c])),
        still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      })
      sceneRef.current = scene
      scene.setProgress(progressRef.current)

      const size = new ResizeObserver(([entry]) => scene.resize(entry.contentRect.width, entry.contentRect.height))
      size.observe(canvasRef.current)
      const seen = new IntersectionObserver(([entry]) => scene.setVisible(entry.isIntersecting))
      seen.observe(stage)
      const move = (e) => {
        if (e.pointerType !== 'mouse') return
        const r = canvasRef.current.getBoundingClientRect()
        scene.setPointer((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5)
      }
      const leave = () => scene.setPointer()
      stage.addEventListener('pointermove', move)
      stage.addEventListener('pointerleave', leave)

      cleanUp = () => {
        size.disconnect()
        seen.disconnect()
        stage.removeEventListener('pointermove', move)
        stage.removeEventListener('pointerleave', leave)
        sceneRef.current = null
        scene.dispose()
      }
      setStatus('ready')
    }

    start().catch(() => { if (!cancelled) setStatus('failed') }) // no WebGL: the mascot stands in
    return () => { cancelled = true; cleanUp() }
  }, [i18n.resolvedLanguage])

  return (
    <div className="story" ref={storyRef}>
      <section className="hero" aria-labelledby="home-title" data-panel>
        <h1 id="home-title" className="hero__title">{t('home.headline')}</h1>
        <p className="hero__lead">{t('home.subtitle')}</p>
        <div className="hero__actions">
          <Link className="home-btn" href={to('/excel-to-json')}>{t('home.cta')}</Link>
          <a className="home-btn home-btn--ghost" href="#demo">{t('home.tryCta')}</a>
        </div>
        <p className="hero__privacy">{t('home.privacy')}</p>
      </section>

      <div className="stage" ref={stageRef}>
        {status === 'failed'
          ? <Mascot pose="main" motion="none" className="stage__fallback" />
          // a canvas keeps its WebGL context, so each scene gets a new one
          : <canvas key={i18n.resolvedLanguage} ref={canvasRef} className={`stage__canvas${status === 'ready' ? ' is-ready' : ''}`} aria-hidden="true" />}
        <nav className={`stage__nav${active > 0 ? ' is-shown' : ''}`} aria-label={t('home.steps.heading')}>
          {STEPS.map(({ id }, i) => (
            <a key={id} href={`#${id}`} aria-current={active === i + 1 ? 'step' : undefined}>{copy[id].title}</a>
          ))}
        </nav>
      </div>

      <section className="steps" aria-labelledby="steps-title">
        <h2 id="steps-title" className="visually-hidden">{t('home.steps.heading')}</h2>
        <ol className="steps__list">
          {STEPS.map(({ id, href }, i) => (
            <li key={id} id={id} className={`step${active === i + 1 ? ' is-active' : ''}`} data-panel>
              <h3 className="step__title"><span className="step__number">{i + 1}</span>{copy[id].title}</h3>
              <p className="step__text">{copy[id].text}</p>
              <Link className="home-link" href={to(href)}>{copy[id].link}</Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

export default Story
