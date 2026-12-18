import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import './team-avatars.css'

type ActivitySnapshot = {
  title: string
  detail?: string
  durationMs?: number
}

type CharacterId = 'ino' | 'wiro' | 'prima' | 'tari'
type Mood = 'idle' | 'happy' | 'surprised' | 'cozy'

type Props = {
  running: boolean
  stage: number
  pendingCount: number
  stockoutCount?: number
  criticalCount?: number
  lowCount?: number
  latestActivity?: ActivitySnapshot
  onReview?: () => void
  onInspectInventory?: () => void
}

type CharacterDef = {
  id: CharacterId
  name: string
  role: string
  cx: number
  pct: number
  popPct: number
  popTail: string
  dy: number
  accent: string
  skinA: string
  skinB: string
  skinShadow: string
  hairA: string
  hairB: string
  hairHi: string
  outfitA: string
  outfitB: string
  waveSide: 'left' | 'right'
  jobLine: string
  poke: string
  dropLine: string
}

const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'ino',
    name: 'Ino',
    role: 'Inventory',
    cx: 96,
    pct: 16,
    popPct: 19,
    popTail: '38%',
    dy: 10,
    accent: '#2E9E6B',
    skinA: '#F7D4B4',
    skinB: '#E7B68E',
    skinShadow: '#CF966B',
    hairA: '#352C26',
    hairB: '#221C18',
    hairHi: '#5A4A3F',
    outfitA: '#34AC76',
    outfitB: '#238257',
    waveSide: 'right',
    jobLine: 'Cek rak dulu.',
    poke: 'Santai dong!',
    dropLine: 'Balik ngecek rak.',
  },
  {
    id: 'wiro',
    name: 'Wiro',
    role: 'Warehouse',
    cx: 232,
    pct: 38.67,
    popPct: 38.67,
    popTail: '50%',
    dy: 4,
    accent: '#3B7DDD',
    skinA: '#D9A076',
    skinB: '#BE8257',
    skinShadow: '#A26940',
    hairA: '#5A3823',
    hairB: '#3D2415',
    hairHi: '#784E34',
    outfitA: '#4989E6',
    outfitB: '#2F68BC',
    waveSide: 'right',
    jobLine: 'Dus aman, bos.',
    poke: 'Pelan, dusnya!',
    dropLine: 'Aman, jagain dus.',
  },
  {
    id: 'prima',
    name: 'Prima',
    role: 'Procurement',
    cx: 368,
    pct: 61.33,
    popPct: 61.33,
    popTail: '50%',
    dy: 9,
    accent: '#E5732B',
    skinA: '#F1C7A2',
    skinB: '#DEA87D',
    skinShadow: '#C38B60',
    hairA: '#FFF4E8',
    hairB: '#E9DAC6',
    hairHi: '#FFFFFF',
    outfitA: '#ED7F3B',
    outfitB: '#CC5E1B',
    waveSide: 'right',
    jobLine: 'Draft PO siap.',
    poke: 'Bentar, PO-nya!',
    dropLine: 'Siap lanjut draft.',
  },
  {
    id: 'tari',
    name: 'Tari',
    role: 'Store Ops',
    cx: 504,
    pct: 84,
    popPct: 81,
    popTail: '62%',
    dy: 12,
    accent: '#8A5CE0',
    skinA: '#FBE0C8',
    skinB: '#ECC2A0',
    skinShadow: '#D5A47E',
    hairA: '#462C1E',
    hairB: '#2B1A11',
    hairHi: '#6A4430',
    outfitA: '#976CE8',
    outfitB: '#7244C6',
    waveSide: 'left',
    jobLine: 'Grafik aman!',
    poke: 'Kacamataku!',
    dropLine: 'Sip, balik pantau.',
  },
]

const STAGE_TO_CHAR: readonly number[] = [0, 3, 1, 2, 2]
const INK = '#2B211C'

type SpringVal = { v: number; d: number }
type CharPhysics = {
  px: SpringVal
  py: SpringVal
  fx: SpringVal
  fy: SpringVal
  hx: SpringVal
  hy: SpringVal
  tilt: SpringVal
  lean: SpringVal
  lift: SpringVal
  dragX: SpringVal
  dragY: SpringVal
  sx: SpringVal
  sy: SpringVal
}

const mkSpring = (v = 0): SpringVal => ({ v, d: 0 })
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

function stepSpring(s: SpringVal, target: number, k: number, damp: number, dt: number) {
  s.d = (s.d + (target - s.v) * k * dt) * Math.pow(damp, dt)
  s.v += s.d
  return s.v
}

function getJakartaHour() {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date()),
  )
}

function getDayMood(hour: number) {
  if (hour >= 5 && hour < 11) {
    return { wallA: '#EEF4FC', wallB: '#FAF7F1', winA: '#D9ECFF', winB: '#F2F8FF', sun: '#FFF2CC', sunOp: 0.56, lampOp: 0.1 }
  }
  if (hour >= 11 && hour < 16) {
    return { wallA: '#F1F6FC', wallB: '#FAF8F4', winA: '#D7EBFF', winB: '#EFF6FF', sun: '#FFF9E8', sunOp: 0.48, lampOp: 0.07 }
  }
  if (hour >= 16 && hour < 19) {
    return { wallA: '#F6F0EA', wallB: '#FBF5EE', winA: '#F3DFCE', winB: '#FBF1E6', sun: '#FFE0BC', sunOp: 0.54, lampOp: 0.3 }
  }
  return { wallA: '#EEF2F8', wallB: '#F8F4EE', winA: '#D1DCEA', winB: '#E7EDF6', sun: '#FFE6B8', sunOp: 0.3, lampOp: 0.52 }
}

