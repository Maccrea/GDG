import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { useTheme } from 'next-themes'
import './team-avatars.css'

type CharacterId = 'ino' | 'wiro' | 'prima' | 'tari'
type DivisionKey = 'inventory' | 'warehouse' | 'procurement' | 'store'
type Mood = 'idle' | 'happy' | 'surprised' | 'cozy'

type DivisionLite = {
  division: DivisionKey
  status: 'pending' | 'running' | 'done' | 'failed'
  summary?: string
}

type Props = {
  running: boolean
  stage: number
  pendingCount: number
  stockoutCount?: number
  criticalCount?: number
  lowCount?: number
  conflictCount?: number
  divisions?: readonly DivisionLite[]
  completed?: boolean
  stageMs?: number
  onReview?: () => void
  onInspectInventory?: () => void
  waitingApproval?: boolean
}

type CharacterDef = {
  id: CharacterId
  name: string
  role: string
  cx: number
  pct: number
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
  chatter: readonly string[]
}

const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'ino',
    name: 'Ino',
    role: 'Inventory',
    cx: 96,
    pct: 16,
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
    chatter: ['Cek rak dulu.', 'Catat dulu ya.', 'Yuk cek rak.'],
  },
  {
    id: 'wiro',
    name: 'Wiro',
    role: 'Warehouse',
    cx: 232,
    pct: 38.67,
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
    chatter: ['Dus aman, bos.', 'Gudang rapi jaya.', 'Ada kiriman masuk?'],
  },
  {
    id: 'prima',
    name: 'Prima',
    role: 'Procurement',
    cx: 368,
    pct: 61.33,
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
    chatter: ['Lagi bandingin harga.', 'Supplier oke nih.', 'Draft PO siap.'],
  },
  {
    id: 'tari',
    name: 'Tari',
    role: 'Store Ops',
    cx: 504,
    pct: 84,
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
    jobLine: 'Aku pantau tokonya.',
    poke: 'Kacamataku!',
    dropLine: 'Sip, balik pantau.',
    chatter: ['Aku pantau tokonya.', 'Penjualan lumayan.', 'Kopi dulu ah.'],
  },
]

const STAGE_TO_CHAR: readonly number[] = [0, 3, 1, 2, 2]

const DIVISION_TO_CHAR: Record<DivisionKey, number> = {
  inventory: 0,
  warehouse: 1,
  procurement: 2,
  store: 3,
}

const TYPING_POS: readonly { left: string; top: string }[] = [
  { left: '23.5%', top: '30%' }, 
  { left: '46.8%', top: '28%' }, 
  { left: '68.5%', top: '30%' },
  { left: '75.2%', top: '30%' }, 
]

type Beat = {
  idx: number
  text: string
  mood?: Mood
  nextIdx?: number
  duration?: number
}

type RunCtx = {
  attention: number
  stockout: number
  conflictCount: number
  divisions: readonly DivisionLite[]
}

function buildStageBeats(stageIdx: number, ctx: RunCtx): Beat[] {
  const statusOf = (d: DivisionKey) => ctx.divisions.find((item) => item.division === d)?.status

  if (stageIdx === 0) {
    return [
      { idx: 0, text: 'Snapshot dikunci, cek stok ya!', mood: 'idle', nextIdx: 1, duration: 1850 },
      {
        idx: 0,
        text: ctx.attention > 0 ? `Wiro, ${ctx.attention} SKU perlu dicek.` : 'Wiro, semua rak aman nih.',
        mood: 'idle',
        nextIdx: 1,
        duration: 2050,
      },
    ]
  }
  if (stageIdx === 1) {
    return [
      { idx: 3, text: 'Sip, aku cek penjualan toko.', mood: 'idle', nextIdx: 1, duration: 1850 },
      { idx: 1, text: 'Oke, aku cek stok gudang ya.', mood: 'idle', nextIdx: 2, duration: 1850 },
    ]
  }
  if (stageIdx === 2) {
    const whDone = statusOf('warehouse') === 'done'
    const prDone = statusOf('procurement') === 'done'
    const stDone = statusOf('store') === 'done'
    return [
      {
        idx: 0,
        text: ctx.stockout > 0 ? `${ctx.stockout} SKU habis di cabang!` : 'Prioritas stok menipis kuurutin.',
        mood: 'idle',
        nextIdx: 1,
        duration: 1650,
      },
      {
        idx: 1,
        text: whDone ? 'Gudang beres, siap kirim.' : 'Cek cadangan & transfer ya.',
        mood: 'idle',
        nextIdx: 2,
        duration: 1650,
      },
      {
        idx: 2,
        text: prDone ? 'Supplier terbaik ketemu!' : 'Bandingin supplier terbaik.',
        mood: 'idle',
        nextIdx: 3,
        duration: 1650,
      },
      {
        idx: 3,
        text: stDone ? 'Kapasitas rak toko aman.' : 'Cek kapasitas rak cabang.',
        mood: 'idle',
        nextIdx: 2,
        duration: 1650,
      },
    ]
  }
  if (stageIdx === 3) {
    return [
      {
        idx: 3,
        text: ctx.conflictCount > 0 ? `Ada ${ctx.conflictCount} konflik stok nih.` : 'Data 4 divisi sudah masuk.',
        mood: 'idle',
        nextIdx: 2,
        duration: 1950,
      },
      {
        idx: 2,
        text: ctx.conflictCount > 0 ? 'Oke, aku rapihin & susun Brief!' : 'Sip, aku susun Brief & PO.',
        mood: 'idle',
        duration: 2100,
      },
    ]
  }
  return []
}

const WAIT_LOOP_LINES: readonly Beat[] = [
  { idx: 1, text: 'Stok gudang lagi dicocokin.', mood: 'idle', nextIdx: 2, duration: 1900 },
  { idx: 2, text: 'Cek harga & lead time dulu.', mood: 'idle', nextIdx: 0, duration: 1900 },
  { idx: 0, text: 'Pastikan tak ada cabang lewat.', mood: 'idle', nextIdx: 3, duration: 1900 },
  { idx: 3, text: 'Antrean & rak tetap kucek.', mood: 'idle', nextIdx: 1, duration: 1900 },
]

const QUICK_HANDOFF: Record<number, Beat> = {
  0: { idx: 0, text: 'Stok cabang sudah kucek.', mood: 'idle', nextIdx: 2, duration: 1350 },
  1: { idx: 1, text: 'Gudang & transfer aman.', mood: 'idle', nextIdx: 2, duration: 1350 },
  3: { idx: 3, text: 'Operasional toko siap.', mood: 'idle', nextIdx: 2, duration: 1350 },
}

