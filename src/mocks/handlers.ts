import sampleResponses from './sample_responses.json'
import { ApiError } from '../types/api'
import type { AgentRun, AgentRunStatus } from '../types/agent'

type FixtureEndpoint = {
  status_code: number
  response?: unknown
  events?: Array<{ event: string; data: unknown }>
}

type FixtureEntry = {
  name: string
  endpoint: FixtureEndpoint
}

type RecordValue = Record<string, unknown>

type MockState = {
  approvals: RecordValue[]
  purchaseOrders: RecordValue[]
  purchaseRequisitions: RecordValue[]
  transfers: RecordValue[]
  inventory: RecordValue[]
  movements: RecordValue[]
  auditLogs: RecordValue[]
  orderDetails: Map<string, RecordValue>
}

type MockDecision = 'approved' | 'modified' | 'rejected'

const fixtures: FixtureEntry[] = Object.entries(sampleResponses.endpoints).map(([name, value]) => ({
  name,
  endpoint: value as FixtureEndpoint,
}))

let runs: AgentRun[] = []
let mockState: MockState
let entitySequence = 0
const runApprovalIds = new Map<string, string>()
const runDecisions = new Map<string, MockDecision>()
const decisionWaiters = new Map<string, (decision: MockDecision | null) => void>()

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function payloadRecord(value: unknown): RecordValue {
  return isRecord(value) ? value : {}
}

function normalizePath(path: string): string {
  return path.replace(/^\/api\/v1(?=\/)/, '')
}

function routeMatches(template: string, pathname: string): boolean {
  const expected = normalizePath(template).split('/').filter(Boolean)
  const actual = normalizePath(pathname.split('?')[0]).split('/').filter(Boolean)
  return expected.length === actual.length && expected.every((segment, index) =>
    segment.startsWith(':') || segment === actual[index],
  )
}

function findFixture(method: string, pathname: string, scenario?: string): FixtureEndpoint | undefined {
  const matches = fixtures.flatMap(({ name, endpoint }) => {
    const separator = name.indexOf(' ')
    if (separator < 0 || name.slice(0, separator) !== method) return []
    const endpointName = name.slice(separator + 1)
    const annotation = endpointName.match(/\(([^)]+)\)$/)?.[1]
    const template = endpointName.replace(/\s+\([^)]+\)$/, '').split('?')[0]
    if (!routeMatches(template, pathname)) return []
    if (annotation && scenario && !annotation.includes(scenario)) return []
    return [{ endpoint, score: annotation && scenario ? 1 : 0 }]
  })
  return matches.sort((a, b) => b.score - a.score)[0]?.endpoint
}

function responseFor(endpoint: FixtureEndpoint | undefined, method: string, pathname: string) {
  if (!endpoint) throw new ApiError(`Contoh response tidak tersedia: ${method} ${pathname}`, 404, 'fixture_not_found')
  if (endpoint.status_code >= 400) {
    throw new ApiError(`Contoh response gagal dengan status ${endpoint.status_code}.`, endpoint.status_code)
  }
  return clone(endpoint.response)
}

function fixtureRecord(path: string): RecordValue {
  return payloadRecord(responseFor(findFixture('GET', path), 'GET', path))
}

function fixtureRows(path: string): RecordValue[] {
  const response = fixtureRecord(path)
  return Array.isArray(response.data) ? response.data.filter(isRecord).map(clone) : []
}

function createInitialMockState(): MockState {
  const detail = fixtureRecord('/purchase-orders/example')
  const orderDetail = payloadRecord(detail)
  const po = payloadRecord(orderDetail.po)
  const orderDetails = new Map<string, RecordValue>()
  if (typeof po.id === 'string') orderDetails.set(po.id, detail)
  return {
    approvals: fixtureRows('/approvals?status=pending'),
    purchaseOrders: fixtureRows('/purchase-orders?limit=100'),
    purchaseRequisitions: fixtureRows('/purchase-requisitions?limit=100'),
    transfers: fixtureRows('/transfers?limit=100'),
    inventory: fixtureRows('/inventory?location_type=shelf&limit=5'),
    movements: fixtureRows('/stock-movements?limit=5'),
    auditLogs: fixtureRows('/audit-logs?limit=100'),
    orderDetails,
  }
}

function nextMockId(): string {
  entitySequence += 1
  return `00000000-0000-4000-8000-${entitySequence.toString(16).padStart(12, '0')}`
}

function resetMockState() {
  entitySequence = 0
  mockState = createInitialMockState()
  runs = []
  runApprovalIds.clear()
  runDecisions.clear()
  decisionWaiters.clear()
}

resetMockState()

export function updateMockRunStatus(runId: string, status: AgentRunStatus) {
  const run = runs.find((item) => item.id === runId)
  if (run) {
    run.status = status
    if (['completed', 'failed', 'cancelled'].includes(status)) {
      run.finishedAt = new Date().toISOString()
    }
  }
}

