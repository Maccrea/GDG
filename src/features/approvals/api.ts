import { approvalsService, type ApprovalOut } from '../../services/jagarak'
import type { Approval } from '../../types/models'

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Ambil payload efektif: payload_json (v2) → modified_payload → payload (legacy). */
function approvalPayload(value: RecordValue): RecordValue {
  if (isRecord(value.modified_payload)) return value.modified_payload
  if (isRecord(value.payload_json)) return value.payload_json
  if (isRecord(value.payload)) return value.payload
  return {}
}

function numberField(record: RecordValue, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function mapApprovalStatus(status: unknown): Approval['status'] {
  if (
    status === 'pending' ||
    status === 'approved' ||
    status === 'modified' ||
    status === 'rejected' ||
    status === 'expired'
  ) {
    return status
  }
  throw new Error(`Status approval dari backend tidak dikenal: ${String(status)}`)
}

function mapApproval(value: ApprovalOut): Approval {
  if (!isRecord(value)) throw new Error('Format data persetujuan dari backend tidak valid.')
  const raw = value as unknown as RecordValue
  const payload = approvalPayload(raw)
  const items = Array.isArray(payload.items) ? payload.items.filter(isRecord) : []
  const firstItem = items[0] ?? {}
  const actionType = String(raw.action_type ?? '')
  const type: Approval['type'] = actionType.includes('transfer')
    ? 'stock_transfer'
    : actionType.includes('adjustment')
      ? 'stock_adjustment'
      : 'purchase_order'
  const quantity =
    numberField(firstItem, 'qty') ?? numberField(firstItem, 'qty_ordered') ?? numberField(payload, 'qty') ?? numberField(payload, 'delta')
  const unitPrice = numberField(firstItem, 'unit_price')
  const amount =
    type === 'stock_transfer'
      ? numberField(payload, 'total_amount') ?? 0
      : numberField(payload, 'total') ??
      numberField(payload, 'total_amount') ??
      (quantity !== undefined && unitPrice !== undefined ? quantity * unitPrice : 0)

  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence
      .map((entry) => {
        if (typeof entry === 'string') return entry
        if (!isRecord(entry)) return ''
        const tool = typeof entry.tool === 'string' ? entry.tool : ''
        const summary = typeof entry.summary === 'string' ? entry.summary : ''
        return [tool, summary].filter(Boolean).join(': ')
      })
      .filter(Boolean)
    : undefined

  // Judul & detail v2: tidak ada field title/reasoning — turunkan dari payload.
  const productName =
    typeof firstItem.product_name === 'string'
      ? firstItem.product_name
      : typeof payload.product_name === 'string'
        ? payload.product_name
        : typeof firstItem.product_id === 'string'
          ? firstItem.product_id
          : typeof payload.product_id === 'string'
            ? payload.product_id
            : undefined
  const supplierName = typeof payload.supplier_name === 'string' ? payload.supplier_name : undefined
  const fallbackTitle =
    type === 'purchase_order'
      ? `PO ${supplierName ?? 'supplier'}${items.length ? `, ${items.length} SKU` : ''}`
      : type === 'stock_transfer'
        ? `Transfer ${productName ?? 'stok'}${quantity ? ` (${quantity} unit)` : ''}`
        : `Penyesuaian stok${productName ? ` ${productName}` : ''}${quantity ? ` (${quantity > 0 ? '+' : ''}${quantity})` : ''}`
  const fallbackDetail =
    typeof payload.reason === 'string'
      ? payload.reason
      : [
          supplierName ? `Supplier: ${supplierName}` : '',
          typeof payload.from_location_id === 'string' && typeof payload.to_location_id === 'string'
            ? `Dari ${payload.from_location_id} ke ${payload.to_location_id}`
            : '',
          payload.total !== undefined ? `Total: Rp${Number(payload.total).toLocaleString('id-ID')}` : '',
        ]
          .filter(Boolean)
          .join(' · ')

  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? fallbackTitle),
    detail: String(raw.reasoning ?? raw.detail ?? fallbackDetail),
    amount,
    type,
    status: mapApprovalStatus(raw.status),
    quantity,
    unitPrice,
    itemName: productName,
    riskLevel:
      raw.risk === 'low' || raw.risk === 'medium' || raw.risk === 'high'
        ? raw.risk
        : undefined,
    payload,
    runId: typeof raw.run_id === 'string' ? raw.run_id : undefined,
    evidence,
    requiredRole: typeof raw.required_role === 'string' ? raw.required_role : undefined,
  }
}

export async function getApprovals(runId?: string) {
  const response = await approvalsService.listApprovals({ status: 'pending', limit: 100, run_id: runId })
  return response.data.map(mapApproval)
}

export function approve(id: string, note?: string) {
  return approvalsService.approveApproval(id, note)
}

export async function modifyApproval(id: string, note: string, updatedPayload?: Record<string, unknown>) {
  let payload = updatedPayload
  if (!payload) {
    const approval = (await approvalsService.getApproval(id)) as RecordValue
    payload = approvalPayload(approval)
  }
  return approvalsService.modifyApproval(id, payload, note)
}

export function rejectApproval(id: string, reason: string) {
  return approvalsService.rejectApproval(id, reason)
}

export function getApprovalDetail(id: string) {
  return approvalsService.getApproval(id)
}