const BEAT_GAP = 160
const WAIT_CHECKIN_GAP = 2400
const INK = '#2B211C'
const PAT_LINES = ['Hehe, geli.', 'Eh, makasih!', 'Aduh, jadi malu.']
const EMPTY_DIVISIONS: readonly DivisionLite[] = []

type BubbleState = {
  id: number
  idx: number
  text: string
  nextIdx?: number
  fromRun?: boolean
}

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
const readMs = (text: string) => clamp(800 + text.length * 40, 1500, 3000)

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
  lowCount,
  conflictCount = 0,
  divisions = EMPTY_DIVISIONS,
  completed = false,
  onReview,
  onInspectInventory,
  waitingApproval = false,
}: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [relayIdx, setRelayIdx] = useState(0)
  const [bubble, setBubble] = useState<BubbleState | null>(null)
  const [isConversing, setIsConversing] = useState(false)
  const [sceneW, setSceneW] = useState(620)
  const [blinkMap, setBlinkMap] = useState<Partial<Record<CharacterId, boolean>>>({})
  const [moodMap, setMoodMap] = useState<Partial<Record<CharacterId, Mood>>>({})
  const [wavingMap, setWavingMap] = useState<Partial<Record<CharacterId, boolean>>>({})
  const [heart, setHeart] = useState<{ idx: number; key: number } | null>(null)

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
  const gazeRef = useRef(CHARACTERS.map(() => ({ nextAt: 0, nx: 0, ny: 0.05 })))
  const patRef = useRef({ idx: -1, travel: 0, lastX: 0, resetAt: 0, cooldownUntil: 0 })
  const greetedRef = useRef<number[]>(CHARACTERS.map(() => 0))
  const chatterIdxRef = useRef<number[]>(CHARACTERS.map(() => 0))
  const dragRef = useRef<{ idx: number; startX: number; startY: number; dx: number; dy: number; moved: boolean } | null>(null)
  const clickStreakRef = useRef<{ idx: number; count: number; lastAt: number }>({ idx: -1, count: 0, lastAt: 0 })
  const timersRef = useRef<number[]>([])
  const bubbleSeqRef = useRef(0)
  const moodSeqRef = useRef<number[]>(CHARACTERS.map(() => 0))
  const enteredRef = useRef<boolean[]>(CHARACTERS.map(() => false))
  const prevRunningRef = useRef(false)
  const mountedRef = useRef(true)

  const runTimerRef = useRef<number | null>(null)
  const runPlayingRef = useRef(false)
  const queueRef = useRef<Beat[]>([])
  const spokenCharsRef = useRef<Set<number>>(new Set())
  const lastEnqueuedStageRef = useRef(-1)
  const loopCursorRef = useRef(0)
  const failedAlertedRef = useRef<Set<DivisionKey>>(new Set())
  const conversingRef = useRef(false)

  const runCtxRef = useRef<RunCtx>({
    attention: 0,
    stockout: 0,
    conflictCount: 0,
    divisions: EMPTY_DIVISIONS,
  })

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
  const hour = getJakartaHour()
  const dayMood = useMemo(() => getDayMood(hour), [hour])
  const urgentCount = stockoutCount !== undefined && criticalCount !== undefined ? stockoutCount + criticalCount : 0

  const activeIdx = hoveredIdx !== null ? hoveredIdx : running ? stageCharIdx : relayIdx
  const speakerIdx = bubble ? bubble.idx : running ? stageCharIdx : null
  const memoIdx = bubble?.fromRun ? bubble.idx : running ? stageCharIdx : null
  const typingIdx =
    bubble?.fromRun && bubble.nextIdx !== undefined && bubble.nextIdx !== bubble.idx
      ? bubble.nextIdx
      : null

  const speakerRef = useRef<number | null>(speakerIdx)
  const lookAtRef = useRef<number | null>(speakerIdx)
  const hoverRef = useRef(hoveredIdx)
  const moodRef = useRef(moodMap)
  const runningRef = useRef(running)
  const pendingRef = useRef(pendingCount)
  const waitingRef = useRef(waitingApproval)
  const completedRef = useRef(completed)
  const bubbleRef = useRef(bubble)

  useEffect(() => {
    speakerRef.current = speakerIdx
    lookAtRef.current = hoveredIdx !== null ? hoveredIdx : speakerIdx
    hoverRef.current = hoveredIdx
    moodRef.current = moodMap
    runningRef.current = running
    pendingRef.current = pendingCount
    waitingRef.current = waitingApproval
    completedRef.current = completed
    bubbleRef.current = bubble
    conversingRef.current = isConversing
  }, [speakerIdx, hoveredIdx, moodMap, running, pendingCount, waitingApproval, completed, bubble, isConversing])

  useEffect(() => {
    runCtxRef.current = {
      attention: (stockoutCount ?? 0) + (criticalCount ?? 0) + (lowCount ?? 0),
      stockout: stockoutCount ?? 0,
      conflictCount,
      divisions,
    }
  }, [stockoutCount, criticalCount, lowCount, conflictCount, divisions])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (runTimerRef.current !== null) {
        window.clearTimeout(runTimerRef.current)
        runTimerRef.current = null
      }
      runPlayingRef.current = false
    }
  }, [])

  useEffect(() => {
    const el = sceneRef.current
    if (!el) return
    setSceneW(el.clientWidth || 620)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      if (w > 0) setSceneW(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
    return id
  }

  useEffect(() => () => timersRef.current.forEach((id) => window.clearTimeout(id)), [])

  const clearRunTimer = () => {
    if (runTimerRef.current !== null) {
      window.clearTimeout(runTimerRef.current)
      runTimerRef.current = null
    }
  }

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

  const sayOnce = (idx: number, text: string, mood: Mood = 'happy', duration = 0, exact = false) => {
    const charId = CHARACTERS[idx].id
    const seq = ++bubbleSeqRef.current
    const ms = exact ? duration : Math.max(duration, readMs(text))
    moodSeqRef.current[idx] = seq
    setRelayIdx(idx)
    setBubble({ id: seq, idx, text })
    setMoodMap((m) => ({ ...m, [charId]: mood }))
    scheduleTimeout(() => {
      setBubble((b) => (b && b.id === seq ? null : b))
      if (moodSeqRef.current[idx] === seq) setMoodMap((m) => (m[charId] === mood ? { ...m, [charId]: 'idle' } : m))
    }, ms)
  }

  const pumpQueueRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    pumpQueueRef.current = () => {
      if (!mountedRef.current) return
      clearRunTimer()

      const next = queueRef.current.shift()
      if (!next) {
        runPlayingRef.current = false
        setBubble((b) => (b?.fromRun ? null : b))
        if (runningRef.current) {
          runTimerRef.current = window.setTimeout(() => {
            if (!mountedRef.current || !runningRef.current || queueRef.current.length > 0) return
            const line = WAIT_LOOP_LINES[loopCursorRef.current % WAIT_LOOP_LINES.length]
            loopCursorRef.current += 1
            queueRef.current.push(line)
            pumpQueueRef.current()
          }, WAIT_CHECKIN_GAP)
        } else {
          setIsConversing(false)
        }
        return
      }

      runPlayingRef.current = true
      const charId = CHARACTERS[next.idx].id
      const seq = ++bubbleSeqRef.current
      const mood: Mood = next.mood ?? 'idle'
      const dur = next.duration ?? readMs(next.text)

      spokenCharsRef.current.add(next.idx)
      moodSeqRef.current[next.idx] = seq
      setRelayIdx(next.idx)
      setBubble({ id: seq, idx: next.idx, text: next.text, nextIdx: next.nextIdx, fromRun: true })
      setMoodMap((m) => ({ ...m, [charId]: mood }))
      impulseBounce(next.idx, mood === 'happy' ? 0.06 : 0.035, mood === 'happy' ? -2.8 : -1.8)

      runTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return
        if (moodSeqRef.current[next.idx] === seq) {
          setMoodMap((m) => (m[charId] === mood ? { ...m, [charId]: 'idle' } : m))
        }
        if (queueRef.current.length > 0) {
          setBubble((b) => (b?.id === seq ? null : b))
          runTimerRef.current = window.setTimeout(() => {
            pumpQueueRef.current()
          }, BEAT_GAP)
        } else {
          pumpQueueRef.current()
        }
      }, dur)
    }
  })

  const lineFor = (idx: number) => {
    if (idx === 2 && waitingRef.current) return 'Tinggal kamu setujui ya.'
    if (idx === 2 && pendingRef.current > 0) return `${pendingRef.current} draft PO siap.`
    const list = CHARACTERS[idx].chatter
    const n = chatterIdxRef.current[idx]++
    return list[n % list.length]
  }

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

    CHARACTERS.forEach((_, idx) => {
      scheduleTimeout(() => {
        enteredRef.current[idx] = true
        const p = physRef.current[idx]
        p.lift.d = -7
        p.sx.v = 1.07
        p.sy.v = 0.93
        triggerWave(idx, 950)
      }, 130 + idx * 140)
    })

    let cancelled = false
    let timer = 0
    let lastIdx = -1
    const talk = () => {
      if (cancelled) return
      const busy =
        runningRef.current ||
        conversingRef.current ||
        queueRef.current.length > 0 ||
        hoverRef.current !== null ||
        dragRef.current !== null ||
        bubbleRef.current !== null ||
        document.hidden
      if (!busy) {
        let idx = Math.floor(Math.random() * CHARACTERS.length)
        if (idx === lastIdx) idx = (idx + 1) % CHARACTERS.length
        lastIdx = idx
        impulseBounce(idx, 0.035, -1.8)
        sayOnce(idx, lineFor(idx), 'idle', 2000)
      }
      timer = window.setTimeout(talk, 9000 + Math.random() * 6000)
    }
    timer = window.setTimeout(talk, 2400)

    const fidget = window.setInterval(() => {
      if (document.hidden) return
      const idx = Math.floor(Math.random() * CHARACTERS.length)
      const p = physRef.current[idx]
      if (!p) return
      if (Math.random() < 0.6) p.tilt.d += (Math.random() < 0.5 ? -1 : 1) * 0.9
      else {
        p.lift.d -= 1.5
        p.sy.v = 0.988
      }
    }, 4800)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.clearInterval(fidget)
    }
  }, [])

  useEffect(() => {
    const wasRunning = prevRunningRef.current
    prevRunningRef.current = running

    if (running && !wasRunning) {
      clearRunTimer()
      runPlayingRef.current = false
      queueRef.current = []
      spokenCharsRef.current.clear()
      failedAlertedRef.current.clear()
      lastEnqueuedStageRef.current = -1
      loopCursorRef.current = 0
      setIsConversing(true)

      const targetStage = Math.min(safeStage, 3)
      for (let s = 0; s <= targetStage; s += 1) {
        queueRef.current.push(...buildStageBeats(s, runCtxRef.current))
      }
      lastEnqueuedStageRef.current = targetStage
      pumpQueueRef.current()
      return
    }

    if (running && wasRunning) {
      const targetStage = Math.min(safeStage, 3)
      if (targetStage > lastEnqueuedStageRef.current) {
        for (let s = lastEnqueuedStageRef.current + 1; s <= targetStage; s += 1) {
          queueRef.current.push(...buildStageBeats(s, runCtxRef.current))
        }
        lastEnqueuedStageRef.current = targetStage
        if (!runPlayingRef.current) pumpQueueRef.current()
      }
      return
    }

    if (!running && wasRunning) {
const finishedOk = waitingRef.current || completedRef.current
      const hasFailed = runCtxRef.current.divisions.some((d) => d.status === 'failed')      
      if (!finishedOk && hasFailed) {
        clearRunTimer()
        runPlayingRef.current = false
        queueRef.current = []
        setIsConversing(false)
        sayOnce(2, 'Ada kendala saat tarik data backend.', 'surprised', 2000)
        return
      }

      if (!finishedOk) {
        clearRunTimer()
        runPlayingRef.current = false
        queueRef.current = []
        setIsConversing(false)
        sayOnce(2, 'Analisis selesai.', 'idle', 1600)
        return
      }

      queueRef.current = []
      const missed = [0, 1, 3].filter((i) => !spokenCharsRef.current.has(i)).slice(0, 2)
      missed.forEach((i) => queueRef.current.push(QUICK_HANDOFF[i]))

      const hasPo = pendingRef.current > 0 || waitingRef.current
      if (hasPo) {
        queueRef.current.push(
          { idx: 2, text: 'Draft PO siap, tolong dicek ya.', mood: 'happy', nextIdx: 0, duration: 2200 },
          { idx: 0, text: 'Tinggal keputusan manajer nih.', mood: 'happy', duration: 2000 },
        )
      } else {
        queueRef.current.push(
          { idx: 2, text: 'Selesai, semua stok aman!', mood: 'happy', nextIdx: 3, duration: 2000 },
          { idx: 3, text: 'Sip, operasional lancar.', mood: 'happy', duration: 1700 },
        )
      }

      CHARACTERS.forEach((_, i) => scheduleTimeout(() => impulseBounce(i, 0.05, -2.8), i * 95))
      if (!runPlayingRef.current) pumpQueueRef.current()
    }
  }, [running, safeStage])

  useEffect(() => {
    if (!running || divisions.length === 0) return
    let added = false
    divisions.forEach((d) => {
      if (d.status !== 'failed' || failedAlertedRef.current.has(d.division)) return
      failedAlertedRef.current.add(d.division)
      const cIdx = DIVISION_TO_CHAR[d.division]
      queueRef.current.unshift({
        idx: cIdx,
        text: `Data ${CHARACTERS[cIdx].role} gagal dimuat.`,
        mood: 'surprised',
        duration: 2100,
      })
      added = true
    })
    if (added && !runPlayingRef.current) pumpQueueRef.current()
  }, [running, divisions])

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
    if (runningRef.current || conversingRef.current) {
      impulseBounce(idx, 0.06, -3.2)
      triggerWave(idx, 750)
      return
    }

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
      sayOnce(idx, lineFor(idx), 'happy', 1600)
    }
  }

  const handleClickCharRef = useRef(handleClickChar)
  useEffect(() => {
    handleClickCharRef.current = handleClickChar
  })

  const handlePat = (idx: number) => {
    const p = physRef.current[idx]
    if (p) {
      p.tilt.d += idx % 2 ? 1.5 : -1.5
      p.sy.v = 0.975
      p.sx.v = 1.02
    }
    setHeart({ idx, key: performance.now() })
    scheduleTimeout(() => setHeart(null), 1500)
    if (!runningRef.current && !conversingRef.current) {
      sayOnce(idx, PAT_LINES[Math.floor(Math.random() * PAT_LINES.length)], 'cozy', 1600)
    }
  }
  const handlePatRef = useRef(handlePat)
  useEffect(() => {
    handlePatRef.current = handlePat
  })

  const greetOnHover = (idx: number) => {
    const now = performance.now()
    if (dragRef.current || now - greetedRef.current[idx] < 9000) return
    greetedRef.current[idx] = now
    triggerWave(idx, 800)
  }

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const detectPat = (clientX: number, clientY: number) => {
      const rect = sceneRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0 || rect.height <= 0) return
      const vx = ((clientX - rect.left) / rect.width) * 600
      const vy = ((clientY - rect.top) / rect.height) * 260
      const now = performance.now()
      const pat = patRef.current
      const idx = CHARACTERS.findIndex((c) => ((vx - c.cx) / 34) ** 2 + ((vy - (108 + c.dy)) / 34) ** 2 <= 1)
      if (idx < 0 || now < pat.cooldownUntil) {
        pat.idx = -1
        return
      }
      if (pat.idx !== idx || now > pat.resetAt) {
        patRef.current = { ...pat, idx, travel: 0, lastX: vx, resetAt: now + 1100 }
        return
      }
      pat.travel += Math.abs(vx - pat.lastX)
      pat.lastX = vx
      if (pat.travel > 70) {
        pat.cooldownUntil = now + 4200
        pat.idx = -1
        handlePatRef.current(idx)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') mouseRef.current = { x: e.clientX, y: e.clientY, lastMove: performance.now() }
      if (!dragRef.current && e.pointerType !== 'touch') detectPat(e.clientX, e.clientY)
      const d = dragRef.current
      if (!d) return
      const rx = e.clientX - d.startX
      const ry = e.clientY - d.startY
      if (!d.moved && Math.hypot(rx, ry) > 6) {
        d.moved = true
        setMoodMap((m) => ({ ...m, [CHARACTERS[d.idx].id]: 'surprised' }))
        if (!runningRef.current && !conversingRef.current) {
          setBubble({ id: ++bubbleSeqRef.current, idx: d.idx, text: 'Waduh, ditarik!' })
        }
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
        if (!runningRef.current && !conversingRef.current) {
          sayOnce(idx, CHARACTERS[idx].dropLine, 'happy', 1350)
        }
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
      const lookAt = lookAtRef.current
      const speaker = speakerRef.current
      const hIdx = hoverRef.current

      if (bgParallaxRef.current && mouseRecent) {
        const width = rect ? rect.width : 0
        const relX =
          rect && width > 0
            ? clamp(((mouseRef.current.x - rect.left) / width - 0.5) * -7, -4.2, 4.2)
            : 0
        bgParallaxRef.current.setAttribute('transform', `translate(${(Number.isFinite(relX) ? relX : 0).toFixed(2)}, 0)`)
      }

      CHARACTERS.forEach((char, idx) => {
        const rig = rigRefs.current[idx]
        const head = headRefs.current[idx]
        const face = faceRefs.current[idx]
        const hair = hairRefs.current[idx]
        const pupil = pupilRefs.current[idx]
        if (!rig || !head || !face || !hair) return

        const dragging = dragRef.current?.idx === idx && dragRef.current.moved ? dragRef.current : null
        let nx = 0
        let ny = 0

        if (dragging) {
          nx = clamp(dragging.dx / 24, -1, 1)
          ny = -0.25
        } else if (mouseRecent && rect && rect.width > 0 && rect.height > 0 && !conversingRef.current) {
          const sx = rect.left + (char.cx / 600) * rect.width
          const sy = rect.top + ((124 + char.dy) / 260) * rect.height
          const dx = mouseRef.current.x - sx
          const dy = mouseRef.current.y - sy
          const dist = Math.hypot(dx, dy)
          const strength = Math.min(1, dist / 220)
          nx = (dx / (dist || 1)) * strength
          ny = (dy / (dist || 1)) * strength
        } else if (lookAt !== null && idx !== lookAt) {
          const diff = lookAt - idx
          nx = Math.sign(diff) * Math.min(0.9, 0.56 + Math.abs(diff) * 0.14)
          ny = 0.04
        } else {
          const g = gazeRef.current[idx]
          if (now > g.nextAt) {
            const r = Math.random()
            g.nextAt = now + 2200 + Math.random() * 3600 + idx * 240
            if (r < 0.4) { g.nx = 0; g.ny = 0.05 }
            else if (r < 0.62) { g.nx = (Math.random() < 0.5 ? -1 : 1) * 0.5; g.ny = 0.05 }
            else if (r < 0.88) { g.nx = (Math.random() - 0.5) * 0.3; g.ny = 0.55 }
            else { g.nx = (Math.random() - 0.5) * 0.8; g.ny = -0.25 }
          }
          nx = g.nx
          ny = g.ny
        }

        const p = physRef.current[idx]
        const mood = moodRef.current[char.id]
        const isHot = hIdx === idx || speaker === idx
        const targetLift = !enteredRef.current[idx]
          ? 52
          : mood === 'surprised'
            ? -9
            : mood === 'happy'
              ? -5.5
              : isHot
                ? -2.8
                : 0
        const talkBob = speaker === idx ? Math.sin(now / 190 + idx) * 1 : 0
        const targetLean = dragging
          ? clamp(dragging.dx * 0.22, -6.5, 6.5)
          : nx * 1.7 + (lookAt !== null && idx !== lookAt ? Math.sign(lookAt - idx) * 1.2 : 0)

        const px = stepSpring(p.px, nx * 2.1, 0.22, 0.62, dt)
        const py = stepSpring(p.py, ny * 1.5, 0.22, 0.62, dt)
        const fx = stepSpring(p.fx, nx * 2.8, 0.1, 0.72, dt)
        const fy = stepSpring(p.fy, ny * 1.9, 0.1, 0.72, dt)
        const hx = stepSpring(p.hx, nx * 1.6, 0.088, 0.74, dt)
        const hy = stepSpring(p.hy, ny * 0.9 + talkBob * 0.4, 0.088, 0.74, dt)
        const tilt = stepSpring(p.tilt, nx * 3.4 + Math.sin(now / 2300 + idx * 1.7) * 0.7 + (mood === 'surprised' ? -3.4 : mood === 'cozy' ? 2.5 : 0), 0.09, 0.74, dt)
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
        pupil?.setAttribute('transform', `translate(${px.toFixed(2)}, ${py.toFixed(2)})`)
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

  let bubbleStyle: CSSProperties | null = null
  if (bubble) {
    const showName = Boolean(bubble.fromRun)
    const maxW = Math.max(150, Math.min(280, sceneW - 16))
    const labelLen = showName ? CHARACTERS[bubble.idx].name.length + 3 : 0
    const w = Math.min(maxW, (bubble.text.length + labelLen) * 6.8 + 34)
    const charX = (CHARACTERS[bubble.idx].pct / 100) * sceneW
    const left = clamp(charX, 8 + w / 2, sceneW - 8 - w / 2)
    const tail = clamp(charX - (left - w / 2), 16, Math.max(16, w - 16))
    bubbleStyle = {
      left: `${left}px`,
      maxWidth: `${maxW}px`,
      '--c': CHARACTERS[bubble.idx].accent,
      '--tail': `${tail}px`,
    } as CSSProperties
  }

  return (
    <>
      <div
        ref={sceneRef}
        className={`tv-scene${running || isConversing ? ' is-analyzing' : ''}`}
        data-tour="cc-team"
        onMouseLeave={() => setHoveredIdx(null)}
        aria-label="Tim AI JagaRak menyambut di Beranda"
      >
        <svg viewBox="0 0 600 260" className="tv-svg" role="img" aria-label="Animasi sambutan Ino, Wiro, Prima, dan Tari">
          <defs>
            <linearGradient id={`${uid}-wall`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isDark ? '#1d1d1d' : dayMood.wallA} />
              <stop offset="56%" stopColor={isDark ? '#151515' : '#FFFFFF'} />
              <stop offset="100%" stopColor={isDark ? '#1a1a1a' : dayMood.wallB} />
            </linearGradient>
            <linearGradient id={`${uid}-win`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isDark ? '#1f2a33' : dayMood.winA} />
              <stop offset="100%" stopColor={isDark ? '#141a21' : dayMood.winB} />
            </linearGradient>
            <radialGradient id={`${uid}-sun`} cx="16%" cy="10%" r="60%">
              <stop offset="0%" stopColor={isDark ? '#3b82f6' : dayMood.sun} stopOpacity={isDark ? 0.1 : dayMood.sunOp} />
              <stop offset="100%" stopColor={isDark ? '#3b82f6' : dayMood.sun} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-lamp`} cx="50%" cy="14%" r="60%">
              <stop offset="0%" stopColor="#FFEAB5" stopOpacity={isDark ? 0.1 : lampBright ? Math.min(0.82, dayMood.lampOp + 0.3) : dayMood.lampOp} />
              <stop offset="100%" stopColor="#FFEAB5" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-dtop`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isDark ? '#2a2a2a' : '#FAF5EE'} />
              <stop offset="100%" stopColor={isDark ? '#1f1f1f' : '#EBE0D0'} />
            </linearGradient>
            <linearGradient id={`${uid}-dfront`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isDark ? '#222222' : '#FAF6F0'} />
              <stop offset="100%" stopColor={isDark ? '#1b1b1b' : '#FFFFFF'} />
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
            <line x1="98" y1="18" x2="98" y2="214" stroke={isDark ? '#3a4a57' : '#FFFFFF'} strokeWidth="3.2" opacity={isDark ? 0.75 : 0.76} />
            <line x1="30" y1="118" x2="166" y2="118" stroke={isDark ? '#3a4a57' : '#FFFFFF'} strokeWidth="3.2" opacity={isDark ? 0.75 : 0.76} />
            <polygon points="46,24 152,24 268,214 114,214" fill={isDark ? '#3b82f6' : dayMood.sun} opacity={isDark ? 0.07 : dayMood.sunOp * 0.2} />

            <circle className="tv-mote" cx="118" cy="76" r="2.6" fill={isDark ? '#6b7c8c' : '#FFFFFF'} />
            <circle className="tv-mote m2" cx="242" cy="96" r="2" fill={isDark ? '#5c6b79' : '#FFF7DC'} />
            <circle className="tv-mote m3" cx="426" cy="84" r="2.3" fill={isDark ? '#5c6b79' : '#FFF7DC'} />

            <g
              className={`tv-hang-clip tv-prop-btn ${clipBoing ? 'is-boing' : ''}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                setClipBoing(false)
                window.requestAnimationFrame(() => setClipBoing(true))
                if (!runningRef.current && !conversingRef.current) sayOnce(0, 'Cek rak dulu.', 'happy', 1400)
                scheduleTimeout(() => setClipBoing(false), 780)
              }}
            >
              <line x1="196" y1="0" x2="196" y2="28" stroke={isDark ? '#3d3d3d' : '#C6D0DE'} strokeWidth="1.2" />
              <rect x="192" y="28" width="8" height="16" rx="4" fill="none" stroke={isDark ? '#6b6b6b' : '#8FA0B5'} strokeWidth="1.5" />
            </g>

            <g
              className={`tv-hang-tag tv-prop-btn ${tagBoing ? 'is-boing' : ''} ${waitingApproval || pendingCount > 0 ? 'is-waiting' : ''}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                setTagBoing(false)
                window.requestAnimationFrame(() => setTagBoing(true))
                if (!runningRef.current && !conversingRef.current) sayOnce(2, 'Draft PO siap.', 'happy', 1400)
                scheduleTimeout(() => setTagBoing(false), 780)
              }}
            >
              <line x1="316" y1="0" x2="316" y2="26" stroke={isDark ? '#3d3d3d' : '#C6D0DE'} strokeWidth="1.2" />
              <circle cx="316" cy="28" r="2.2" fill={isDark ? '#6b6b6b' : '#94A3B8'} />
              <rect x="303" y="30" width="26" height="18" rx="4" fill={isDark ? '#3a2f1b' : '#FFF3D6'} stroke={isDark ? '#7d5d24' : '#E5B96B'} strokeWidth="1" />
              <text x="316" y="42.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill={isDark ? '#f0c46b' : '#9A5B13'}>
                PO
              </text>
            </g>

            <g
              className="tv-hang-lamp tv-prop-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                setLampBright((b) => !b)
                if (!runningRef.current && !conversingRef.current) sayOnce(3, 'Aku pantau tokonya.', 'cozy', 1350)
              }}
            >
              <ellipse cx="472" cy="96" rx="124" ry="82" fill={`url(#${uid}-lamp)`} />
              <line x1="472" y1="0" x2="472" y2="28" stroke={isDark ? '#3a3a3a' : '#B6C0CE'} strokeWidth="1.5" />
              <path d="M 452 44 C 454 30 462 25 472 25 C 482 25 490 30 492 44 Z" fill={isDark ? '#333333' : '#EAE3D8'} stroke={isDark ? '#4a4a4a' : '#D6CCBC'} strokeWidth="1" />
              <ellipse cx="472" cy="44" rx="8.5" ry="3.6" fill={isDark ? '#ffd98a' : '#FFF7DC'} opacity={isDark ? (lampBright ? 1 : 0.55) : lampBright ? 1 : 0.78} />
            </g>

            <g
              className="tv-prop-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                setPlantRustle(false)
                window.requestAnimationFrame(() => setPlantRustle(true))
                impulseBounce(0, 0.04, -2)
                if (!runningRef.current && !conversingRef.current) sayOnce(0, 'Cek rak dulu.', 'happy', 1200)
                scheduleTimeout(() => setPlantRustle(false), 540)
              }}
            >
              <g className={`tv-plant ${plantRustle ? 'is-rustle' : ''}`}>
                <path d="M 24 202 Q 8 174 4 156 Q 22 164 26 201 Z" fill={isDark ? '#3f6b55' : '#A6CBB5'} />
                <path d="M 26 202 Q 28 162 20 140 Q 36 156 32 201 Z" fill={isDark ? '#315544' : '#88B29A'} />
                <path d="M 28 202 Q 42 172 52 158 Q 40 182 32 202 Z" fill={isDark ? '#4a7a62' : '#B6D6C2'} />
              </g>
              <path d="M 16 194 L 38 194 L 35 214 L 19 214 Z" fill={isDark ? '#4a4037' : '#DECBB8'} />
            </g>
          </g>

          {CHARACTERS.map((char, idx) => {
            const isSpeaking = bubble?.idx === idx
            const isFocus = idx === (hoveredIdx ?? speakerIdx)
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
                className={[
                  'tv-char-hit',
                  isFocus ? 'is-focus' : '',
                  isSpeaking ? 'is-speaking' : '',
                  isBlinking ? 'is-blink' : '',
                ].filter(Boolean).join(' ')}
                onMouseEnter={() => {
                  setHoveredIdx(idx)
                  greetOnHover(idx)
                }}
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
                        <circle cx="15" cy="159" r="2.7" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="0.9" />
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
                        {char.id === 'ino' && (
                          <g fill={char.skinShadow} opacity="0.5">
                            <circle cx="-17" cy="122.6" r="0.7" /><circle cx="-13.4" cy="123.6" r="0.7" /><circle cx="-15.4" cy="121" r="0.6" />
                            <circle cx="17" cy="122.6" r="0.7" /><circle cx="13.4" cy="123.6" r="0.7" /><circle cx="15.4" cy="121" r="0.6" />
                          </g>
                        )}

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
                            {[-10.2, 10.2].map((ex) => (
                              <g key={ex} transform={`translate(${ex}, 116.4)`}>
                                <g className="tv-eye-squash">
                                  <ellipse cx="0" cy="0" rx={isSurprised ? 3.9 : 3.6} ry={isSurprised ? 4.8 : 4.3} fill={INK} />
                                  <ellipse cx="0" cy="1.5" rx={isSurprised ? 3.2 : 2.9} ry={isSurprised ? 3 : 2.6} fill="#6B4A3A" opacity="0.65" />
                                  <circle cx="-1.2" cy="-1.5" r="1.45" fill="#FFFFFF" />
                                  <circle cx="1.3" cy="1.6" r="0.65" fill="#FFFFFF" opacity="0.85" />
                                  <path
                                    d="M -4.2 -2.7 Q 0 -5.7 4.2 -2.7"
                                    fill="none"
                                    stroke={INK}
                                    strokeWidth={char.id === 'tari' || char.id === 'prima' ? 1.7 : 1.2}
                                    strokeLinecap="round"
                                  />
                                </g>
                              </g>
                            ))}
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
                        ) : isSpeaking ? (
                          <ellipse className="tv-talk-mouth" cx="0" cy="130.2" rx={isHappy ? 4.9 : 4.5} ry={isHappy ? 3.2 : 2.9} fill="#8A443C" />
                        ) : isHappy ? (
                          <g>
                            <path d="M -7.2 128.4 Q 0 137.8 7.2 128.4 Q 0 130.2 -7.2 128.4 Z" fill="#8D443C" />
                            <ellipse cx="0" cy="132.8" rx="3.5" ry="1.6" fill="#E38078" />
                          </g>
                        ) : (
                          <path d="M -5.2 129.2 Q 0.6 133.6 5.8 128.6" fill="none" stroke="#7E3F33" strokeWidth="2" strokeLinecap="round" />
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
                            <path d="M -2 78.5 Q 1 71.5 7.5 73.5" fill="none" stroke={char.hairA} strokeWidth="2.6" strokeLinecap="round" />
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
                            <path d="M -21 101 C -18 89 -9.5 84 0 84 C 9.5 84 18 89 21 101 C 12.5 93.5 6.5 90.5 0 90.5 C -6.5 90.5 -12.5 93.5 -21 101 Z" fill="#CDB89C" opacity="0.55" />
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
                            <g transform="translate(19, 90) rotate(26)">
                              <rect x="-5.5" y="-1.7" width="11" height="3.4" rx="1.7" fill="#C4B5FD" />
                              <circle cx="-3.2" cy="0" r="1.1" fill="#FFFFFF" />
                            </g>
                          </>
                        )}
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            )
          })}

          <rect x="0" y="220" width="600" height="40" fill={`url(#${uid}-dfront)`} />
          <rect x="0" y="212" width="600" height="8" fill={`url(#${uid}-dtop)`} />
          <line x1="0" y1="212" x2="600" y2="212" stroke={isDark ? '#333333' : '#DFD2C0'} strokeWidth="1" />
          <line x1="0" y1="220" x2="600" y2="220" stroke={isDark ? '#2c2c2c' : '#E7DCD0'} strokeWidth="1" opacity="0.7" />

          <g
            className={`tv-mug tv-prop-btn ${mugHot ? 'is-hot' : ''}`}
            transform="translate(154, 194)"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setMugHot(true)
              impulseBounce(1, 0.05, -2.5)
              if (!runningRef.current && !conversingRef.current) sayOnce(1, 'Ngopi bentar.', 'cozy', 1350)
              scheduleTimeout(() => setMugHot(false), 2200)
            }}
          >
            <ellipse cx="9.5" cy="18.2" rx="10" ry="2.2" fill="#000000" opacity="0.3" />
            <path className="tv-steam" d="M 6.5 -1 Q 4 -6 7.5 -10" fill="none" stroke={isDark ? '#5c5c5c' : '#CBD5E1'} strokeWidth="1.5" strokeLinecap="round" />
            <path className="tv-steam s2" d="M 12.5 0 Q 15 -5 11.5 -10" fill="none" stroke={isDark ? '#5c5c5c' : '#CBD5E1'} strokeWidth="1.4" strokeLinecap="round" />
            <rect x="1.5" y="2.5" width="16" height="15" rx="3.5" fill={isDark ? '#2a2a2a' : '#FFFDF9'} stroke={isDark ? '#4a4a4a' : '#D7CCBC'} strokeWidth="1" />
            <path d="M 17.5 6.5 C 22 6.5 22 13.5 17.5 13.5" fill="none" stroke={isDark ? '#4a4a4a' : '#D7CCBC'} strokeWidth="1.8" strokeLinecap="round" />
            <rect x="3.5" y="6.8" width="12" height="2.2" rx="1.1" fill="#C98A60" opacity="0.52" />
          </g>

          <g transform="translate(566, 196)">
            <ellipse cx="9" cy="16.2" rx="9" ry="2" fill="#000000" opacity="0.28" />
            <path d="M 3 15.5 L 15 15.5 L 13.5 8 L 4.5 8 Z" fill={isDark ? '#4a4037' : '#E4D7C8'} />
            <ellipse cx="9" cy="7" rx="5.2" ry="3" fill={isDark ? '#3f6b55' : '#8CB49C'} />
            <ellipse cx="9" cy="5.2" rx="3.2" ry="2.4" fill={isDark ? '#4a7a62' : '#A6CBB5'} />
          </g>

          {CHARACTERS.map((char, idx) => {
            const isWaving = Boolean(wavingMap[char.id])
            const isRight = char.waveSide === 'right'
            const laptopLive = (idx === activeIdx && running) || tabletBoost

            return (
              <g key={`desk-${char.id}`} transform={`translate(${char.cx}, 26)`}>
                {char.id === 'ino' && (
                  <>
                    <ellipse cx="-21" cy="186.5" rx="16" ry="2.3" fill={isDark ? '#000000' : '#8C7156'} opacity={isDark ? 0.3 : 0.16} />
                    <g
                      className="tv-prop-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (onInspectInventory) onInspectInventory()
                        else handleClickChar(idx)
                      }}
                    >
                      <g className="tv-prop-lift">
                        <g transform="translate(-35, 154) rotate(-4)">
                          <rect x="0" y="2" width="27" height="30" rx="4" fill={isDark ? '#4a3b2b' : '#C99A6A'} stroke={isDark ? '#33291e' : '#B08152'} strokeWidth="0.9" />
                          <rect x="8.5" y="-1" width="10" height="5" rx="2" fill="#64748B" />
                          <rect x="3" y="6" width="21" height="22" rx="2" fill={isDark ? '#2a2a2a' : '#FFFFFF'} />
                          <path d="M 6 12.5 L 7.8 14.3 L 11 10.5" fill="none" stroke="#2E9E6B" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="13.5" y1="12.5" x2="20.5" y2="12.5" stroke={isDark ? '#4a4a4a' : '#CBD5E1'} strokeWidth="1.7" strokeLinecap="round" />
                          <path d="M 6 19 L 7.8 20.8 L 11 17" fill="none" stroke="#2E9E6B" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="13.5" y1="19" x2="19.5" y2="19" stroke={isDark ? '#4a4a4a' : '#CBD5E1'} strokeWidth="1.7" strokeLinecap="round" />
                        </g>
                        {urgentCount > 0 && (
                          <g transform="translate(-8, 155)">
                            <rect x="-8.5" y="-8.5" width="17" height="17" rx="8.5" fill="#DC2626" stroke={isDark ? '#1b1b1b' : '#FFFFFF'} strokeWidth="1.6" />
                            <text x="0" y="3.2" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#FFFFFF">
                              {urgentCount > 9 ? '9+' : urgentCount}
                            </text>
                          </g>
                        )}
                      </g>
                    </g>
                    <ellipse cx="-8" cy="183.5" rx="5.2" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                    <g className={`tv-rest-hand ${isWaving && isRight ? 'is-hidden' : ''}`}>
                      <ellipse cx="22" cy="183.5" rx="5.2" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                    </g>
                  </>
                )}

                {char.id === 'wiro' && (
                  <>
                    <ellipse cx="-8" cy="188.5" rx="23" ry="2.6" fill={isDark ? '#000000' : '#8C7156'} opacity={isDark ? 0.32 : 0.18} />
                    <g
                      className={`tv-box tv-prop-btn ${boxOpen ? 'is-open' : ''}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        setBoxOpen(true)
                        impulseBounce(1, 0.055, -2.8)
                        if (!runningRef.current && !conversingRef.current) sayOnce(1, 'Dus aman, bos.', 'happy', 1250)
                        scheduleTimeout(() => setBoxOpen(false), 950)
                      }}
                    >
                      <g transform="translate(-29, 164)">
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
                    <ellipse cx="-16" cy="186.5" rx="18" ry="2.3" fill={isDark ? '#000000' : '#8C7156'} opacity={isDark ? 0.3 : 0.16} />
                    <g
                      className="tv-prop-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (pendingCount > 0 && onReview) onReview()
                        else handleClickChar(idx)
                      }}
                    >
                      <g className="tv-prop-lift">
                        <g transform="translate(-33, 159) rotate(-3)">
                          <rect x="3" y="-3" width="25" height="11" rx="2" fill={isDark ? '#2a2a2a' : '#FFFFFF'} stroke={isDark ? '#3d3d3d' : '#E2E8F0'} strokeWidth="0.9" />
                          <rect x="0" y="2" width="32" height="24" rx="4" fill="#E5732B" stroke="#C85D1B" strokeWidth="0.9" />
                          <rect x="5" y="8.5" width="14" height="2.8" rx="1.4" fill="#FFF7F2" opacity="0.9" />
                        </g>
                        {pendingCount > 0 && (
                          <g transform="translate(0, 157)">
                            <rect x="-8.5" y="-8.5" width="17" height="17" rx="8.5" fill="#D97706" stroke={isDark ? '#1b1b1b' : '#FFFFFF'} strokeWidth="1.7" />
                            <text x="0" y="3.2" textAnchor="middle" fontSize="9" fontWeight="700" fill="#FFFFFF">
                              {pendingCount > 9 ? '9+' : pendingCount}
                            </text>
                          </g>
                        )}
                      </g>
                    </g>
                    <ellipse cx="-5" cy="183.5" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                    <g className={`tv-rest-hand ${isWaving && isRight ? 'is-hidden' : ''}`}>
                      <ellipse cx="22" cy="183.5" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                    </g>
                  </>
                )}

                {char.id === 'tari' && (
                  <>
                    <ellipse cx="14" cy="188.5" rx="20" ry="2.4" fill={isDark ? '#000000' : '#8C7156'} opacity={isDark ? 0.3 : 0.16} />
                    <g
                      className={`tv-tablet tv-prop-btn ${laptopLive ? 'is-live' : ''}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        setTabletBoost(true)
                        if (!runningRef.current && !conversingRef.current) sayOnce(3, 'Aku pantau tokonya.', 'happy', 1250)
                        scheduleTimeout(() => setTabletBoost(false), 1700)
                      }}
                    >
                      <g transform="translate(-4, 164)">
                        <g className="tv-prop-lift">
                          <rect x="0" y="0" width="36" height="24" rx="4.5" fill="#232D3F" />
                          <rect x="2.6" y="2.6" width="30.8" height="18.8" rx="2.5" fill={isDark ? '#1f1f1f' : '#F8FAFC'} />
                          <rect className="tv-bar b1" x="7" y="13" width="4.8" height="5.8" rx="1.2" fill="#C4B5FD" />
                          <rect className="tv-bar b2" x="15.5" y="9.5" width="4.8" height="9.3" rx="1.2" fill="#A78BFA" />
                          <rect className="tv-bar b3" x="24" y="6" width="4.8" height="12.8" rx="1.2" fill="#8A5CE0" />
                        </g>
                      </g>
                    </g>
                    <g className={`tv-rest-hand ${isWaving && !isRight ? 'is-hidden' : ''}`}>
                      <ellipse cx="-24" cy="183.5" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                    </g>
                    <ellipse cx="32" cy="183.5" rx="5.1" ry="4" fill={char.skinA} stroke={char.skinShadow} strokeWidth="0.7" />
                  </>
                )}
              </g>
            )
          })}
        </svg>

        {memoIdx !== null && (
          <div
            className="tv-memo"
            style={{ left: `${CHARACTERS[memoIdx].pct}%`, '--memo-c': CHARACTERS[memoIdx].accent } as CSSProperties}
            aria-hidden="true"
          />
        )}

        {bubble && bubbleStyle && (
          <span key={`pop-${bubble.id}`} className="tv-pop" style={bubbleStyle} role="status" aria-live="polite">
            {bubble.fromRun && (
              <span className="tv-pop-speaker">
                <i className="tv-pop-dot" aria-hidden="true" />
                {CHARACTERS[bubble.idx].name}
              </span>
            )}
            <span>{bubble.text}</span>
          </span>
        )}

        {typingIdx !== null && (
          <span
            key={`typing-${typingIdx}`}
            className="tv-typing-pill"
            style={{
              left: TYPING_POS[typingIdx].left,
              top: TYPING_POS[typingIdx].top,
              '--c': CHARACTERS[typingIdx].accent,
            } as CSSProperties}
            aria-hidden="true"
          >
            <i />
            <i />
            <i />
          </span>
        )}

        {heart && (
          <span
            key={heart.key}
            className="tv-heart"
            style={{ left: `${CHARACTERS[heart.idx].pct}%`, top: `${((64 + CHARACTERS[heart.idx].dy) / 260) * 100}%` }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24">
              <path d="M12 21s-7-4.6-9.3-9.1C1 8.5 3 5 6.5 5c2 0 3.5 1.1 4.5 2.6C12 6.1 13.5 5 15.5 5 19 5 21 8.5 19.3 11.9 17 16.4 12 21 12 21z" fill="#F472B6" />
            </svg>
          </span>
        )}

        {hoveredIdx !== null && (
          <span className="tv-name-chip" style={{ '--c': CHARACTERS[hoveredIdx].accent } as CSSProperties}>
            <strong>{CHARACTERS[hoveredIdx].name}</strong> · {CHARACTERS[hoveredIdx].role}
          </span>
        )}
      </div>

      {bubble && bubble.fromRun && (
        <div
          key={`mob-${bubble.id}`}
          className="tv-chat-strip"
          style={{ '--c': CHARACTERS[bubble.idx].accent } as CSSProperties}
          role="status"
          aria-live="polite"
        >
          <span className="tv-chat-avatar" aria-hidden="true">
            {CHARACTERS[bubble.idx].name.charAt(0)}
          </span>
          <div className="tv-chat-body">
            <div className="tv-chat-meta">
              <strong>{CHARACTERS[bubble.idx].name}</strong>
              <small>{CHARACTERS[bubble.idx].role}</small>
            </div>
            <span className="tv-chat-text">{bubble.text}</span>
          </div>
          {typingIdx !== null && (
            <span
              className="tv-chat-next"
              style={{ '--nc': CHARACTERS[typingIdx].accent } as CSSProperties}
              aria-hidden="true"
            >
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
      )}
    </>
  )
}