export function getMockAgentStreamEvents(runId: string) {
  const approvalId = runApprovalIds.get(runId)
  const approval = mockState.approvals.find((item) => item.id === approvalId)
  const isTransfer = String(approval?.action_type ?? '').includes('transfer')
  return (findFixture('GET', '/agent/runs/mock/stream')?.events ?? []).map((event) => {
    if (!isRecord(event.data)) return clone(event)
    if (
      isTransfer &&
      ['tool.called', 'tool.result'].includes(event.event) &&
      event.data.tool === 'draft_purchase_order'
    ) {
      return {
        ...clone(event),
        data: {
          ...clone(event.data),
          tool: 'create_stock_transfer',
          summary: 'Usulan transfer stok siap untuk ditinjau.',
        },
      }
    }
    if (event.event === 'run.completed' && isTransfer) {
      return {
        ...clone(event),
        data: {
          ...clone(event.data),
          summary: 'Usulan transfer stok telah disetujui dan dikirim.',
        },
      }
    }
    if (event.event === 'run.resumed') {
      return {
        ...clone(event),
        data: {
          ...clone(event.data),
          decision: runDecisions.get(runId) ?? event.data.decision,
        },
      }
    }
    if (event.event !== 'approval.required' || !approvalId) return clone(event)
    return {
      ...clone(event),
      data: {
        ...clone(event.data),
        approval_id: approvalId,
        title: typeof approval?.title === 'string' ? approval.title : event.data.title,
      },
    }
  })
}

function appendAuditLog(
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  details: RecordValue,
) {
  mockState.auditLogs.unshift({
    id: nextMockId(),
    actor: actorRole === 'supplier' ? 'Supplier Simulator' : 'Manajer Operasional',
    actor_role: actorRole,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: clone(details),
    is_agent: actorRole === 'agent',
    created_at: nowIso(),
  })
}

