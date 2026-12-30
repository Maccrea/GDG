import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import './filter-dropdown.css'

export type FilterDropdownOption = {
  value: string
  label: string
}

type FilterDropdownProps = {
  value: string
  options: readonly FilterDropdownOption[]
  onChange: (value: string) => void
  ariaLabel: string
  placeholder?: string
  icon?: ReactNode
  variant?: 'compact' | 'topbar' | 'brief'
  menuFullWidth?: boolean
}

export function FilterDropdown({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  icon,
  variant = 'compact',
  menuFullWidth = false,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false)
  const [align, setAlign] = useState<'left' | 'right'>('right')
  const wrapRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open) return
    const wrap = wrapRef.current
    const menu = menuRef.current
    if (!wrap || !menu) return
    const wrapRect = wrap.getBoundingClientRect()
    const menuWidth = menu.offsetWidth
    const vw = window.innerWidth
    const fitsRight = wrapRect.right >= menuWidth
    const fitsLeft = wrapRect.left + menuWidth <= vw
    let next: 'left' | 'right' = align
    if (align === 'right' && !fitsRight && fitsLeft) next = 'left'
    else if (align === 'left' && !fitsLeft && fitsRight) next = 'right'
    if (next !== align) setAlign(next)
  }, [open, align])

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

  const selectedOption = options.find((option) => option.value === value)

  return (
    <div
      className={`filter-dropdown filter-dropdown--${variant}`}
      ref={wrapRef}
      data-menu-align={align}
      data-menu-full={menuFullWidth ? 'true' : undefined}
    >
      <button
        type="button"
        className={`filter-dropdown-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        {icon}
        <span>{selectedOption?.label ?? placeholder ?? ''}</span>
        <ChevronDown size={14} strokeWidth={2} className="filter-dropdown-chevron" aria-hidden="true" />
      </button>

      {open && (
        <ul className="filter-dropdown-menu" role="listbox" aria-label={ariaLabel} ref={menuRef}>
          {options.map((option) => {
            const active = value === option.value
            return (
              <li key={option.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`filter-dropdown-option${active ? ' is-active' : ''}`}
                  onClick={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                >
                  <span>{option.label}</span>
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
