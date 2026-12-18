import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, MapPin } from 'lucide-react'
import type { Branch } from '../../types/models'

function BranchFilterDropdown({
  branch,
  branches,
  onBranchChange,
}: {
  branch: string
  branches: Branch[]
  onBranchChange: (branch: string) => void
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const options = ['Semua cabang', ...branches.map((item) => item.name)]

  return (
    <div className="branch-filter" ref={wrapRef}>
      <button
        type="button"
        className={`branch-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter cabang"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MapPin size={14} strokeWidth={2} aria-hidden="true" />
        <span>{branch || 'Semua cabang'}</span>
        <ChevronDown size={14} strokeWidth={2} className="branch-chevron" aria-hidden="true" />
      </button>

      {open && (
        <ul className="branch-menu" role="listbox" aria-label="Pilih cabang">
          {options.map((option) => {
            const active = branch === option
            return (
              <li key={option} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`branch-option${active ? ' is-active' : ''}`}
                  onClick={() => {
                    onBranchChange(option)
                    setOpen(false)
                  }}
                >
                  <span>{option}</span>
                  {active && <Check size={14} strokeWidth={2.4} aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}