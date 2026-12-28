import type { BriefEvidence, BriefItem, ConflictItem, RunBrief } from '../../types/agent'

type Rec = Record<string, unknown>

function isRecord(value: unknown): value is Rec {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function toStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

function toNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function toStrArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value
    .map((entry) => {
      if (typeof entry === 'string') return entry
      if (isRecord(entry)) {
        const tool = typeof entry.tool === 'string' ? entry.tool : ''
        const summary = typeof entry.summary === 'string' ? entry.summary : typeof entry.detail === 'string' ? entry.detail : ''
        if (tool && summary) return `${tool}: ${summary}`
        return tool || summary || JSON.stringify(entry)
      }
      return ''
    })
    .filter(Boolean)
}


export function toEvidenceList(value: unknown): BriefEvidence[] | undefined {
  if (!Array.isArray(value)) return undefined
  const list: BriefEvidence[] = []
  for (const entry of value) {
    if (typeof entry === 'string') {
      const text = entry.trim()
      if (!text) continue
      const sep = text.indexOf(':')
      if (sep > 0 && /^[a-z][a-z0-9_]*$/i.test(text.slice(0, sep).trim())) {
        list.push({ tool: text.slice(0, sep).trim(), summary: text.slice(sep + 1).trim() })
      } else {
        list.push({ summary: text })
      }
      continue
    }
    if (isRecord(entry)) {
      const tool = toStr(entry.tool) ?? toStr(entry.name) ?? toStr(entry.source)
      const summary =
        toStr(entry.summary) ??
        toStr(entry.detail) ??
        toStr(entry.message) ??
        toStr(entry.note) ??
        toStr(entry.value)
      if (tool || summary) {
        list.push({ tool, summary: summary ?? '' })
      } else {
        list.push({ summary: JSON.stringify(entry) })
      }
    }
  }
  return list
}

export type BriefPlanView = {
  kind: 'transfer' | 'purchase_order' | 'shelf' | 'adjustment' | 'unknown'
  label: string
  qty?: number
  fromName?: string
  toName?: string
  supplierName?: string
  cost?: number
  leadTimeDays?: number
  note?: string
  raw: Rec
}

export function readBriefPlan(raw: unknown): BriefPlanView {
  const rec = isRecord(raw) ? raw : {}
  const actionType = (
    toStr(rec.action_type) ??
    toStr(rec.type) ??
    toStr(rec.kind) ??
    toStr(rec.strategy) ?? 
    ''
  ).toLowerCase()
  const fromName = toStr(rec.from_location_name) ?? toStr(rec.from_name) ?? toStr(rec.source_location_name)
  const toName =
    toStr(rec.to_location_name) ?? toStr(rec.to_name) ?? toStr(rec.destination_name) ?? toStr(rec.branch_name)
  const supplierName = toStr(rec.supplier_name) ?? toStr(rec.supplier)
  const qty =
    toNum(rec.qty) ??
    toNum(rec.quantity) ??
    toNum(rec.needed_qty) ?? 
    toNum(rec.qty_recommended) ??
    toNum(rec.recommended_qty)
  const cost = toNum(rec.total) ?? toNum(rec.estimated_cost) ?? toNum(rec.total_amount)
  const leadTimeDays = toNum(rec.lead_time_days)
  const note = toStr(rec.note) ?? toStr(rec.reason)

  if (actionType.includes('transfer') || (fromName && toName && !supplierName)) {
    return {
      kind: 'transfer',
      label: 'Transfer antar lokasi',
      qty,
      fromName,
      toName,
      note,
      raw: rec,
    }
  }
  if (actionType.includes('purchase') || actionType.includes('po') || supplierName) {
    return {
      kind: 'purchase_order',
      label: 'Usul PO supplier',
      qty,
      supplierName,
      cost,
      leadTimeDays,
      note,
      raw: rec,
    }
  }
  if (actionType.includes('shelf') || actionType.includes('replenish') || actionType.includes('fill')) {
    return {
      kind: 'shelf',
      label: 'Isi ulang rak',
      qty,
      toName,
      note,
      raw: rec,
    }
  }
  if (actionType.includes('adjust')) {
    return {
      kind: 'adjustment',
      label: 'Penyesuaian stok',
      qty,
      note,
      raw: rec,
    }
  }
  return {
    kind: 'unknown',
    label: actionType ? actionType.replace(/_/g, ' ') : 'Rencana aksi',
    qty,
    fromName,
    toName,
    supplierName,
    cost,
    note,
    raw: rec,
  }
}

