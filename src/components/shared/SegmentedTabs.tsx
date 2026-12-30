import { useRef, type KeyboardEvent } from 'react'
import './segmented-tabs.css'

export type SegmentedTabItem<T extends string = string> = {
  key: T
  label: string
  count?: number
  title?: string
}


export function SegmentedTabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
  idPrefix,
  dataTour,
}: {
  items: readonly SegmentedTabItem<T>[]
  value: T
  onChange: (key: T) => void
  ariaLabel: string
  className?: string
  idPrefix?: string
  dataTour?: string
}) {
  const listRef = useRef<HTMLDivElement>(null)

  function focusTab(key: T) {
    if (!listRef.current) return
    const target = listRef.current.querySelector<HTMLButtonElement>(`[data-tab-key="${CSS.escape(key)}"]`)
    target?.focus()
    target?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => item.key === value)
    if (index < 0) return
    let next: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % items.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    if (next === null) return
    event.preventDefault()
    const nextKey = items[next].key
    onChange(nextKey)
    focusTab(nextKey)
  }

  return (
    <div
      ref={listRef}
      className={`segmented-tabs${className ? ` ${className}` : ''}`}
      role="tablist"
      aria-label={ariaLabel}
      data-tour={dataTour}
      onKeyDown={handleKeyDown}
    >
      {items.map((item) => {
        const active = item.key === value
        const id = idPrefix ? `${idPrefix}-${item.key}` : undefined
        return (
          <button
            key={item.key}
            id={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={idPrefix ? `${idPrefix}-panel` : undefined}
            title={item.title}
            data-tab-key={item.key}
            tabIndex={active ? 0 : -1}
            className={`segmented-tab${active ? ' is-active' : ''}`}
            onClick={() => onChange(item.key)}
          >
            <span className="segmented-tab-label">{item.label}</span>
            {item.count !== undefined && <span className="segmented-tab-count">{item.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