export function waitForMockApprovalDecision(
  runId: string,
  signal: AbortSignal,
): Promise<MockDecision | null> {
  const decision = runDecisions.get(runId)
  if (decision) return Promise.resolve(decision)
  if (signal.aborted) return Promise.resolve(null)
  return new Promise((resolve) => {
    const onAbort = () => {
      decisionWaiters.delete(runId)
      resolve(null)
    }
    decisionWaiters.set(runId, (result) => {
      signal.removeEventListener('abort', onAbort)
      resolve(result)
    })
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function nowIso() {
  return new Date().toISOString()
}

function getApprovalPayload(approval: RecordValue): RecordValue {
  return isRecord(approval.modified_payload)
    ? approval.modified_payload
    : payloadRecord(approval.payload)
}

function getOrderItems(payload: RecordValue) {
  const source = Array.isArray(payload.items) ? payload.items.filter(isRecord) : []
  const catalog = fixtureRows('/products?limit=5')
  return source.map((item) => {
    const productId = String(item.product_id ?? '')
    const product = catalog.find((entry) => entry.id === productId)
    return {
      product_id: productId,
      product_sku: String(item.product_sku ?? product?.sku ?? productId),
      product_name: String(item.product_name ?? product?.name ?? 'Produk'),
      qty_ordered: Number(item.qty ?? item.qty_ordered ?? 0),
      qty_received: Number(item.qty_received ?? 0),
      unit_price: Number(item.unit_price ?? 0),
    }
  })
}

function createOrderDetail(order: RecordValue, items: RecordValue[], timeline: RecordValue[] = []) {
  const createdAt = String(order.created_at ?? nowIso())
  const history =
    timeline.length > 0
      ? timeline
      : [
          { status: 'draft', at: createdAt, note: 'Disusun oleh agen' },
          {
            status: String(order.status ?? 'pending_approval'),
            at: createdAt,
            note: 'Menunggu persetujuan',
          },
        ]
  return {
    po: clone(order),
    items: items.map((item) => ({ id: nextMockId(), ...clone(item) })),
    timeline: clone(history),
  } satisfies RecordValue
}

function createTransferProposal(runId: string) {
  const sources = mockState.inventory.filter(
    (item) => item.location_type === 'warehouse' && Number(item.on_hand) > 0,
  )
  const candidate = sources
    .map((source) => ({
      source,
      target: mockState.inventory.find(
        (item) =>
          item.product_id === source.product_id &&
          item.location_type === 'shelf' &&
          Number(item.on_hand) < Number(item.rop),
      ),
    }))
    .find((item) => item.target)
  if (!candidate?.target) {
    throw new ApiError('Tidak ada stok gudang yang bisa ditransfer ke cabang saat ini.', 409, 'no_transfer_candidate')
  }
  const source = candidate.source
  const target = candidate.target
  const sourceQty = Number(source.on_hand)
  const shortfall = Math.max(1, Number(target.rop) - Number(target.on_hand))
  const quantity = Math.min(sourceQty, shortfall)
  const product = findProduct(String(source.product_id))
  const approval: RecordValue = {
    id: nextMockId(),
    run_id: runId,
    action_type: 'stock_transfer',
    risk: 'medium',
    title: `Transfer ${quantity} ${String(source.product_name)} ke ${String(target.branch_name)}`,
    payload: {
      from_location_id: source.location_id,
      from_location_name: source.location_name,
      to_location_id: target.location_id,
      to_location_name: target.location_name,
      items: [{
        product_id: source.product_id,
        product_sku: source.product_sku ?? product?.sku,
        product_name: source.product_name,
        qty: quantity,
      }],
    },
    modified_payload: null,
    reasoning: `Stok gudang tersedia ${sourceQty} unit; ${String(target.branch_name)} membutuhkan ${shortfall} unit untuk mencapai ROP.`,
    evidence: [{ tool: 'get_warehouse_stock', summary: `${sourceQty} unit tersedia di gudang` }],
    status: 'pending',
    required_role: 'ops_manager',
    decision_note: null,
    decided_by: null,
    decided_at: null,
    execution_result: null,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    created_at: nowIso(),
  }
  mockState.approvals.unshift(approval)
  runApprovalIds.set(runId, String(approval.id))
  return approval
}

function upsertPurchaseOrderFromApproval(approval: RecordValue, status: string) {
  const payload = getApprovalPayload(approval)
  const prId = typeof payload.pr_id === 'string' ? payload.pr_id : undefined
  const existingIndex = mockState.purchaseOrders.findIndex(
    (order) => prId && order.pr_id === prId,
  )
  const existing = existingIndex >= 0 ? mockState.purchaseOrders[existingIndex] : undefined
  const id = typeof existing?.id === 'string' ? existing.id : nextMockId()
  const poNumber =
    typeof existing?.po_number === 'string'
      ? existing.po_number
      : `PO-MOCK-${String(entitySequence).padStart(3, '0')}`
  const items = getOrderItems(payload)
  const total = typeof payload.total === 'number'
    ? payload.total
    : items.reduce((sum, item) => sum + Number(item.qty_ordered) * Number(item.unit_price), 0)
  const deliveryLocationId = String(payload.delivery_location_id ?? '')
  const knownLocation = mockState.purchaseOrders.find(
    (order) => order.delivery_location_id === deliveryLocationId,
  )
  const createdAt = String(existing?.created_at ?? nowIso())
  const order: RecordValue = {
    ...existing,
    id,
    po_number: poNumber,
    pr_id: prId ?? null,
    supplier_id: payload.supplier_id,
    supplier_name: payload.supplier_name ?? approval.title,
    delivery_location_id: deliveryLocationId,
    delivery_location_name:
      payload.delivery_location_name ?? knownLocation?.delivery_location_name ?? 'Nama lokasi belum tersedia',
    status,
    total_amount: total,
    items_count: items.length,
    eta: existing?.eta ?? null,
    created_at: createdAt,
  }
  if (existingIndex >= 0) mockState.purchaseOrders[existingIndex] = order
  else mockState.purchaseOrders.unshift(order)

  const previousDetail = mockState.orderDetails.get(id)
  const previousTimeline = Array.isArray(previousDetail?.timeline)
    ? previousDetail.timeline.filter(isRecord)
    : []
  const timeline = previousTimeline.length
    ? [
        ...previousTimeline,
        {
          status,
          at: nowIso(),
          note: status === 'sent' ? 'Disetujui dan dikirim ke supplier' : 'Menunggu persetujuan',
        },
      ]
    : [
        { status: 'draft', at: createdAt, note: 'Disusun oleh agen' },
        {
          status: 'pending_approval',
          at: createdAt,
          note: 'Menunggu persetujuan manajer',
        },
        ...(status === 'sent'
          ? [{ status, at: nowIso(), note: 'Disetujui dan dikirim ke supplier' }]
          : []),
      ]
  mockState.orderDetails.set(id, createOrderDetail(order, items, timeline))
  if (prId) {
    const requisition = mockState.purchaseRequisitions.find((item) => item.id === prId)
    if (requisition) {
      requisition.status = status === 'pending_approval' ? 'open' : 'converted'
      requisition.total_amount = total
      requisition.supplier_name = order.supplier_name
      requisition.items_count = items.length
    }
  }
  return order
}

function createTransferFromApproval(approval: RecordValue) {
  const payload = getApprovalPayload(approval)
  const sourceItems = Array.isArray(payload.items) ? payload.items.filter(isRecord) : []
  if (!sourceItems.length) throw new ApiError('Usulan transfer tidak memiliki item.', 422, 'invalid_transfer')
  const transferId = nextMockId()
  const transferNumber = `TR-MOCK-${String(entitySequence).padStart(3, '0')}`
  const items = sourceItems.map((item) => {
    const productId = String(item.product_id ?? '')
    const product = fixtureRows('/products?limit=5').find((entry) => entry.id === productId)
    return {
      product_id: productId,
      product_sku: String(item.product_sku ?? product?.sku ?? productId),
      product_name: String(item.product_name ?? product?.name ?? 'Produk'),
      qty: Number(item.qty ?? item.qty_ordered ?? 0),
      qty_received: 0,
    }
  })
  const fromLocationId = String(payload.from_location_id ?? '')
  const fromLocationName = String(payload.from_location_name ?? 'Gudang Pusat')
  const toLocationId = String(payload.to_location_id ?? '')
  if (!fromLocationId || !toLocationId || items.some((item) => item.qty <= 0)) {
    throw new ApiError('Rute atau jumlah item transfer tidak valid.', 422, 'invalid_transfer')
  }
  const sourceRows = items.map((item) => ({
    item,
    source: mockState.inventory.find(
      (row) => row.product_id === item.product_id && row.location_id === fromLocationId,
    ),
  }))
  for (const { item, source } of sourceRows) {
    if (!source || Number(source.on_hand) < item.qty) {
      throw new ApiError(`Stok gudang tidak cukup untuk ${item.product_name}.`, 409, 'insufficient_stock')
    }
  }
  for (const { item } of sourceRows) {
    updateInventory(item.product_id, fromLocationId, fromLocationName, -item.qty)
    appendStockMovement(
      item.product_id,
      fromLocationId,
      fromLocationName,
      'transfer_out',
      -item.qty,
      'transfer',
      transferId,
      `Pengiriman ${transferNumber}`,
    )
  }
  const transfer: RecordValue = {
    id: transferId,
    transfer_number: transferNumber,
    from_location_id: fromLocationId,
    from_location_name: fromLocationName,
    to_location_id: toLocationId,
    to_location_name: payload.to_location_name ?? 'Cabang tujuan',
    items,
    status: 'in_transit',
    eta: payload.eta ?? null,
    created_at: nowIso(),
  }
  mockState.transfers.unshift(transfer)
  return transfer
}

function executeApproval(approval: RecordValue) {
  const actionType = String(approval.action_type ?? '')
  if (actionType.includes('transfer')) return createTransferFromApproval(approval)
  if (actionType.includes('adjustment')) {
    const payload = getApprovalPayload(approval)
    if (payload.source === 'goods_receipt_reconciliation') {
      return { reconciled: true, approval_id: approval.id }
    }
    const productId = String(payload.product_id ?? '')
    const locationId = String(payload.location_id ?? '')
    const location = mockState.inventory.find(
      (item) => item.product_id === productId && item.location_id === locationId,
    )
    if (!location) throw new ApiError('Lokasi stok untuk penyesuaian tidak ditemukan.', 404, 'inventory_not_found')
    const delta = Number(payload.delta)
    if (!Number.isFinite(delta) || Number(location.on_hand) + delta < 0) {
      throw new ApiError('Penyesuaian menghasilkan stok yang tidak valid.', 422, 'invalid_adjustment')
    }
    updateInventory(productId, locationId, String(location.location_name), delta)
    return { applied: true, movement_id: nextMockId() }
  }
  return upsertPurchaseOrderFromApproval(approval, 'sent')
}

function finishMockApproval(approval: RecordValue, decision: MockDecision, note: string) {
  const approvalId = String(approval.id)
  let result: unknown
  if (decision !== 'rejected') {
    result = executeApproval(approval)
  } else {
    const prId = payloadRecord(approval.payload).pr_id
    const requisition = mockState.purchaseRequisitions.find((item) => item.id === prId)
    if (requisition) requisition.status = 'rejected'
    const order = mockState.purchaseOrders.find((item) => item.pr_id === prId)
    if (order) {
      order.status = 'cancelled'
      const detail = mockState.orderDetails.get(String(order.id))
      if (detail) {
        detail.po = clone(order)
        const timeline = Array.isArray(detail.timeline) ? detail.timeline.filter(isRecord) : []
        timeline.push({ status: 'cancelled', at: nowIso(), note: 'Usulan ditolak' })
        detail.timeline = timeline
      }
    }
  }
  approval.status = decision
  approval.decision_note = note || null
  approval.decided_at = nowIso()
  approval.decided_by = 'mock-ops-manager'
  approval.execution_result = result ?? { rejected: true, reason: note }
  appendAuditLog(
    'ops_manager',
    decision === 'rejected'
      ? `Menolak usulan: ${String(approval.title)}`
      : `${decision === 'modified' ? 'Mengubah dan menyetujui' : 'Menyetujui'} usulan: ${String(approval.title)}`,
    String(approval.action_type ?? 'approval'),
    approvalId,
    { decision, note, execution_result: result ?? { rejected: true, reason: note } },
  )

  const runId = typeof approval.run_id === 'string' ? approval.run_id : undefined
  if (runId) {
    runDecisions.set(runId, decision)
    const waiter = decisionWaiters.get(runId)
    if (waiter) {
      decisionWaiters.delete(runId)
      waiter(decision)
    }
  }
  return {
    status: decision,
    result: result ?? { rejected: true, reason: note },
    approval: clone(approval),
    approval_id: approvalId,
  }
}

function ensureMockRunProposal(runId: string, goal: string) {
  const wantsTransfer = /\btransfer\b|\bpindah\b|\bdistribusi\b/i.test(goal)
  if (wantsTransfer) return createTransferProposal(runId)
  const pending = mockState.approvals.find(
    (approval) => approval.status === 'pending' && !String(approval.action_type).includes('transfer'),
  )
  if (pending) {
    pending.run_id = runId
    runApprovalIds.set(runId, String(pending.id))
    return pending
  }

  const template = fixtureRows('/approvals?status=pending')[0]
  if (!template) throw new ApiError('Tidak ada contoh usulan untuk simulasi run.', 500, 'fixture_invalid')
  const approval = clone(template)
  const approvalId = nextMockId()
  const prId = nextMockId()
  const payload = clone(payloadRecord(approval.payload))
  payload.pr_id = prId
  approval.id = approvalId
  approval.run_id = runId
  approval.payload = payload
  approval.status = 'pending'
  approval.created_at = nowIso()
  approval.expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  mockState.approvals.unshift(approval)
  const requisition: RecordValue = {
    id: prId,
    pr_number: `PR-MOCK-${String(entitySequence).padStart(3, '0')}`,
    status: 'open',
    reason: String(approval.reasoning ?? 'Usulan hasil analisis stok'),
    supplier_name: payload.supplier_name,
    total_amount: payload.total,
    items_count: Array.isArray(payload.items) ? payload.items.length : 0,
    created_at: nowIso(),
  }
  mockState.purchaseRequisitions.unshift(requisition)
  upsertPurchaseOrderFromApproval(approval, 'pending_approval')
  runApprovalIds.set(runId, approvalId)
  return approval
}

function findProduct(productId: string) {
  return fixtureRows('/products?limit=5').find((product) => product.id === productId)
}

function updateInventory(productId: string, locationId: string, locationName: string, delta: number) {
  let item = mockState.inventory.find(
    (row) => row.product_id === productId && row.location_id === locationId,
  )
  if (!item) {
    const product = findProduct(productId)
    if (!product) throw new ApiError(`Produk ${productId} tidak ditemukan di fixture.`, 404, 'product_not_found')
    item = {
      product_id: productId,
      product_sku: product.sku,
      product_name: product.name,
      location_id: locationId,
      location_name: locationName,
      location_type: locationName.toLowerCase().includes('gudang') ? 'warehouse' : 'shelf',
      branch_id: null,
      branch_name: locationName,
      on_hand: 0,
      on_order: 0,
      reserved: 0,
      safety: 0,
      rop: 0,
      status: 'stockout',
      updated_at: nowIso(),
    }
    mockState.inventory.push(item)
  }
  const nextOnHand = Math.max(0, Number(item.on_hand ?? 0) + delta)
  const reorderPoint = Number(item.rop ?? 0)
  const safety = Number(item.safety ?? 0)
  item.on_hand = nextOnHand
  item.status =
    nextOnHand === 0
      ? 'stockout'
      : nextOnHand <= safety
        ? 'critical'
        : nextOnHand <= reorderPoint
          ? 'low'
          : 'ok'
  item.updated_at = nowIso()
  return item
}

function appendStockMovement(
  productId: string,
  locationId: string,
  locationName: string,
  movementType: string,
  quantity: number,
  referenceType: string,
  referenceId: string,
  notes: string,
) {
  const item = mockState.inventory.find(
    (row) => row.product_id === productId && row.location_id === locationId,
  )
  mockState.movements.unshift({
    id: nextMockId(),
    product_id: productId,
    product_name: item?.product_name ?? findProduct(productId)?.name ?? productId,
    location_id: locationId,
    location_name: locationName,
    movement_type: movementType,
    qty_delta: quantity,
    balance_after: item?.on_hand ?? 0,
    reference_type: referenceType,
    reference_id: referenceId,
    notes,
    created_by: 'Manajer Operasional',
    created_at: nowIso(),
  })
}

function addDiscrepancyApproval(
  order: RecordValue,
  productId: string,
  difference: number,
  locationId: string,
  productName: string,
) {
  const approvalId = nextMockId()
  const approval: RecordValue = {
    id: approvalId,
    run_id: null,
    action_type: 'stock_adjustment',
    risk: 'high',
    title: `Selisih penerimaan ${String(order.po_number)} (${productName})`,
    payload: {
      product_id: productId,
      location_id: locationId,
      delta: difference,
      source: 'goods_receipt_reconciliation',
      reason: `Selisih penerimaan pada ${String(order.po_number)}`,
    },
    modified_payload: null,
    reasoning: 'Jumlah atau kondisi barang yang diterima berbeda dari pesanan.',
    evidence: [{ tool: 'goods_receipt_reconciliation', summary: `Selisih ${difference} unit` }],
    status: 'pending',
    required_role: 'ops_manager',
    decision_note: null,
    decided_by: null,
    decided_at: null,
    execution_result: null,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    created_at: nowIso(),
  }
  mockState.approvals.unshift(approval)
  return approvalId
}

function getOrderDetail(order: RecordValue): RecordValue {
  const orderId = String(order.id)
  const existing = mockState.orderDetails.get(orderId)
  if (existing) return existing
  const approval = mockState.approvals.find(
    (item) => payloadRecord(item.payload).pr_id === order.pr_id,
  )
  let items = approval ? getOrderItems(getApprovalPayload(approval)) : []
  if (!items.length && order.po_number === 'PO-0405') {
    const movement = mockState.movements.find((item) => item.reference_id === orderId)
    if (movement) {
      items = [{
        product_id: String(movement.product_id),
        product_sku: String(findProduct(String(movement.product_id))?.sku ?? movement.product_id),
        product_name: String(movement.product_name ?? 'Produk'),
        qty_ordered: Number(movement.qty_delta ?? 0),
        qty_received: Number(movement.qty_delta ?? 0),
        unit_price: 0,
      }]
    }
  }
  const detail = createOrderDetail(order, items)
  mockState.orderDetails.set(orderId, detail)
  return detail
}

function listResponse(data: RecordValue[], original: RecordValue, url: URL) {
  const status = url.searchParams.get('status')
  const supplierId = url.searchParams.get('supplier_id')
  const locationType = url.searchParams.get('location_type')
  const locationId = url.searchParams.get('location_id')
  const branchId = url.searchParams.get('branch_id')
  const filtered = data.filter((item) =>
    (!status || item.status === status) &&
    (!supplierId || item.supplier_id === supplierId) &&
    (!locationType || item.location_type === locationType) &&
    (!locationId || item.location_id === locationId) &&
    (!branchId || item.branch_id === branchId),
  )
  const limit = Math.max(1, Number(url.searchParams.get('limit') ?? 100))
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const start = (page - 1) * limit
  return {
    ...original,
    data: clone(filtered.slice(start, start + limit)),
    meta: {
      ...payloadRecord(original.meta),
      page,
      limit,
      total: filtered.length,
    },
  }
}

export async function handleMockRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  await new Promise((resolve) => window.setTimeout(resolve, 60))
  const url = new URL(path, window.location.origin)
  const pathname = url.pathname
  const input = payloadRecord(body)
  const endpoint = findFixture(method, pathname, typeof input.scenario === 'string' ? input.scenario : undefined)

  if (method === 'POST' && pathname === '/auth/login') {
    const response = responseFor(endpoint, method, pathname)
    if (isRecord(response)) response.access_token = `mock-token-${String(input.email ?? 'manager')}`
    return response as T
  }

  if (method === 'POST' && pathname === '/agent/runs') {
    const fixtureResponse = responseFor(endpoint, method, pathname)
    const run: AgentRun = {
      id: `RUN-${Date.now()}-${entitySequence + 1}`,
      goal: String(input.goal ?? ''),
      trigger: input.trigger === 'simulation' ? 'simulation' : 'manual',
      status: 'queued',
      startedAt: new Date().toISOString(),
      steps: [],
    }
    runs = [run, ...runs]
    ensureMockRunProposal(run.id, run.goal)
    appendAuditLog('agent', `Memulai analisis: ${run.goal}`, 'agent_run', run.id, {
      trigger: run.trigger,
    })
    return { ...payloadRecord(fixtureResponse), run_id: run.id } as T
  }

  if (method === 'GET' && pathname === '/agent/runs') {
    const response = payloadRecord(responseFor(endpoint, method, pathname))
    return { ...response, data: [...(Array.isArray(response.data) ? response.data : []), ...runs] } as T
  }

  if (method === 'GET' && pathname.startsWith('/agent/runs/')) {
    const runId = pathname.split('/')[3]
    const run = runs.find((item) => item.id === runId)
    if (run) return run as T
  }

  if (method === 'POST' && pathname.endsWith('/cancel') && pathname.startsWith('/agent/runs/')) {
    const runId = pathname.split('/')[3]
    updateMockRunStatus(runId, 'cancelled')
    return { status: 'cancelled' } as T
  }

  if (method === 'GET' && pathname === '/approvals') {
    const response = payloadRecord(responseFor(endpoint, method, pathname))
    const approvals = mockState.approvals.filter((approval) => approval.status === 'pending')
    return {
      ...response,
      data: clone(approvals),
      meta: { ...payloadRecord(response.meta), total: approvals.length },
    } as T
  }

  if (method === 'GET' && pathname.startsWith('/approvals/')) {
    const approvalId = pathname.split('/')[2]
    const approval = mockState.approvals.find((item) => item.id === approvalId)
    if (!approval) throw new ApiError(`Persetujuan ${approvalId} tidak ditemukan.`, 404, 'approval_not_found')
    return clone(approval) as T
  }

  if (method === 'POST' && pathname.startsWith('/approvals/')) {
    const approvalId = pathname.split('/')[2]
    const approval = mockState.approvals.find((item) => item.id === approvalId)
    if (!approval || approval.status !== 'pending') {
      throw new ApiError(`Persetujuan ${approvalId} tidak tersedia untuk diputuskan.`, 409, 'approval_not_pending')
    }
    const action = pathname.split('/')[3]
    if (action === 'approve') {
      return finishMockApproval(approval, 'approved', String(input.note ?? '')) as T
    }
    if (action === 'modify') {
      if (isRecord(input.payload)) approval.modified_payload = clone(input.payload)
      return finishMockApproval(approval, 'modified', String(input.note ?? '')) as T
    }
    if (action === 'reject') {
      const reason = String(input.reason ?? '').trim()
      if (!reason) throw new ApiError('Alasan penolakan wajib diisi.', 422, 'validation_error')
      return finishMockApproval(approval, 'rejected', reason) as T
    }
    throw new ApiError(`Aksi persetujuan tidak dikenal: ${action}`, 404, 'route_not_found')
  }

  if (method === 'GET' && pathname === '/purchase-requisitions') {
    const response = fixtureRecord('/purchase-requisitions?limit=100')
    return listResponse(mockState.purchaseRequisitions, response, url) as T
  }

  if (method === 'GET' && pathname === '/purchase-orders') {
    const response = fixtureRecord('/purchase-orders?limit=100')
    return listResponse(mockState.purchaseOrders, response, url) as T
  }

  if (method === 'GET' && pathname.startsWith('/purchase-orders/')) {
    const orderId = pathname.split('/')[2]
    const order = mockState.purchaseOrders.find(
      (item) => item.id === orderId || item.po_number === orderId,
    )
    if (!order) throw new ApiError(`Purchase order ${orderId} tidak ditemukan.`, 404, 'purchase_order_not_found')
    return clone(getOrderDetail(order)) as T
  }

  if (method === 'POST' && pathname === '/webhooks/supplier') {
    const order = mockState.purchaseOrders.find((item) => item.id === input.po_id)
    if (!order) throw new ApiError(`Purchase order ${String(input.po_id)} tidak ditemukan.`, 404, 'purchase_order_not_found')
    const nextStatus = input.status
    const allowed =
      (order.status === 'sent' && nextStatus === 'confirmed') ||
      (order.status === 'confirmed' && nextStatus === 'shipped')
    if (!allowed) {
      throw new ApiError(
        `Perubahan status supplier ${String(order.status)} → ${String(nextStatus)} tidak valid.`,
        409,
        'invalid_supplier_transition',
      )
    }
    order.status = nextStatus
    if (nextStatus === 'shipped' && !order.eta) {
      order.eta = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
    }
    const detail = getOrderDetail(order)
    const timeline = Array.isArray(detail.timeline) ? detail.timeline.filter(isRecord) : []
    timeline.push({
      status: nextStatus,
      at: nowIso(),
      note: nextStatus === 'confirmed' ? 'Supplier mengonfirmasi pesanan' : 'Supplier mengirim barang',
    })
    detail.po = clone(order)
    detail.timeline = timeline
    appendAuditLog(
      'supplier',
      `Supplier memperbarui ${String(order.po_number)} menjadi ${String(nextStatus)}`,
      'purchase_order',
      String(order.id),
      { po_number: order.po_number, status: nextStatus, eta: order.eta ?? null },
    )
    return {
      status: 'ok',
      po_id: order.id,
      po_status: order.status,
      eta: order.eta ?? null,
    } as T
  }

  if (method === 'POST' && pathname.endsWith('/goods-receipts')) {
    const orderId = pathname.split('/')[2]
    const order = mockState.purchaseOrders.find((item) => item.id === orderId)
    if (!order) throw new ApiError(`Purchase order ${orderId} tidak ditemukan.`, 404, 'purchase_order_not_found')
    const detail = getOrderDetail(order)
    const orderItems = Array.isArray(detail.items) ? detail.items.filter(isRecord) : []
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ApiError('Penerimaan harus berisi sedikitnya satu item.', 422, 'validation_error')
    }

    const requestItems = input.items.filter(isRecord)
    if (requestItems.length !== input.items.length) {
      throw new ApiError('Format salah satu item penerimaan tidak valid.', 422, 'validation_error')
    }
    if (requestItems.length === 0) {
      throw new ApiError('Penerimaan harus berisi item yang valid.', 422, 'validation_error')
    }
    const receivedProductIds = new Set<string>()
    const received = requestItems.map((receivedItem) => {
      const productId = String(receivedItem.product_id ?? '')
      const line = orderItems.find((item) => item.product_id === productId)
      const quantity = Number(receivedItem.qty_received)
      const condition = receivedItem.condition
      if (!line) throw new ApiError(`Produk ${productId} tidak ada di PO ini.`, 422, 'invalid_receipt_item')
      if (receivedProductIds.has(productId)) {
        throw new ApiError(`Produk ${productId} tercantum lebih dari sekali.`, 422, 'duplicate_receipt_item')
      }
      receivedProductIds.add(productId)
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new ApiError('Jumlah diterima harus bilangan bulat lebih dari nol.', 422, 'validation_error')
      }
      if (!['good', 'partial', 'damaged'].includes(String(condition))) {
        throw new ApiError('Kondisi barang tidak dikenal.', 422, 'validation_error')
      }
      const remaining = Number(line.qty_ordered) - Number(line.qty_received ?? 0)
      if (quantity > remaining) {
        throw new ApiError(`Jumlah diterima melebihi sisa pesanan untuk ${String(line.product_name)}.`, 422, 'quantity_exceeded')
      }
      return { line, quantity, condition: String(condition) }
    })

    const locationId = String(order.delivery_location_id ?? '')
    const locationName = String(order.delivery_location_name ?? 'Lokasi tujuan')
    const discrepancyItems: RecordValue[] = []
    for (const receivedItem of received) {
      const productId = String(receivedItem.line.product_id)
      const productName = String(receivedItem.line.product_name)
      const remainingBefore =
        Number(receivedItem.line.qty_ordered) - Number(receivedItem.line.qty_received ?? 0)
      receivedItem.line.qty_received = Number(receivedItem.line.qty_received ?? 0) + receivedItem.quantity
      if (receivedItem.condition === 'good' || receivedItem.condition === 'partial') {
        const stock = updateInventory(productId, locationId, locationName, receivedItem.quantity)
        appendStockMovement(
          productId,
          locationId,
          locationName,
          'receipt',
          receivedItem.quantity,
          'purchase_order',
          orderId,
          String(input.notes ?? `Penerimaan ${String(order.po_number)}`),
        )
        if (receivedItem.quantity < remainingBefore || receivedItem.condition !== 'good') {
          discrepancyItems.push({
            product_id: productId,
            product_name: productName,
            qty_expected: remainingBefore,
            qty_received: receivedItem.quantity,
            delta: receivedItem.quantity - remainingBefore,
            condition: receivedItem.condition,
            balance_after: stock.on_hand,
          })
        }
      } else {
        discrepancyItems.push({
          product_id: productId,
          product_name: productName,
          qty_expected: remainingBefore,
          qty_received: receivedItem.quantity,
          delta: receivedItem.quantity - remainingBefore,
          condition: receivedItem.condition,
        })
      }
    }

    const totalOrdered = orderItems.reduce((sum, item) => sum + Number(item.qty_ordered ?? 0), 0)
    const totalReceived = orderItems.reduce((sum, item) => sum + Number(item.qty_received ?? 0), 0)
    order.status = totalReceived >= totalOrdered ? 'received' : 'partially_received'
    const timeline = Array.isArray(detail.timeline) ? detail.timeline.filter(isRecord) : []
    timeline.push({
      status: String(order.status),
      at: nowIso(),
      note: `Penerimaan dicatat${String(input.notes ?? '').trim() ? `: ${String(input.notes).trim()}` : ''}`,
    })
    detail.po = clone(order)
    detail.timeline = timeline
    const receiptId = nextMockId()
    appendAuditLog(
      'ops_manager',
      `Mencatat penerimaan barang ${String(order.po_number)}`,
      'goods_receipt',
      receiptId,
      {
        po_id: orderId,
        received_items: received.map(({ line, quantity, condition }) => ({
          product_id: line.product_id,
          qty_received: quantity,
          condition,
        })),
        discrepancy: discrepancyItems.length > 0,
      },
    )

    const approvalIds: string[] = []
    for (const item of discrepancyItems) {
      approvalIds.push(addDiscrepancyApproval(
        order,
        String(item.product_id),
        Number(item.delta),
        locationId,
        String(item.product_name),
      ))
    }
    return {
      receipt: {
        id: receiptId,
        receipt_number: `GR-MOCK-${String(entitySequence).padStart(3, '0')}`,
        po_id: orderId,
        po_status: order.status,
        has_discrepancy: discrepancyItems.length > 0,
        created_at: nowIso(),
      },
      discrepancy: discrepancyItems.length
        ? { items: discrepancyItems, approval_id: approvalIds[0], approval_ids: approvalIds }
        : null,
    } as T
  }

  if (method === 'GET' && pathname === '/transfers') {
    const response = fixtureRecord('/transfers?limit=100')
    return listResponse(mockState.transfers, response, url) as T
  }

  if (method === 'POST' && pathname.startsWith('/transfers/') && pathname.endsWith('/receive')) {
    const transferId = pathname.split('/')[2]
    const transfer = mockState.transfers.find(
      (item) => item.id === transferId || item.transfer_number === transferId,
    )
    if (!transfer) throw new ApiError(`Transfer ${transferId} tidak ditemukan.`, 404, 'transfer_not_found')
    const transferItems = Array.isArray(transfer.items)
      ? transfer.items.filter(isRecord)
      : [transfer]
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ApiError('Penerimaan transfer harus berisi sedikitnya satu item.', 422, 'validation_error')
    }
    const destinationId = String(transfer.to_location_id ?? '')
    const destinationName = String(transfer.to_location_name ?? 'Cabang tujuan')
    const inputItems = input.items.filter(isRecord)
    if (inputItems.length !== input.items.length || inputItems.length === 0) {
      throw new ApiError('Format item penerimaan transfer tidak valid.', 422, 'validation_error')
    }
    const receivedProductIds = new Set<string>()
    const receivedItems = inputItems.map((inputItem) => {
      const productId = String(inputItem.product_id ?? '')
      const line = transferItems.find((item) => item.product_id === productId)
      const quantity = Number(inputItem.qty_received)
      if (!line) throw new ApiError(`Produk ${productId} tidak ada di transfer ini.`, 422, 'invalid_transfer_item')
      if (receivedProductIds.has(productId)) {
        throw new ApiError(`Produk ${productId} tercantum lebih dari sekali.`, 422, 'duplicate_transfer_item')
      }
      receivedProductIds.add(productId)
      const remaining = Number(line.qty ?? line.qty_ordered ?? 0) - Number(line.qty_received ?? 0)
      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > remaining) {
        throw new ApiError('Jumlah penerimaan transfer melebihi sisa atau tidak valid.', 422, 'quantity_exceeded')
      }
      return { line, productId, quantity }
    })
    for (const { line, productId, quantity } of receivedItems) {
      line.qty_received = Number(line.qty_received ?? 0) + quantity
      updateInventory(productId, destinationId, destinationName, quantity)
      appendStockMovement(
        productId,
        destinationId,
        destinationName,
        'transfer_in',
        quantity,
        'transfer',
        String(transfer.id),
        `Penerimaan ${String(transfer.transfer_number)}`,
      )
    }
    const complete = transferItems.every(
      (item) => Number(item.qty_received ?? 0) >= Number(item.qty ?? item.qty_ordered ?? 0),
    )
    if (complete) transfer.status = 'received'
    const totalReceived = transferItems.reduce((sum, item) => sum + Number(item.qty_received ?? 0), 0)
    appendAuditLog(
      'ops_manager',
      `Mengonfirmasi penerimaan transfer ${String(transfer.transfer_number)}`,
      'transfer',
      String(transfer.id),
      { qty_received: totalReceived, status: transfer.status },
    )
    return {
      ...clone(transfer),
      status: transfer.status,
      qty_received: totalReceived,
      destination_on_hand: mockState.inventory.find(
        (item) => item.location_id === destinationId && transferItems.some((line) => line.product_id === item.product_id),
      )?.on_hand,
      received_at: complete ? nowIso() : null,
    } as T
  }

  if (method === 'GET' && pathname === '/inventory') {
    const response = fixtureRecord('/inventory?location_type=shelf&limit=5')
    return listResponse(mockState.inventory, response, url) as T
  }

  if (method === 'GET' && pathname.startsWith('/inventory/')) {
    const [, , productId, locationId] = pathname.split('/')
    const item = mockState.inventory.find(
      (row) => row.product_id === productId && row.location_id === locationId,
    )
    if (!item) return responseFor(endpoint, method, pathname) as T
    return {
      item: clone(item),
      movements: clone(
        mockState.movements.filter(
          (movement) => movement.product_id === productId && movement.location_id === locationId,
        ),
      ),
    } as T
  }

  if (method === 'GET' && pathname === '/stock-movements') {
    const response = fixtureRecord('/stock-movements?limit=5')
    const locationId = url.searchParams.get('location_id')
    const productId = url.searchParams.get('product_id')
    const rows = mockState.movements.filter((item) =>
      (!locationId || item.location_id === locationId) &&
      (!productId || item.product_id === productId),
    )
    return listResponse(rows, response, url) as T
  }

  if (method === 'GET' && pathname === '/dashboard/summary') {
    const response = fixtureRecord('/dashboard/summary')
    const inventory = mockState.inventory
    const count = (status: string) => inventory.filter((item) => item.status === status).length
    return {
      ...response,
      stockout_count: count('stockout'),
      critical_count: count('critical'),
      low_count: count('low'),
      overstock_count: count('overstock'),
      pending_approvals: mockState.approvals.filter((item) => item.status === 'pending').length,
      open_pos: mockState.purchaseOrders.filter(
        (order) => !['received', 'cancelled'].includes(String(order.status)),
      ).length,
    } as T
  }

  if (method === 'GET' && pathname === '/audit-logs') {
    const response = fixtureRecord('/audit-logs?limit=100')
    const actor = url.searchParams.get('actor')
    const entity = url.searchParams.get('entity')
    const filtered = mockState.auditLogs.filter(
      (item) =>
        (!actor || item.actor_role === actor || item.actor === actor) &&
        (!entity || item.entity_type === entity),
    )
    return listResponse(filtered, response, url) as T
  }

  if (method === 'POST' && pathname === '/dev/simulate' && input.scenario === 'reset') {
    resetMockState()
    return { ok: true, scenario: 'reset' } as T
  }

  return responseFor(endpoint, method, pathname) as T
}
