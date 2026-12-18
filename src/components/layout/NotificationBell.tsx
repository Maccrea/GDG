import { useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { formatWibDate } from '../../lib/format'
import { useNotificationStore } from '../../stores/notification-store'

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const items = useNotificationStore((state) => state.items)
  const markAllRead = useNotificationStore((state) => state.markAllRead)
  const unreadCount = items.filter((item) => !item.read).length

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div className="notification-wrap" ref={wrapRef}>
      <button
        type="button"
        className="icon-button notification-button"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Buka notifikasi (${unreadCount} belum dibaca)` : 'Buka notifikasi'}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={16} strokeWidth={1.9} />
        {unreadCount > 0 && <i>{unreadCount > 99 ? '99+' : unreadCount}</i>}
      </button>

      {open && (
        <div className="notification-popover" role="dialog" aria-label="Daftar notifikasi">
          <b>
            Notifikasi <small>{unreadCount} belum dibaca</small>
          </b>

          {items.length ? (
            items.slice(0, 5).map((item) => (
              <p key={item.id}>
                <i className={`notice-dot ${item.read ? 'green' : 'amber'}`} aria-hidden="true" />
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {item.message} · {formatWibDate(item.createdAt)}
                  </small>
                </span>
              </p>
            ))
          ) : (
            <p>
              <span>
                <strong>Belum ada notifikasi</strong>
                <small>Aktivitas penting akan muncul di sini.</small>
              </span>
            </p>
          )}

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => {
                markAllRead()
                setOpen(false)
              }}
            >
              Tandai sudah dibaca
            </button>
          )}
        </div>
      )}
    </div>
  )
}