import { useEffect, useRef } from 'react'
import { driver, type Config, type DriveStep, type Driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import { useLocation, useNavigate } from 'react-router'
import { useAuthStore } from '../../stores/auth-store'
import { seenKeyFor, tourKeyFor, useTourStore } from '../../stores/tour-store'
import { canSee } from '../../lib/permission'
import { buildTourSteps, type TourStep } from './tour-steps'
import './guided-tour.css'

/** Batas waktu menunggu halaman & target tur siap (ms). */
const ROUTE_WAIT_MS = 6000
const ELEMENT_WAIT_MS = 4000

type StepMeta = TourStep & { drive: DriveStep }

function toDriveStep(step: TourStep): DriveStep {
  const popover = {
    title: step.title,
    description: step.description,
    side: step.side,
    align: step.align,
  }
  if (!step.element) return { popover }
  return { element: step.element, popover }
}

/** Promise tidur yang bisa dibatalkan; tidak pernah reject. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const onAbort = () => {
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Tunggu sampai `predicate` bernilai true. Dicek ulang lewat MutationObserver
 * agar elemen yang baru dirender setelah data dimuat ikut tertangkap.
 */
function waitUntil(
  predicate: () => boolean,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<boolean> {
  if (predicate()) return Promise.resolve(true)
  if (signal?.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: boolean) => {
      if (settled) return
      settled = true
      observer.disconnect()
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const observer = new MutationObserver(() => {
      if (predicate()) finish(true)
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    const timer = window.setTimeout(() => finish(predicate()), timeoutMs)
    const onAbort = () => finish(false)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function isVisible(element: Element | null): boolean {
  if (!element) return false
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

/** Elemen ada di DOM DAN terlihat; jika tidak, cari elemen pertama yang cocok. */
function findTarget(selector: string): Element | null {
  const list = document.querySelectorAll(selector)
  for (const node of list) {
    if (isVisible(node)) return node
  }
  return list[0] ?? null
}

export function GuidedTour() {
  const user = useAuthStore((s) => s.user)
  const seen = useTourStore((s) => s.seen)
  const activeTour = useTourStore((s) => s.activeTour)
  const nonce = useTourStore((s) => s.nonce)
  const start = useTourStore((s) => s.start)
  const stop = useTourStore((s) => s.stop)
  const autoStart = useTourStore((s) => s.autoStart)
  const markSeen = useTourStore((s) => s.markSeen)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const userKey = tourKeyFor(user)
  const role = user?.role

  const instanceRef = useRef<Driver | null>(null)
  const pathnameRef = useRef(pathname)

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  const welcomeSeen = Boolean(userKey && seen[userKey])

  // Tur pertama kali (selamat datang) berjalan sekali per pengguna.
  useEffect(() => {
    if (!userKey || welcomeSeen || activeTour) return
    start('welcome')
  }, [userKey, welcomeSeen, activeTour, start])

  useEffect(() => {
    if (!activeTour || !userKey) return
    const tour = activeTour
    const seenKey = seenKeyFor(tour, userKey)

    // Bersihkan instance sebelumnya (bila ada) sebelum memulai yang baru.
    instanceRef.current?.destroy()
    instanceRef.current = null

    const steps: StepMeta[] = buildTourSteps(role, tour)
      .filter((step) => !step.page || canSee(role, step.page))
      .map((step) => ({ ...step, drive: toDriveStep(step) }))
    if (steps.length === 0) {
      stop()
      return
    }

    let cursor = 0
    let cancelled = false
    let destroyed = false
    let goToken = 0
    const abort = new AbortController()

    const actionAt = new Map<number, TourStep['action']>()
    steps.forEach((step, idx) => {
      if (step.action) actionAt.set(idx, step.action)
    })

    const total = steps.length

    const config: Config = {
      steps: steps.map((step) => step.drive),
      animate: true,
      duration: 320,
      smoothScroll: true,
      overlayOpacity: 0.62,
      overlayColor: '#0f172a',
      stagePadding: 8,
      stageRadius: 12,
      allowClose: true,
      showProgress: true,
      progressText: '{{current}} / {{total}}',
      nextBtnText: 'Lanjut',
      prevBtnText: 'Kembali',
      doneBtnText: 'Selesai',
      closeBtnLabel: 'Tutup tur',
      popoverClass:
        tour === 'simulate' ? 'jr-tour-popover jr-tour-popover--simulate' : 'jr-tour-popover',
      onPopoverRender: (popover) => {
        // Progress = posisi langkah sebenarnya (bukan index driver 0).
        popover.progress.textContent = `${cursor + 1} / ${total}`
        const isLast = cursor >= total - 1
        popover.previousButton.style.display = cursor === 0 ? 'none' : ''
        popover.nextButton.textContent = isLast ? 'Selesai' : 'Lanjut'
      },
      onHighlighted: (_element, _step, opts) => {
        const action = actionAt.get(opts.index ?? cursor)
        if (action === 'simulate' && autoStart) {
          window.dispatchEvent(new CustomEvent('jagarak:simulate'))
        }
      },
      // Tur menavigasi sendiri; jeda dulu agar klik
      // tidak langsung menutup tur sebelum pindah rute.
      overlayClickBehavior: 'none',
      onNextClick: () => {
        if (cursor >= steps.length - 1) {
          finish()
          return
        }
        void go(cursor + 1, 1)
      },
      onPrevClick: () => {
        if (cursor > 0) void go(cursor - 1, -1)
      },
      onDestroyStarted: () => {
        // Tutup sungguhan (close / overlay / Escape) = tandai selesai.
        // Pembersihan internal ditandai lewat `destroyed` lebih dulu.
        if (destroyed) {
          instanceRef.current?.destroy()
          return
        }
        markSeen(seenKey)
        stop()
        destroyed = true
        cancelled = true
        abort.abort()
        instanceRef.current?.destroy()
        instanceRef.current = null
      },
    }

    const instance = driver(config)
    instanceRef.current = instance

    function killSilently() {
      if (destroyed) return
      destroyed = true
      cancelled = true
      abort.abort()
      instanceRef.current?.destroy()
      instanceRef.current = null
    }

    function finish() {
      markSeen(seenKey)
      stop()
      killSilently()
    }

    /**
     * Tampilkan satu langkah: pindah rute bila perlu, tunggu elemen siap,
     * lalu highlight. Mengembalikan true bila berhasil.
     */
    async function show(idx: number): Promise<boolean> {
      if (cancelled || destroyed) return false
      const step = steps[idx]
      if (!step) return false

      // 1) Pindah rute bila langkah berada di halaman lain.
      if (pathnameRef.current !== step.route) {
        navigate(step.route)
        const arrived = await waitUntil(
          () => pathnameRef.current === step.route,
          ROUTE_WAIT_MS,
          abort.signal,
        )
        if (!arrived || cancelled) return false
        // beri waktu render pertama halaman baru sebelum mengecek elemen
        await sleep(80, abort.signal)
      }

      if (cancelled) return false

      // 2) Tunggu halaman selesai memuat data (bila langkah memintanya).
      if (step.waitForReady) {
        const ready = await waitUntil(
          () => document.querySelector('[data-tour-ready]') !== null,
          ROUTE_WAIT_MS,
          abort.signal,
        )
        if (!ready || cancelled) return false
      }

      // 3) Pastikan target ada & tampil.
      if (step.element) {
        const selector = step.element
        const ok = await waitUntil(
          () => isVisible(document.querySelector(selector)),
          ELEMENT_WAIT_MS,
          abort.signal,
        )
        if (!ok || cancelled) return false
      }

      // 4) Pengguna bisa saja sudah pindah halaman selama menunggu.
      if (pathnameRef.current !== step.route) return false
      if (!instance.isActive()) return false

      const driveStep: DriveStep = { popover: step.drive.popover }
      if (step.element) {
        const element = findTarget(step.element)
        if (!element) return false
        driveStep.element = element
      }

      try {
        instance.setSteps([driveStep])
        instance.drive(0)
      } catch {
        return false
      }
      cursor = idx
      return true
    }

    async function go(target: number, dir: 1 | -1): Promise<void> {
      if (cancelled || destroyed) return
      const token = ++goToken
      let idx = target
      let guard = 0
      while (idx >= 0 && idx < steps.length && guard < steps.length) {
        guard += 1
        const ok = await show(idx)
        if (cancelled || destroyed || token !== goToken) return
        if (ok) return
        idx += dir
      }
      if (cancelled || destroyed || token !== goToken) return
      if (dir === 1) {
        finish()
      }
    }

    void go(0, 1)

    return () => {
      killSilently()
    }
  }, [activeTour, nonce, userKey, role, autoStart, markSeen, navigate, stop])

  return null
}
