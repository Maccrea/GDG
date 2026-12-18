import { apiRequest } from '../../lib/api-client'
import type { Approval } from '../../types/models'
import type { ListResponse } from '../../types/api'

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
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

function mapApproval(value: unknown): Approval {
  if (!isRecord(value)) throw new Error('Format data persetujuan dari backend tidak valid.')
  if (typeof value.type === 'string' && typeof value.detail === 'string' &&
      typeof value.id === 'string' && typeof value.title === 'string') {
    return {
      id: value.id,
      title: value.title,
      detail: value.detail,
      amount: typeof value.amount === 'number' ? value.amount : 0,
      type: value.type === 'stock_transfer' || value.type === 'stock_adjustment' ? value.type : 'purchase_order',
      status: mapApprovalStatus(value.status),
      quantity: typeof value.quantity === 'number' ? value.quantity : undefined,
      unitPrice: typeof value.unitPrice === 'number' ? value.unitPrice : undefined,
      itemName: typeof value.itemName === 'string' ? value.itemName : undefined,
      riskLevel: value.riskLevel === 'low' || value.riskLevel === 'medium' || value.riskLevel === 'high'
        ? value.riskLevel
        : undefined,
    }
  }

  const payload = isRecord(value.modified_payload)
    ? value.modified_payload
    : isRecord(value.payload)
      ? value.payload
      : {}
  const items = Array.isArray(payload.items) ? payload.items.filter(isRecord) : []
  const firstItem = items[0] ?? {}
  const actionType = String(value.action_type ?? '')
  const type: Approval['type'] = actionType.includes('transfer')
    ? 'stock_transfer'
    : actionType.includes('adjustment')
      ? 'stock_adjustment'
      : 'purchase_order'
  const quantity =
    numberField(firstItem, 'qty') ??
    numberField(firstItem, 'qty_ordered') ??
    numberField(payload, 'qty')
  const unitPrice = numberField(firstItem, 'unit_price')
  const amount =
    type === 'stock_transfer'
      ? numberField(payload, 'total_amount') ?? 0
      : numberField(payload, 'total') ??
        numberField(payload, 'total_amount') ??
        (quantity !== undefined && unitPrice !== undefined ? quantity * unitPrice : 0)
  const mappedStatus = mapApprovalStatus(value.status)

  return {
    id: String(value.id ?? ''),
    title: String(value.title ?? 'Usulan baru'),
    detail: String(value.reasoning ?? value.detail ?? ''),
    amount,
    type,
    status: mappedStatus,
    quantity,
    unitPrice,
    itemName: typeof firstItem.product_name === 'string' ? firstItem.product_name : undefined,
    riskLevel:
      value.risk === 'low' || value.risk === 'medium' || value.risk === 'high'
        ? value.risk
        : undefined,
    payload,
  }
}

type BackendApproval = RecordValue

export async function getApprovals(runId?: string) {
  const query = new URLSearchParams({ status: 'pending', limit: '100' })
  if (runId) query.set('run_id', runId)
  const response = await apiRequest<ListResponse<unknown>>(`/approvals?${query}`)
  return response.data.map(mapApproval)
}

export async function approve(id: string) {
  return apiRequest<unknown>(`/approvals/${encodeURIComponent(id)}/approve`, { method: 'POST' })
}

export async function modifyApproval(id: string, note: string, updatedPayload?: Record<string, unknown>) {
  if (import.meta.env.VITE_USE_MOCK === 'true') {
    return apiRequest<unknown>(`/approvals/${encodeURIComponent(id)}/modify`, {
      method: 'POST',
      body: { payload: updatedPayload, note },
    })
  }
  let payload = updatedPayload
  if (!payload) {
    const approval = await apiRequest<BackendApproval>(`/approvals/${encodeURIComponent(id)}`)
    payload = isRecord(approval.modified_payload)
      ? approval.modified_payload
      : isRecord(approval.payload)
        ? approval.payload
        : {}
  }
  return apiRequest<unknown>(`/approvals/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    body: { payload, note },
  })
}

export function rejectApproval(id: string, reason: string) {
  return apiRequest<unknown>(`/approvals/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: { reason },
  })
}