export function mapBriefItem(raw: unknown): BriefItem | null {
  if (!isRecord(raw)) return null
  const planRaw = isRecord(raw.plan_json) ? raw.plan_json : isRecord(raw.plan) ? raw.plan : undefined
  return {
    id: String(raw.id ?? ''),
    productId: toStr(raw.product_id) ?? toStr(raw.productId),
    productName: toStr(raw.product_name) ?? toStr(raw.productName),
    branchId: toStr(raw.branch_id) ?? toStr(raw.branchId),
    branchName: toStr(raw.branch_name) ?? toStr(raw.branchName),
    category: toStr(raw.category_name) ?? toStr(raw.category) ?? toStr(raw.categoryName),
    conflict: Boolean(raw.conflict),
    conflictNote: toStr(raw.conflict_note) ?? toStr(raw.conflictNote),
    plan: planRaw,
    evidence: toEvidenceList(raw.evidence_json) ?? toEvidenceList(raw.evidence),
  }
}

function flattenByCategory(byCategory: unknown): unknown[] {
  if (!isRecord(byCategory)) return []
  return Object.values(byCategory).flatMap((group) => (Array.isArray(group) ? group : []))
}

export function mapBriefResponse(value: unknown, runId: string): RunBrief {
  const outer = isRecord(value) ? value : {}
  const data = isRecord(outer.data) ? outer.data : outer
  const rawItems = Array.isArray(data.items) ? data.items : flattenByCategory(data.by_category)
  const items = rawItems
    .map(mapBriefItem)
    .filter((item): item is BriefItem => item !== null)
  const rawConflicts = Array.isArray(data.conflicts) ? data.conflicts : items.filter((item) => item.conflict)
  const conflicts: ConflictItem[] = rawConflicts.filter(isRecord).map((entry, index) => ({
    id: String(entry.id ?? `${runId}-conflict-${index}`),
    divisions: [],
    title: String(entry.title ?? entry.product_name ?? 'Konflik kebutuhan pasokan'),
    detail: String(entry.note ?? entry.detail ?? entry.conflict_note ?? ''),
    productId: toStr(entry.product_id),
    branchId: toStr(entry.branch_id),
    resolution: toStr(entry.resolution),
    severity:
      entry.severity === 'low' || entry.severity === 'medium' || entry.severity === 'high'
        ? entry.severity
        : undefined,
  }))

  return {
    id: toStr(data.id) ?? toStr(data.brief_id) ?? runId,
    runId: toStr(data.run_id) ?? runId,
    title: toStr(data.title) ?? 'Brief Manager',
    summary:
      toStr(data.summary) ??
      (toNum(data.total_items) !== undefined
        ? `${data.total_items} item usulan${toNum(data.conflicts_count) ? ` · ${data.conflicts_count} konflik` : ''}${toStr(data.snapshot_id) ? ` · snapshot ${toStr(data.snapshot_id)}` : ''}`
        : ''),
    conflicts,
    items,
    recommendations: toStrArray(data.recommendations),
    createdAt: toStr(data.created_at) ?? toStr(data.generated_at),
  }
}

export function groupBriefByCategory(items: BriefItem[]) {
  const map = new Map<string, BriefItem[]>()
  items.forEach((item) => {
    const key = item.category ?? 'Lainnya'
    const list = map.get(key) ?? []
    list.push(item)
    map.set(key, list)
  })
  return Array.from(map.entries()).map(([category, list]) => ({ category, items: list }))
}
