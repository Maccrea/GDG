import { useEffect, useRef } from 'react'
import { driver, type Config, type DriveStep, type Driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import { useLocation, useNavigate } from 'react-router'
import { useAuthStore } from '../../stores/auth-store'
import { seenKeyFor, tourKeyFor, useTourStore } from '../../stores/tour-store'
import { buildTourSteps, type TourStep } from './tour-steps'
import './guided-tour.css'

const ROUTE_WAIT_MS = 4000
const ELEMENT_WAIT_MS = 3000

function waitFor(selector: string, timeoutMs: number, signal: AbortSignal): Promise<Element | null> {
  const existing = document.querySelector(selector)
  if (existing) return Promise.resolve(existing)
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: Element | null) => {
      if (settled) return
      settled = true
      observer.disconnect()
      window.clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const observer = new MutationObserver(() => {
      const found = document.querySelector(selector)
      if (found) finish(found)
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    const onAbort = () => finish(null)
    signal.addEventListener('abort', onAbort)
  })
}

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

/**
 * Tur berpemandu sekali-jalan per pengguna. Langkah dengan `route` akan
 * menavigasi dulu, menunggu halaman siap, lalu menyorot elemennya.
 */
export function GuidedTour() {
  const user = useAuthStore((s) => s.user)
  const seen = useTourStore((s) => s.seen)
  const activeTour = useTourStore((s) => s.activeTour)
  const nonce = useTourStore((s) => s.nonce)
  const start = useTourStore((s) => s.start)
  const stop = useTourStore((s) => s.stop)
  const activeAutoStart = useTourStore((s) => s.autoStart)
  const markSeen = useTourStore((s) => s.markSeen)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const instanceRef = useRef<Driver | null>(null)
  const pathnameRef = useRef(pathname)
  const userKey = tourKeyFor(user)

  // Sinkronkan path terkini di luar render (menghindari update ref saat render).
  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  // Auto-start untuk pengguna baru; user yang sudah pernah melihat tur tidak diganggu.
  const welcomeSeen = Boolean(userKey && seen[userKey])
  useEffect(() => {
    if (!userKey || welcomeSeen || activeTour) return
    start('welcome')
  }, [userKey, welcomeSeen, activeTour, start])

  // Jalankan tur setiap kali diminta (login pertama, tombol Panduan, atau dari simulasi).
  useEffect(() => {
    if (!activeTour || !userKey) return
    const tour = activeTour
    const seenKey = seenKeyFor(tour, userKey)
    let cancelled = false
    const abort = new AbortController()
    const steps = buildTourSteps(user?.role, tour)

    const run = async () => {
      const driveSteps: DriveStep[] = []
      for (const step of steps) {
        if (cancelled) return
        if (step.route && pathnameRef.current !== step.route) {
          navigate(step.route)
          // Beri route waktu merender halaman sebelum mencari elemen.
          await new Promise((resolve) => window.setTimeout(resolve, 150))
          await waitFor('[data-tour-ready]', ROUTE_WAIT_MS, abort.signal)
        }
        if (step.element) {
          const element = await waitFor(step.element, ELEMENT_WAIT_MS, abort.signal)
          if (cancelled) return
          // Elemen belum ada (mis. data masih dimuat): lewati langkah, jangan blokir tur.
          if (!element) continue
        }
        driveSteps.push(toDriveStep(step))
      }
      if (cancelled) return
      if (driveSteps.length === 0) {
        stop()
        return
      }

      // Langkah yang punya `action` dijalankan saat langkah itu mulai tampil (mis. simulasi).
      const actionsByIndex = new Map<number, TourStep['action']>()
      steps.forEach((step, idx) => {
        if (step.action) actionsByIndex.set(idx, step.action)
      })

      const config: Config = {
        steps: driveSteps,
        onHighlighted: (_element, _step, opts) => {
          const action = actionsByIndex.get(opts.index ?? -1)
          if (action === 'simulate' && activeAutoStart) {
            window.dispatchEvent(new CustomEvent('jagarak:simulate'))
          }
        },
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
        popoverClass: tour === 'simulate' ? 'jr-tour-popover jr-tour-popover--simulate' : 'jr-tour-popover',
        onDestroyStarted: () => {
          // Apapun penyebabnya (Selesai, Lewati, Esc, klik overlay),
          // tur ditandai selesai dan tidak muncul otomatis lagi.
          markSeen(seenKey)
          instanceRef.current?.destroy()
        },
        onDestroyed: () => {
          instanceRef.current = null
          stop()
        },
      }

      const instance = driver(config)
      instanceRef.current = instance
      instance.drive(0)
    }

    void run()

    return () => {
      cancelled = true
      abort.abort()
      instanceRef.current?.destroy()
      instanceRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTour, nonce, userKey, activeAutoStart])

  return null
}