export function TeamAvatars({
  running,
  stage,
  pendingCount,
  stockoutCount,
  criticalCount,
  latestActivity,
  onReview,
  onInspectInventory,
}: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [relayIdx, setRelayIdx] = useState(0)
  const [bubble, setBubble] = useState<{ idx: number; text: string } | null>(null)
  const [blinkMap, setBlinkMap] = useState<Partial<Record<CharacterId, boolean>>>({})
  const [moodMap, setMoodMap] = useState<Partial<Record<CharacterId, Mood>>>({})
  const [wavingMap, setWavingMap] = useState<Partial<Record<CharacterId, boolean>>>({})

  // Interaksi properti & elemen gantung
  const [plantRustle, setPlantRustle] = useState(false)
  const [mugHot, setMugHot] = useState(false)
  const [boxOpen, setBoxOpen] = useState(false)
  const [tabletBoost, setTabletBoost] = useState(false)
  const [lampBright, setLampBright] = useState(false)
  const [tagBoing, setTagBoing] = useState(false)
  const [clipBoing, setClipBoing] = useState(false)

  const rigRefs = useRef<(SVGGElement | null)[]>([])
  const headRefs = useRef<(SVGGElement | null)[]>([])
  const faceRefs = useRef<(SVGGElement | null)[]>([])
  const hairRefs = useRef<(SVGGElement | null)[]>([])
  const pupilRefs = useRef<(SVGGElement | null)[]>([])
  const bgParallaxRef = useRef<SVGGElement | null>(null)
  const sceneRef = useRef<HTMLDivElement | null>(null)

  const mouseRef = useRef({ x: 0, y: 0, lastMove: 0 })
  const glanceRef = useRef({ nextAt: 0, dirX: 0, dirY: 0 })
  const dragRef = useRef<{ idx: number; startX: number; startY: number; dx: number; dy: number; moved: boolean } | null>(null)
  const clickStreakRef = useRef<{ idx: number; count: number; lastAt: number }>({ idx: -1, count: 0, lastAt: 0 })
  const timersRef = useRef<number[]>([])
  const enteredRef = useRef<boolean[]>(CHARACTERS.map(() => false))

  const physRef = useRef<CharPhysics[]>(
    CHARACTERS.map(() => ({
      px: mkSpring(),
      py: mkSpring(),
      fx: mkSpring(),
      fy: mkSpring(),
      hx: mkSpring(),
      hy: mkSpring(),
      tilt: mkSpring(),
      lean: mkSpring(),
      lift: mkSpring(52),
      dragX: mkSpring(),
      dragY: mkSpring(),
      sx: mkSpring(0.92),
      sy: mkSpring(1.08),
    })),
  )

  const safeStage = clamp(Math.floor(Number.isFinite(stage) ? stage : 0), 0, STAGE_TO_CHAR.length - 1)
  const stageCharIdx = STAGE_TO_CHAR[safeStage]
  const dayMood = useMemo(() => getDayMood(getJakartaHour()), [])
  const urgentCount = stockoutCount !== undefined && criticalCount !== undefined ? stockoutCount + criticalCount : 0

  const activeIdx = hoveredIdx !== null ? hoveredIdx : running ? stageCharIdx : relayIdx

  const focusIdxRef = useRef(activeIdx)
  const hoverRef = useRef(hoveredIdx)
  const moodRef = useRef(moodMap)
  const runningRef = useRef(running)

  useEffect(() => {
    focusIdxRef.current = activeIdx
    hoverRef.current = hoveredIdx
    moodRef.current = moodMap
    runningRef.current = running
  }, [activeIdx, hoveredIdx, moodMap, running])

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
    return id
  }

  useEffect(() => () => timersRef.current.forEach((id) => window.clearTimeout(id)), [])

  const impulseBounce = (idx: number, squash = 0.08, hopVel = -4.2) => {
    const p = physRef.current[idx]
    if (!p) return
    p.sy.v = 1 - squash
    p.sx.v = 1 + squash * 0.8
    p.lift.d += hopVel
  }

  const triggerWave = (idx: number, duration = 900) => {
    const id = CHARACTERS[idx].id
    setWavingMap((w) => ({ ...w, [id]: true }))
    scheduleTimeout(() => setWavingMap((w) => ({ ...w, [id]: false })), duration)
  }

  const sayOnce = (idx: number, text: string, mood: Mood = 'happy', duration = 1750) => {
    const id = CHARACTERS[idx].id
    setRelayIdx(idx)
    setBubble({ idx, text })
    setMoodMap((m) => ({ ...m, [id]: mood }))
    scheduleTimeout(() => {
      setBubble((b) => (b && b.idx === idx && b.text === text ? null : b))
      setMoodMap((m) => (m[id] === mood ? { ...m, [id]: 'idle' } : m))
    }, duration)
  }

  // Entrance + estafet sapaan bergantian (1 balon saja per giliran)
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      CHARACTERS.forEach((_, idx) => {
        enteredRef.current[idx] = true
        physRef.current[idx].lift.v = 0
        physRef.current[idx].sx.v = 1
        physRef.current[idx].sy.v = 1
      })
      return
    }

    CHARACTERS.forEach((char, idx) => {
      scheduleTimeout(() => {
        enteredRef.current[idx] = true
        const p = physRef.current[idx]
        p.lift.d = -7
        p.sx.v = 1.07
        p.sy.v = 0.93
        triggerWave(idx, 950)
      }, 130 + idx * 140)
    })

    const lines = CHARACTERS.map((c, idx) =>
      idx === 2 && pendingCount > 0 ? `${pendingCount} draft PO siap.` : c.jobLine,
    )

    let step = 0
    const runRelay = () => {
      if (runningRef.current || hoverRef.current !== null || dragRef.current !== null || document.hidden) return
      const idx = step % CHARACTERS.length
      impulseBounce(idx, 0.055, -2.8)
      sayOnce(idx, lines[idx], 'happy', 2100)
      step += 1
    }

    const firstTimer = scheduleTimeout(runRelay, 760)
    const loopTimer = window.setInterval(runRelay, 2550)
    return () => {
      window.clearTimeout(firstTimer)
      window.clearInterval(loopTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Saat analisis berjalan, tampilkan ringkas tugas karakter aktif
  useEffect(() => {
    if (!running) return
    const detail = latestActivity?.detail?.trim()
    const text = detail
      ? detail.length > 34
        ? `${detail.slice(0, 34)}…`
        : detail
      : CHARACTERS[stageCharIdx].jobLine
    sayOnce(stageCharIdx, text, 'happy', 2200)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, stageCharIdx, latestActivity?.detail])

  // Kedip natural
  useEffect(() => {
    const localTimers: number[] = []
    CHARACTERS.forEach((c, i) => {
      const blinkOnce = (nextDelay: number, doubleChance = true) => {
        const t = window.setTimeout(() => {
          setBlinkMap((p) => ({ ...p, [c.id]: true }))
          const closeT = window.setTimeout(() => {
            setBlinkMap((p) => ({ ...p, [c.id]: false }))
            if (doubleChance && Math.random() < 0.22) blinkOnce(135, false)
            else blinkOnce(2600 + Math.random() * 3600, true)
          }, 115)
          localTimers.push(closeT)
        }, nextDelay)
        localTimers.push(t)
      }
      blinkOnce(1400 + i * 740 + Math.random() * 1200)
    })
    return () => localTimers.forEach((id) => window.clearTimeout(id))
  }, [])

  const handleClickChar = (idx: number) => {
    const char = CHARACTERS[idx]
    const now = performance.now()
    const streak = clickStreakRef.current

    if (streak.idx === idx && now - streak.lastAt < 1050) streak.count += 1
    else {
      streak.idx = idx
      streak.count = 1
    }
    streak.lastAt = now

    if (streak.count >= 3) {
      streak.count = 0
      impulseBounce(idx, 0.13, -6.4)
      sayOnce(idx, char.poke, 'surprised', 1500)
    } else {
      impulseBounce(idx, 0.08, -4.4)
      triggerWave(idx, 900)
      sayOnce(idx, char.jobLine, 'happy', 1500)
    }
  }

  const handleClickCharRef = useRef(handleClickChar)
  useEffect(() => {
    handleClickCharRef.current = handleClickChar
  })

  // Spring physics 60fps
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') mouseRef.current = { x: e.clientX, y: e.clientY, lastMove: performance.now() }
      const d = dragRef.current
      if (!d) return
      const rx = e.clientX - d.startX
      const ry = e.clientY - d.startY
      if (!d.moved && Math.hypot(rx, ry) > 6) {
        d.moved = true
        setMoodMap((m) => ({ ...m, [CHARACTERS[d.idx].id]: 'surprised' }))
        setBubble({ idx: d.idx, text: 'Waduh, ditarik!' })
      }
      if (d.moved) {
        d.dx = clamp(rx * 0.52, -26, 26)
        d.dy = clamp(ry * 0.36, -13, 6)
      }
    }

    const onPointerUp = () => {
      const d = dragRef.current
      if (!d) return
      dragRef.current = null
      const idx = d.idx
      if (d.moved) {
        const p = physRef.current[idx]
        if (p) {
          p.sy.v = 0.89
          p.sx.v = 1.09
          p.lift.d -= 3.8
        }
        sayOnce(idx, CHARACTERS[idx].dropLine, 'happy', 1350)
      } else {
        handleClickCharRef.current(idx)
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)

    let raf = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(2, (now - last) / 16.667)
      last = now

      const rect = sceneRef.current?.getBoundingClientRect()
      const mouseRecent = now - mouseRef.current.lastMove < 2600
      const focusIdx = focusIdxRef.current
      const hIdx = hoverRef.current

      if (!mouseRecent && now > glanceRef.current.nextAt) {
        glanceRef.current = { nextAt: now + 2400 + Math.random() * 2000, dirX: 0, dirY: 0.06 }
      }

      if (bgParallaxRef.current && rect && mouseRecent) {
        const relX = clamp(((mouseRef.current.x - rect.left) / rect.width - 0.5) * -7, -4.2, 4.2)
        bgParallaxRef.current.setAttribute('transform', `translate(${relX.toFixed(2)}, 0)`)
      }

      CHARACTERS.forEach((char, idx) => {
        const rig = rigRefs.current[idx]
        const head = headRefs.current[idx]
        const face = faceRefs.current[idx]
        const hair = hairRefs.current[idx]
        const pupil = pupilRefs.current[idx]
        if (!rig || !head || !face || !hair || !pupil) return

        const dragging = dragRef.current?.idx === idx && dragRef.current.moved ? dragRef.current : null
        let nx = 0
        let ny = 0

        if (dragging) {
          nx = clamp(dragging.dx / 24, -1, 1)
          ny = -0.25
        } else if (mouseRecent && rect) {
          const sx = rect.left + (char.cx / 600) * rect.width
          const sy = rect.top + ((124 + char.dy) / 260) * rect.height
          const dx = mouseRef.current.x - sx
          const dy = mouseRef.current.y - sy
          const dist = Math.hypot(dx, dy)
          const strength = Math.min(1, dist / 220)
          nx = (dx / (dist || 1)) * strength
          ny = (dy / (dist || 1)) * strength
        } else if (idx !== focusIdx) {
          // Teman-teman otomatis menoleh ke arah karakter yang lagi jelasin tugasnya
          const diff = focusIdx - idx
          nx = Math.sign(diff) * Math.min(0.92, 0.58 + Math.abs(diff) * 0.14)
          ny = 0.04
        } else {
          nx = glanceRef.current.dirX
          ny = glanceRef.current.dirY
        }

        const p = physRef.current[idx]
        const mood = moodRef.current[char.id]
        const isHot = hIdx === idx || focusIdx === idx
        const targetLift = !enteredRef.current[idx]
          ? 52
          : mood === 'surprised'
            ? -9
            : mood === 'happy'
              ? -5.5
              : isHot
                ? -2.8
                : 0
        const talkBob = focusIdx === idx ? Math.sin(now / 160 + idx) * 1.2 : 0
        const targetLean = dragging
          ? clamp(dragging.dx * 0.22, -6.5, 6.5)
          : nx * 1.7 + (idx !== focusIdx ? Math.sign(focusIdx - idx) * 1.2 : 0)

        const px = stepSpring(p.px, nx * 2.1, 0.22, 0.62, dt)
        const py = stepSpring(p.py, ny * 1.5, 0.22, 0.62, dt)
        const fx = stepSpring(p.fx, nx * 2.8, 0.1, 0.72, dt)
        const fy = stepSpring(p.fy, ny * 1.9, 0.1, 0.72, dt)
        const hx = stepSpring(p.hx, nx * 1.6, 0.088, 0.74, dt)
        const hy = stepSpring(p.hy, ny * 0.9 + talkBob * 0.4, 0.088, 0.74, dt)
        const tilt = stepSpring(p.tilt, nx * 3.4 + (mood === 'surprised' ? -3.4 : mood === 'cozy' ? 2.5 : 0), 0.09, 0.74, dt)
        const lean = stepSpring(p.lean, targetLean, 0.075, 0.78, dt)
        const lift = stepSpring(p.lift, targetLift, enteredRef.current[idx] ? 0.13 : 0.1, 0.69, dt)
        const dragX = stepSpring(p.dragX, dragging ? dragging.dx : 0, dragging ? 0.28 : 0.14, dragging ? 0.6 : 0.68, dt)
        const dragY = stepSpring(p.dragY, dragging ? dragging.dy : 0, dragging ? 0.28 : 0.14, dragging ? 0.6 : 0.68, dt)
        const sx = stepSpring(p.sx, 1, 0.18, 0.64, dt)
        const sy = stepSpring(p.sy, 1, 0.18, 0.64, dt)

        rig.setAttribute(
          'transform',
          `translate(${(char.cx + dragX).toFixed(2)}, ${(214 + lift + dragY).toFixed(2)}) rotate(${lean.toFixed(2)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) translate(0, ${-214 + char.dy})`,
        )
        head.setAttribute('transform', `translate(${hx.toFixed(2)}, ${(hy + talkBob).toFixed(2)}) rotate(${tilt.toFixed(2)}, 0, 146)`)
        face.setAttribute('transform', `translate(${fx.toFixed(2)}, ${fy.toFixed(2)})`)
        hair.setAttribute('transform', `translate(${(-fx * 0.18).toFixed(2)}, ${(-fy * 0.12).toFixed(2)})`)
        pupil.setAttribute('transform', `translate(${px.toFixed(2)}, ${py.toFixed(2)})`)
      })

      raf = window.requestAnimationFrame(tick)
    }

    raf = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }
  }, [])

  const handlePointerDownChar = (e: ReactPointerEvent<SVGGElement>, idx: number) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    dragRef.current = { idx, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false }
  }

  return (
    <div
      ref={sceneRef}
      className="tv-scene"
      onMouseLeave={() => setHoveredIdx(null)}
      aria-label="Tim AI JagaRak menyambut di Beranda"
    >
      <svg viewBox="0 0 600 260" className="tv-svg" role="img" aria-label="Animasi sambutan Ino, Wiro, Prima, dan Tari">
        <defs>
          <linearGradient id={`${uid}-wall`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={dayMood.wallA} />
            <stop offset="56%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={dayMood.wallB} />
          </linearGradient>
          <linearGradient id={`${uid}-win`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={dayMood.winA} />
            <stop offset="100%" stopColor={dayMood.winB} />
          </linearGradient>
          <radialGradient id={`${uid}-sun`} cx="16%" cy="10%" r="60%">
            <stop offset="0%" stopColor={dayMood.sun} stopOpacity={dayMood.sunOp} />
            <stop offset="100%" stopColor={dayMood.sun} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-lamp`} cx="50%" cy="14%" r="60%">
            <stop offset="0%" stopColor="#FFEAB5" stopOpacity={lampBright ? Math.min(0.82, dayMood.lampOp + 0.3) : dayMood.lampOp} />
            <stop offset="100%" stopColor="#FFEAB5" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-dtop`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FAF5EE" />
            <stop offset="100%" stopColor="#EBE0D0" />
          </linearGradient>
          <linearGradient id={`${uid}-dfront`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FAF6F0" />
            <stop offset="100%" stopColor="#FFFFFF" />
          </linearGradient>

          {CHARACTERS.map((c) => (
            <g key={`defs-${c.id}`}>
              <radialGradient id={`${uid}-${c.id}-skin`} cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor={c.skinA} />
                <stop offset="100%" stopColor={c.skinB} />
              </radialGradient>
              <linearGradient id={`${uid}-${c.id}-hair`} x1="0" y1="0" x2="0.16" y2="1">
                <stop offset="0%" stopColor={c.hairA} />
                <stop offset="100%" stopColor={c.hairB} />
              </linearGradient>
              <linearGradient id={`${uid}-${c.id}-outfit`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c.outfitA} />
                <stop offset="100%" stopColor={c.outfitB} />
              </linearGradient>
              <radialGradient id={`${uid}-${c.id}-glow`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={c.accent} stopOpacity="0.22" />
                <stop offset="100%" stopColor={c.accent} stopOpacity="0" />
              </radialGradient>
            </g>
          ))}
        </defs>

        <rect width="600" height="260" fill={`url(#${uid}-wall)`} />
        <rect width="600" height="218" fill={`url(#${uid}-sun)`} />

        <g ref={bgParallaxRef}>
          <path
            d="M 28 216 L 28 70 C 28 32 54 16 98 16 C 142 16 168 32 168 70 L 168 216 Z"
            fill={`url(#${uid}-win)`}
            opacity="0.46"
          />
          <line x1="98" y1="18" x2="98" y2="214" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.76" />
          <line x1="30" y1="118" x2="166" y2="118" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.76" />
          <polygon points="46,24 152,24 268,214 114,214" fill={dayMood.sun} opacity={dayMood.sunOp * 0.2} />

          <circle className="tv-mote" cx="118" cy="76" r="2.6" fill="#FFFFFF" />
          <circle className="tv-mote m2" cx="242" cy="96" r="2" fill="#FFF7DC" />
          <circle className="tv-mote m3" cx="426" cy="84" r="2.3" fill="#FFF7DC" />

          {/* Elemen gantung 1: paperclip mungil */}
          <g
            className={`tv-hang-clip tv-prop-btn ${clipBoing ? 'is-boing' : ''}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setClipBoing(false)
              window.requestAnimationFrame(() => setClipBoing(true))
              sayOnce(0, 'Cek rak dulu.', 'happy', 1400)
              scheduleTimeout(() => setClipBoing(false), 780)
            }}
          >
            <line x1="196" y1="0" x2="196" y2="28" stroke="#C6D0DE" strokeWidth="1.2" />
            <rect x="192" y="28" width="8" height="16" rx="4" fill="none" stroke="#8FA0B5" strokeWidth="1.5" />
          </g>

          {/* Elemen gantung 2: sticky tag PO */}
          <g
            className={`tv-hang-tag tv-prop-btn ${tagBoing ? 'is-boing' : ''}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setTagBoing(false)
              window.requestAnimationFrame(() => setTagBoing(true))
              sayOnce(2, 'Draft PO siap.', 'happy', 1400)
              scheduleTimeout(() => setTagBoing(false), 780)
            }}
          >
            <line x1="316" y1="0" x2="316" y2="26" stroke="#C6D0DE" strokeWidth="1.2" />
            <circle cx="316" cy="28" r="2.2" fill="#94A3B8" />
            <rect x="303" y="30" width="26" height="18" rx="4" fill="#FFF3D6" stroke="#E5B96B" strokeWidth="1" />
            <text x="316" y="42.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#9A5B13">
              PO
            </text>
          </g>

          {/* Elemen gantung 3: lampu pendant */}
          <g
            className="tv-hang-lamp tv-prop-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setLampBright((b) => !b)
              sayOnce(3, 'Grafik aman!', 'cozy', 1350)
            }}
          >
            <ellipse cx="472" cy="96" rx="124" ry="82" fill={`url(#${uid}-lamp)`} />
            <line x1="472" y1="0" x2="472" y2="28" stroke="#B6C0CE" strokeWidth="1.5" />
            <path d="M 452 44 C 454 30 462 25 472 25 C 482 25 490 30 492 44 Z" fill="#EAE3D8" stroke="#D6CCBC" strokeWidth="1" />
            <ellipse cx="472" cy="44" rx="8.5" ry="3.6" fill="#FFF7DC" opacity={lampBright ? 1 : 0.78} />
          </g>

          {/* Tanaman kiri */}
          <g
            className="tv-prop-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setPlantRustle(false)
              window.requestAnimationFrame(() => setPlantRustle(true))
              impulseBounce(0, 0.04, -2)
              sayOnce(0, 'Cek rak dulu.', 'happy', 1200)
              scheduleTimeout(() => setPlantRustle(false), 540)
            }}
          >
            <g className={`tv-plant ${plantRustle ? 'is-rustle' : ''}`}>
              <path d="M 24 202 Q 8 174 4 156 Q 22 164 26 201 Z" fill="#A6CBB5" />
              <path d="M 26 202 Q 28 162 20 140 Q 36 156 32 201 Z" fill="#88B29A" />
              <path d="M 28 202 Q 42 172 52 158 Q 40 182 32 202 Z" fill="#B6D6C2" />
            </g>
            <path d="M 16 194 L 38 194 L 35 214 L 19 214 Z" fill="#DECBB8" />
          </g>
        </g>

        {/* 4 Karakter */}
        {CHARACTERS.map((char, idx) => {
          const isFocus = idx === activeIdx
          const isSpeaking = bubble?.idx === idx || (isFocus && running)
          const mood = moodMap[char.id] ?? 'idle'
          const isHappy = mood === 'happy' || mood === 'cozy'
          const isSurprised = mood === 'surprised'
          const isBlinking = Boolean(blinkMap[char.id])
          const isWaving = Boolean(wavingMap[char.id])
          const isRight = char.waveSide === 'right'
          const breathCls = `tv-breath${idx > 0 ? ` d${idx}` : ''}`

          return (
            <g
              key={char.id}
              role="button"
              tabIndex={0}
              aria-label={`${char.name}, ${char.role}. Klik untuk menyapa.`}
              className={['tv-char-hit', isFocus ? 'is-focus' : '', isBlinking ? 'is-blink' : ''].filter(Boolean).join(' ')}
              onMouseEnter={() => setHoveredIdx(idx)}
              onPointerDown={(e) => handlePointerDownChar(e, idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleClickChar(idx)
                }
              }}
            >
              <rect x={char.cx - 56} y="26" width="112" height="190" fill="transparent" />

              <g
                ref={(el) => {
                  rigRefs.current[idx] = el
                }}
                transform={`translate(${char.cx}, ${char.dy + 52})`}
              >
                <g className={breathCls}>
                  <circle cx="0" cy="118" r="62" fill={`url(#${uid}-${char.id}-glow)`} className="tv-focus-wash" />

                  <g transform={`translate(${isRight ? 28 : -28}, 168)`}>
                    <g className={`tv-arm-pivot ${isRight ? 'right' : 'left'} ${isWaving ? 'is-up' : ''}`}>
                      <path
                        d={isRight ? 'M 0 0 Q 12 -11 16 -28' : 'M 0 0 Q -12 -11 -16 -28'}
                        fill="none"
                        stroke={`url(#${uid}-${char.id}-outfit)`}
                        strokeWidth="14"
                        strokeLinecap="round"
                      />
                      <g transform={`translate(${isRight ? 17.5 : -17.5}, -35)`}>
                        <ellipse cx="0" cy="1" rx="6.4" ry="7.4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.65" />
                        <ellipse
                          cx={isRight ? -5.4 : 5.4}
                          cy="2.8"
                          rx="2.6"
                          ry="4"
                          transform={`rotate(${isRight ? -32 : 32} ${isRight ? -5.4 : 5.4} 2.8)`}
                          fill={char.skinA}
                          stroke={char.skinShadow}
                          strokeWidth="0.6"
                        />
                      </g>
                    </g>
                  </g>

                  {char.id === 'wiro' && (
                    <g fill={`url(#${uid}-wiro-hair)`}>
                      <circle cx="-23" cy="96" r="12" />
                      <circle cx="23" cy="96" r="12" />
                      <circle cx="-13.5" cy="83" r="13" />
                      <circle cx="13.5" cy="83" r="13" />
                      <circle cx="0" cy="79" r="14" />
                      <circle cx="-6" cy="75" r="6" fill={char.hairHi} opacity="0.28" />
                      <circle cx="10" cy="80" r="5" fill={char.hairHi} opacity="0.2" />
                    </g>
                  )}

                  {char.id === 'tari' && (
                    <path
                      d="M -32 117 C -33 83 -19 72 0 72 C 19 72 33 83 32 117 C 33 137 36 150 30 164 L -30 164 C -36 150 -33 137 -32 117 Z"
                      fill={`url(#${uid}-tari-hair)`}
                    />
                  )}

                  {char.id === 'prima' && (
                    <path
                      d="M -33 115 C -34 82 -20 72 0 72 C 20 72 34 82 33 115 C 35 135 37 156 28 169 C 16 177 -16 177 -28 169 C -37 156 -35 135 -33 115 Z"
                      fill={`url(#${uid}-prima-hair)`}
                      stroke="#E0D0BC"
                      strokeWidth="1"
                    />
                  )}

                  <path
                    d="M -40 264 L -39 182 C -38 162 -22 152 0 152 C 22 152 38 162 39 182 L 40 264 Z"
                    fill={`url(#${uid}-${char.id}-outfit)`}
                  />
                  <path d="M -12 152 L 0 170 L 12 152 Z" fill="#FFFFFF" />
                  <path d="M -12.5 152 L 0 171 L 12.5 152" fill="none" stroke={char.outfitB} strokeWidth="1.5" strokeLinejoin="round" opacity="0.5" />

                  {char.id === 'prima' && (
                    <g>
                      <path
                        d="M -30 150 C -27 165 -14 173 0 173 C 14 173 27 165 30 150 L 29 140 C 23 152 -23 152 -29 140 Z"
                        fill={`url(#${uid}-prima-hair)`}
                        stroke="#DFCEB8"
                        strokeWidth="0.9"
                      />
                      <path d="M -20 155 Q 0 165 20 155" fill="none" stroke="#DBC7AE" strokeWidth="1.2" strokeLinecap="round" />
                    </g>
                  )}

                  <rect x="-8.5" y="136" width="17" height="20" rx="8" fill={char.skinB} />
                  <ellipse cx="0" cy="143.5" rx="9.5" ry="4.5" fill={char.skinShadow} opacity="0.34" />

                  <g ref={(el) => { headRefs.current[idx] = el }}>
                    {char.id !== 'prima' && (
                      <>
                        <ellipse cx="-26.5" cy="117.5" rx="4.8" ry="5.8" fill={char.skinB} />
                        <ellipse cx="26.5" cy="117.5" rx="4.8" ry="5.8" fill={char.skinB} />
                      </>
                    )}

                    <ellipse cx="0" cy="115.5" rx="27.2" ry="26.5" fill={`url(#${uid}-${char.id}-skin)`} />

                    <g ref={(el) => { faceRefs.current[idx] = el }}>
                      <ellipse cx="-14.8" cy="125.2" rx="5.6" ry="2.9" fill="#FF7B89" opacity={isHappy ? 0.44 : 0.28} />
                      <ellipse cx="14.8" cy="125.2" rx="5.6" ry="2.9" fill="#FF7B89" opacity={isHappy ? 0.44 : 0.28} />

                      <g
                        fill="none"
                        stroke={char.id === 'prima' ? '#4A3931' : char.hairB}
                        strokeWidth="1.95"
                        strokeLinecap="round"
                        transform={`translate(0, ${isSurprised ? -3 : isHappy ? -1.8 : isFocus ? -0.8 : 0})`}
                      >
                        <path d="M -14.2 107.2 Q -10.2 105.2 -6 107.2" />
                        <path d="M 6 107.2 Q 10.2 105.2 14.2 107.2" />
                      </g>

                      {isHappy ? (
                        <g fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round">
                          <path d="M -14.5 117.6 Q -10.2 111.8 -5.8 117.6" />
                          <path d="M 5.8 117.6 Q 10.2 111.8 14.5 117.6" />
                        </g>
                      ) : (
                        <g ref={(el) => { pupilRefs.current[idx] = el }}>
                          <g transform="translate(-10.2, 116.4)">
                            <g className="tv-eye-squash">
                              <ellipse cx="0" cy="0" rx={isSurprised ? 3.6 : 3.2} ry={isSurprised ? 4.4 : 3.85} fill={INK} />
                              <circle cx="-1" cy="-1.3" r="1.2" fill="#FFFFFF" />
                            </g>
                          </g>
                          <g transform="translate(10.2, 116.4)">
                            <g className="tv-eye-squash">
                              <ellipse cx="0" cy="0" rx={isSurprised ? 3.6 : 3.2} ry={isSurprised ? 4.4 : 3.85} fill={INK} />
                              <circle cx="-1" cy="-1.3" r="1.2" fill="#FFFFFF" />
                            </g>
                          </g>
                        </g>
                      )}

                      {char.id === 'tari' && (
                        <g>
                          <circle cx="-10.2" cy="116.4" r="8.6" fill="#FFFFFF" fillOpacity="0.14" stroke="#2F2622" strokeWidth="1.9" />
                          <circle cx="10.2" cy="116.4" r="8.6" fill="#FFFFFF" fillOpacity="0.14" stroke="#2F2622" strokeWidth="1.9" />
                          <path d="M -1.6 115.6 Q 0 114.2 1.6 115.6" fill="none" stroke="#2F2622" strokeWidth="1.75" />
                          <line x1="-18.8" y1="115.4" x2="-25.8" y2="113.6" stroke="#2F2622" strokeWidth="1.6" strokeLinecap="round" />
                          <line x1="18.8" y1="115.4" x2="25.8" y2="113.6" stroke="#2F2622" strokeWidth="1.6" strokeLinecap="round" />
                          <path d="M -13.8 112.4 L -11.2 115" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.54" />
                          <path d="M 6.4 112.4 L 9 115" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.54" />
                        </g>
                      )}

                      <path d="M -0.8 122.4 Q 0.4 123.6 1.6 122.4" fill="none" stroke={char.skinShadow} strokeWidth="1.15" strokeLinecap="round" opacity="0.65" />

                      {isSurprised ? (
                        <ellipse cx="0" cy="130.5" rx="3.1" ry="3.8" fill="#8A443C" />
                      ) : isHappy ? (
                        <g>
                          <path d="M -7.2 128.4 Q 0 137.8 7.2 128.4 Q 0 130.2 -7.2 128.4 Z" fill="#8D443C" />
                          <ellipse cx="0" cy="132.8" rx="3.5" ry="1.6" fill="#E38078" />
                        </g>
                      ) : isSpeaking ? (
                        <ellipse className="tv-talk-mouth" cx="0" cy="130.2" rx="4.5" ry="2.9" fill="#8A443C" />
                      ) : (
                        <path d="M -6 129 Q 0 134 6 129" fill="none" stroke="#7E3F33" strokeWidth="2.15" strokeLinecap="round" />
                      )}
                    </g>

                    <g ref={(el) => { hairRefs.current[idx] = el }}>
                      {char.id === 'ino' && (
                        <>
                          <path
                            d="M -28.2 111 C -30.5 88 -16.5 77 0 77 C 16.5 77 30.5 88 28.2 111 C 22.8 101 10.5 96 -2 96 C -12.5 96 -21.8 100 -28.2 111 Z"
                            fill={`url(#${uid}-ino-hair)`}
                          />
                          <path d="M -11.5 84.5 Q 2 79.5 15.5 86.5" fill="none" stroke={char.hairHi} strokeWidth="2.6" strokeLinecap="round" opacity="0.55" />
                        </>
                      )}
                      {char.id === 'wiro' && (
                        <path
                          d="M -27 102 C -24 90 -12.5 83.5 0 83.5 C 12.5 83.5 24 90 27 102 C 19.5 95 9.5 92 0 92 C -9.5 92 -19.5 95 -27 102 Z"
                          fill={`url(#${uid}-wiro-hair)`}
                        />
                      )}
                      {char.id === 'prima' && (
                        <>
                          <path d="M -21 101 C -18 89 -9.5 84 0 84 C 9.5 84 18 89 21 101 C 12.5 93.5 6.5 90.5 0 90.5 C -6.5 90.5 -12.5 93.5 -21 101 Z" fill="#5C493F" opacity="0.45" />
                          <path
                            d="M -27.5 112 C -27.5 90 -15 79 0 79 C 15 79 27.5 90 27.5 112 C 27.5 133 15.5 144 0 144 C -15.5 144 -27.5 133 -27.5 112 M -33.2 115 C -34 82 -20 72 0 72 C 20 72 34 82 33.2 115 C 34.8 134 36.4 154 27.5 167 L -27.5 167 C -36.4 154 -34.8 134 -33.2 115 Z"
                            fill={`url(#${uid}-prima-hair)`}
                            fillRule="evenodd"
                            stroke="#E0D0BC"
                            strokeWidth="0.9"
                          />
                        </>
                      )}
                      {char.id === 'tari' && (
                        <>
                          <path
                            d="M -28 114 C -29 88 -16.5 77 0 77 C 16.5 77 29 88 28 114 C 22.8 101 15.5 96 7.2 95 C -1 94 -8.2 97 -15.5 100 C -21.8 102 -24.8 107 -28 114 Z"
                            fill={`url(#${uid}-tari-hair)`}
                          />
                          <path d="M -11.5 85 Q 3 80.5 15.5 87.5" fill="none" stroke={char.hairHi} strokeWidth="2.4" strokeLinecap="round" opacity="0.48" />
                        </>
                      )}
                    </g>
                  </g>
                </g>
              </g>
            </g>
          )
        })}

        {/* Meja kayu hangat */}
        <rect x="0" y="220" width="600" height="40" fill={`url(#${uid}-dfront)`} />
        <rect x="0" y="212" width="600" height="8" fill={`url(#${uid}-dtop)`} />
        <line x1="0" y1="212" x2="600" y2="212" stroke="#DFD2C0" strokeWidth="1" />
        <line x1="0" y1="220" x2="600" y2="220" stroke="#E7DCD0" strokeWidth="1" opacity="0.7" />

        {/* Cangkir kopi */}
        <g
          className={`tv-mug tv-prop-btn ${mugHot ? 'is-hot' : ''}`}
          transform="translate(154, 197)"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            setMugHot(true)
            impulseBounce(1, 0.05, -2.5)
            sayOnce(1, 'Ngopi bentar.', 'cozy', 1350)
            scheduleTimeout(() => setMugHot(false), 2200)
          }}
        >
          <ellipse cx="9.5" cy="18.2" rx="10" ry="2.2" fill="#8C7156" opacity="0.16" />
          <path className="tv-steam" d="M 6.5 -1 Q 4 -6 7.5 -10" fill="none" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />
          <path className="tv-steam s2" d="M 12.5 0 Q 15 -5 11.5 -10" fill="none" stroke="#CBD5E1" strokeWidth="1.4" strokeLinecap="round" />
          <rect x="1.5" y="2.5" width="16" height="15" rx="3.5" fill="#FFFDF9" stroke="#D7CCBC" strokeWidth="1" />
          <path d="M 17.5 6.5 C 22 6.5 22 13.5 17.5 13.5" fill="none" stroke="#D7CCBC" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="3.5" y="6.8" width="12" height="2.2" rx="1.1" fill="#C98A60" opacity="0.52" />
        </g>

        {/* Sukulen kanan */}
        <g transform="translate(566, 199)">
          <ellipse cx="9" cy="16.2" rx="9" ry="2" fill="#8C7156" opacity="0.14" />
          <path d="M 3 15.5 L 15 15.5 L 13.5 8 L 4.5 8 Z" fill="#E4D7C8" />
          <ellipse cx="9" cy="7" rx="5.2" ry="3" fill="#8CB49C" />
          <ellipse cx="9" cy="5.2" rx="3.2" ry="2.4" fill="#A6CBB5" />
        </g>

        {/* Properti meja & tangan santai */}
        {CHARACTERS.map((char, idx) => {
          const isWaving = Boolean(wavingMap[char.id])
          const isRight = char.waveSide === 'right'
          const laptopLive = (idx === activeIdx && running) || tabletBoost

          return (
            <g key={`desk-${char.id}`} transform={`translate(${char.cx}, 26)`}>
              {char.id === 'ino' && (
                <>
                  <ellipse cx="-21" cy="191.5" rx="16" ry="2.4" fill="#8C7156" opacity="0.16" />
                  <g
                    className="tv-prop-btn"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onInspectInventory) onInspectInventory()
                      else handleClickChar(idx)
                    }}
                  >
                    <g className="tv-prop-lift" transform="translate(-35, 160) rotate(-4)">
                      <rect x="0" y="2" width="27" height="31" rx="4" fill="#C99A6A" stroke="#B08152" strokeWidth="0.9" />
                      <rect x="8.5" y="-1" width="10" height="5" rx="2" fill="#64748B" />
                      <rect x="3" y="6" width="21" height="23" rx="2" fill="#FFFFFF" />
                      <path d="M 6 12.5 L 7.8 14.3 L 11 10.5" fill="none" stroke="#2E9E6B" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="13.5" y1="12.5" x2="20.5" y2="12.5" stroke="#CBD5E1" strokeWidth="1.7" strokeLinecap="round" />
                      <path d="M 6 19 L 7.8 20.8 L 11 17" fill="none" stroke="#2E9E6B" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="13.5" y1="19" x2="19.5" y2="19" stroke="#CBD5E1" strokeWidth="1.7" strokeLinecap="round" />
                    </g>
                    {urgentCount > 0 && (
                      <g transform="translate(-8, 161)">
                        <rect x="-8" y="-8" width="16" height="16" rx="8" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.6" />
                        <text x="0" y="3.1" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#FFFFFF">
                          {urgentCount > 9 ? '9+' : urgentCount}
                        </text>
                      </g>
                    )}
                  </g>
                  <ellipse cx="-8" cy="186" rx="5.2" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  <g className={`tv-rest-hand ${isWaving && isRight ? 'is-hidden' : ''}`}>
                    <ellipse cx="22" cy="186" rx="5.2" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  </g>
                </>
              )}

              {char.id === 'wiro' && (
                <>
                  <ellipse cx="-8" cy="191.5" rx="23" ry="2.6" fill="#8C7156" opacity="0.18" />
                  <g
                    className={`tv-box tv-prop-btn ${boxOpen ? 'is-open' : ''}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      setBoxOpen(true)
                      impulseBounce(1, 0.055, -2.8)
                      sayOnce(1, 'Dus aman, bos.', 'happy', 1250)
                      scheduleTimeout(() => setBoxOpen(false), 950)
                    }}
                  >
                    <g transform="translate(-29, 167)">
                      <rect x="0" y="0" width="40" height="24" rx="2.5" fill="#DFB888" stroke="#C49763" strokeWidth="0.9" />
                      <g className="tv-box-lid">
                        <path d="M 0 0 L 5.5 -4.5 L 45.5 -4.5 L 40 0 Z" fill="#EDD3B0" stroke="#C49763" strokeWidth="0.85" />
                      </g>
                      <path d="M 40 0 L 45.5 -4.5 L 45.5 19.5 L 40 24 Z" fill="#CA9E6B" />
                      <rect x="16" y="-4.5" width="7.5" height="16" fill="#F8ECDA" opacity="0.9" />
                    </g>
                  </g>
                  <ellipse cx="-29" cy="182.5" rx="5.3" ry="4.2" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  <g className={`tv-rest-hand ${isWaving && isRight ? 'is-hidden' : ''}`}>
                    <ellipse cx="14" cy="182.5" rx="5.3" ry="4.2" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  </g>
                </>
              )}

              {char.id === 'prima' && (
                <>
                  <ellipse cx="-16" cy="191.5" rx="18" ry="2.4" fill="#8C7156" opacity="0.16" />
                  <g
                    className="tv-prop-btn"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (pendingCount > 0 && onReview) onReview()
                      else handleClickChar(idx)
                    }}
                  >
                    <g className="tv-prop-lift" transform="translate(-33, 165) rotate(-3)">
                      <rect x="3" y="-3" width="25" height="11" rx="2" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.9" />
                      <rect x="0" y="2" width="32" height="25" rx="4" fill="#E5732B" stroke="#C85D1B" strokeWidth="0.9" />
                      <rect x="5" y="8.5" width="14" height="2.8" rx="1.4" fill="#FFF7F2" opacity="0.9" />
                    </g>
                    {pendingCount > 0 && (
                      <g transform="translate(-1, 165)">
                        <rect x="-8.5" y="-8.5" width="17" height="17" rx="8.5" fill="#D97706" stroke="#FFFFFF" strokeWidth="1.7" />
                        <text x="0" y="3.2" textAnchor="middle" fontSize="9" fontWeight="700" fill="#FFFFFF">
                          {pendingCount > 9 ? '9+' : pendingCount}
                        </text>
                      </g>
                    )}
                  </g>
                  <ellipse cx="-5" cy="186" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  <g className={`tv-rest-hand ${isWaving && isRight ? 'is-hidden' : ''}`}>
                    <ellipse cx="22" cy="186" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  </g>
                </>
              )}

              {char.id === 'tari' && (
                <>
                  <ellipse cx="14" cy="191.5" rx="20" ry="2.4" fill="#8C7156" opacity="0.16" />
                  <g
                    className={`tv-tablet tv-prop-btn ${laptopLive ? 'is-live' : ''}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      setTabletBoost(true)
                      sayOnce(3, 'Grafik aman!', 'happy', 1250)
                      scheduleTimeout(() => setTabletBoost(false), 1700)
                    }}
                  >
                    <g className="tv-prop-lift" transform="translate(-4, 167)">
                      <rect x="0" y="0" width="36" height="24" rx="4.5" fill="#232D3F" />
                      <rect x="2.6" y="2.6" width="30.8" height="18.8" rx="2.5" fill="#F8FAFC" />
                      <rect className="tv-bar b1" x="7" y="13" width="4.8" height="5.8" rx="1.2" fill="#C4B5FD" />
                      <rect className="tv-bar b2" x="15.5" y="9.5" width="4.8" height="9.3" rx="1.2" fill="#A78BFA" />
                      <rect className="tv-bar b3" x="24" y="6" width="4.8" height="12.8" rx="1.2" fill="#8A5CE0" />
                    </g>
                  </g>
                  <g className={`tv-rest-hand ${isWaving && !isRight ? 'is-hidden' : ''}`}>
                    <ellipse cx="-24" cy="186" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  </g>
                  <ellipse cx="32" cy="186" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                </>
              )}
            </g>
          )
        })}
      </svg>

      {/* Memo estafet di meja */}
      {running && (
        <div
          className="tv-memo"
          style={{ left: `${CHARACTERS[stageCharIdx].pct}%`, '--memo-c': CHARACTERS[stageCharIdx].accent } as CSSProperties}
          aria-hidden="true"
        />
      )}

      {/* Balon estafet tunggal */}
      {bubble && (
        <span
          key={`pop-${CHARACTERS[bubble.idx].id}-${bubble.text}`}
          className="tv-pop"
          style={
            {
              left: `${CHARACTERS[bubble.idx].popPct}%`,
              '--c': CHARACTERS[bubble.idx].accent,
              '--tail': CHARACTERS[bubble.idx].popTail,
            } as CSSProperties
          }
        >
          {bubble.text}
        </span>
      )}

      {hoveredIdx !== null && (
        <span className="tv-name-chip" style={{ '--c': CHARACTERS[hoveredIdx].accent } as CSSProperties}>
          <strong>{CHARACTERS[hoveredIdx].name}</strong> · {CHARACTERS[hoveredIdx].role}
        </span>
      )}
    </div>
  )
}