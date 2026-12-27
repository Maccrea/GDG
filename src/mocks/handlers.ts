import { ApiError } from '../types/api'
import type { AgentRun } from '../types/agent'
import {
  DATA,
  SEED_ACCOUNTS,
  DEMO_PASSWORD,
  accountForEmail,
  appendAuditLog,
  appendMovement,
  buildSnapshot,
  clone,
  completeAllTasks,
  createSeedState,
  findLocation,
  findProduct,
  getState,
  nextId,
  now,
  resetDummyState,
  updateInventory,
  updateRunStatus,
  type Rec,
} from './dummy-data'

/**
 * Adapter dummy untuk mode VITE_USE_MOCK=true.
 * Semua response dibentuk dari src/mocks/data.json (+ state dinamis di memori)
 * mengikuti kontrak endpoint backend JagaRak (dokumen spesifikasi 4.x).
 */

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

let sessionEmail = ''

function asRecord(value: unknown): Rec {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : {}
}

function pageMeta<T>(rows: T[], url: URL, defaultLimit = 100) {
  const limit = Math.max(1, Number(url.searchParams.get('limit') ?? defaultLimit))
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const start = (page - 1) * limit
  return { data: clone(rows.slice(start, start + limit)), meta: { page, limit, total: rows.length } }
}

function filterByQuery(rows: Rec[], url: URL, fields: string[]) {
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
  if (!q) return rows
  return rows.filter((row) => fields.some((field) => String(row[field] ?? '').toLowerCase().includes(q)))
}

function currentAccount() {
  return accountForEmail(sessionEmail || SEED_ACCOUNTS[0].email)
}

function tokenFor(email: string) {
  return `mock-token-${email}`
}

function runToOut(run: AgentRun) {
  const state = getState()
  const approvals = state.approvals.filter((approval) => approval.run_id === run.id)
  return {
    id: run.id,
    goal: run.goal,
    trigger: run.trigger,
    status: run.status,
    snapshot_id: run.snapshotId ?? null,
    summary: run.summary ?? null,
    created_by: 'Manajer Operasional',
    created_at: run.startedAt,
    completed_at: run.finishedAt ?? null,
    steps: run.steps ?? [],
    divisions: run.divisions ?? [],
    brief: run.brief ?? state.briefs[run.id] ?? null,
    field_tasks: state.fieldTasks.filter((task) => task.run_id === run.id),
    pending_approvals: clone(approvals),
    telegram: state.telegramLogs.find((log) => log.run_id === run.id) ?? null,
  }
}



function computeSummary() {
  const state = getState()
  const shelves = state.inventory.filter((item) => item.location_type === 'shelf')
  const count = (status: string) => shelves.filter((item) => item.status === status).length
  const branchHealth = DATA.branches.map((branch) => {
    const rows = shelves.filter((item) => item.branch_id === branch.id)
    const ok = rows.filter((item) => item.status === 'ok').length
    const low = rows.filter((item) => item.status === 'low').length
    const critical = rows.filter((item) => item.status === 'critical').length
    const stockout = rows.filter((item) => item.status === 'stockout').length
    const overstock = rows.filter((item) => item.status === 'overstock').length
    const score = rows.length ? Math.round(((ok * 1 + low * 0.7 + critical * 0.3 + overstock * 0.8) / rows.length) * 1000) / 10 : 0
    return {
      branch_id: branch.id, branch_name: branch.name, total_skus: rows.length,
      ok_count: ok, low_count: low, critical_count: critical, stockout_count: stockout, overstock_count: overstock,
      health_score: score,
    }
  })
  return {
    stockout_count: count('stockout'),
    critical_count: count('critical'),
    low_count: count('low'),
    overstock_count: count('overstock'),
    ok_count: count('ok'),
    pending_approvals: state.approvals.filter((approval) => approval.status === 'pending').length,
    open_pos: state.purchaseOrders.filter((po) => !['received', 'cancelled', 'draft'].includes(String(po.status))).length,
    branch_health: branchHealth,
  }
}

function forecastFor(item: Rec) {
  const avg = Number(item.avg_daily ?? 0)
  const sigma = Number(item.sigma_daily ?? 0)
  return {
    avg_daily: avg,
    sigma,
    safety_stock: Number(item.safety ?? 0),
    rop: Number(item.rop ?? 0),
    target_max: Number(item.max ?? 0),
    forecast_14d: Math.round(avg * 14),
    days_to_stockout: Number(item.days_to_stockout ?? 0),
    formula_note: 'SS = 1.65 * sigma * sqrt(lead_time); ROP = avg_daily * lead_time + SS',
  }
}

function supplierOptionsFor(productId: string) {
  const state = getState()
  return DATA.supplier_products
    .filter((entry) => entry.product_id === productId)
    .map((entry) => {
      const supplier = state.suppliers.find((item) => item.id === entry.supplier_id) ?? {}
      return {
        supplier_id: entry.supplier_id,
        supplier_name: supplier.name,
        unit_price: entry.unit_price,
        lead_time_days: entry.lead_time_days,
        moq: entry.moq,
        reliability: entry.reliability,
        is_preferred: entry.supplier_id === 'sup-01',
        score: Math.round((Number(entry.reliability) * 0.6 + (1 / Math.max(1, Number(entry.lead_time_days))) * 0.4) * 1000) / 1000,
      }
    })
    .sort((a, b) => b.score - a.score)
}

function buildOrderFromApproval(approval: Rec, status: string): Rec {
  const state = getState()
  const payload = asRecord(approval.modified_payload ?? approval.payload)
  const items = Array.isArray(payload.items) ? (payload.items as Rec[]) : []
  const total = Number(payload.total ?? items.reduce((sum, item) => sum + Number(item.qty ?? 0) * Number(item.unit_price ?? 0), 0))
  const poId = String(payload.po_id ?? nextId())
  const supplier = state.suppliers.find((item) => item.id === payload.supplier_id)
  const order: Rec = {
    id: poId,
    po_number: String(payload.po_number ?? `PO-${String(410 + state.purchaseOrders.length).padStart(4, '0')}`),
    pr_id: payload.pr_id ?? null,
    supplier_id: payload.supplier_id ?? null,
    supplier_name: payload.supplier_name ?? supplier?.name ?? 'Supplier',
    delivery_location_id: payload.delivery_location_id ?? 'loc-wh-1',
    delivery_location_name: findLocation(String(payload.delivery_location_id ?? 'loc-wh-1'))?.name ?? 'Gudang Pusat',
    status,
    total_amount: total,
    items_count: items.length,
    eta: now(),
    created_at: now(),
  }
  const detailItems = items.map((item) => {
    const product = findProduct(String(item.product_id))
    const qty = Number(item.qty ?? item.qty_ordered ?? 0)
    const unitPrice = Number(item.unit_price ?? product?.cost_price ?? 0)
    return {
      id: nextId(), product_id: item.product_id, product_sku: product?.sku ?? String(item.product_id),
      product_name: item.product_name ?? product?.name ?? 'Produk', qty_ordered: qty, qty_received: 0, unit_price: unitPrice, subtotal: qty * unitPrice,
    }
  })
  state.purchaseOrders.unshift(order)
  state.orderDetails.set(poId, {
    po: clone(order),
    items: detailItems,
    timeline: [
      { status: 'draft', at: now(), note: 'Disusun oleh Agen Prima' },
      { status: 'sent', at: now(), note: `Dikirim ke ${String(order.supplier_name)}` },
    ],
  })
  return { po_id: poId, po_number: order.po_number, status, total }
}

function buildTransferFromApproval(approval: Rec): Rec {
  const state = getState()
  const payload = asRecord(approval.modified_payload ?? approval.payload)
  const items = Array.isArray(payload.items) ? (payload.items as Rec[]) : []
  const transferId = nextId()
  const transferNumber = `TR-${210 + state.transfers.length + 1}`
  const fromLocation = findLocation(String(payload.from_location_id ?? ''))
  const toLocation = findLocation(String(payload.to_location_id ?? ''))
  for (const item of items) {
    const productId = String(item.product_id)
    const qty = Number(item.qty ?? 0)
    updateInventory(productId, String(payload.from_location_id), fromLocation?.name ?? 'Gudang Pusat', -qty)
    appendMovement(productId, String(payload.from_location_id), fromLocation?.name ?? 'Gudang Pusat', 'transfer_out', -qty, 'transfer', transferId, `Pengiriman ${transferNumber}`)
  }
  const transfer: Rec = {
    id: transferId, transfer_number: transferNumber, items,
    from_location_id: payload.from_location_id, from_location_name: fromLocation?.name ?? 'Gudang Pusat',
    to_location_id: payload.to_location_id, to_location_name: toLocation?.name ?? 'Cabang tujuan',
    status: 'in_transit', created_at: now(), received_at: null,
  }
  state.transfers.unshift(transfer)
  return { transfer }
}

// ===== Handler utama =====

export async function handleMockRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  await sleep(50)
  const [rawPath, rawQuery = ''] = path.split('?')
  const pathname = rawPath.replace(/^\/api\/v1(?=\/)/, '')
  const url = new URL(`http://mock.local${rawPath}?${rawQuery}`)
  const input = asRecord(body)
  const state = getState()
  const ok = <V>(value: V) => clone(value) as unknown as T

  // ---------- 4.1 Auth & health ----------
  if (method === 'GET' && (pathname === '/health' || rawPath === '/health')) {
    return ok({ status: 'ok', service: 'JagaRak Backend (dummy)' })
  }

  if (method === 'POST' && pathname === '/auth/login') {
    const account = accountForEmail(String(input.email ?? ''))
    if (String(input.password ?? '') !== DEMO_PASSWORD) {
      throw new ApiError('Email atau password salah.', 401, 'invalid_credentials')
    }
    sessionEmail = account.email
    return ok({ access_token: tokenFor(account.email), token_type: 'bearer', user: { id: account.id, name: account.name, email: account.email, role: account.role, branch_id: account.branch_id } })
  }

  if (method === 'GET' && pathname === '/auth/me') {
    const account = currentAccount()
    return ok({ id: account.id, name: account.name, email: account.email, role: account.role, branch_id: account.branch_id })
  }

  const account = currentAccount()
  const isStore = account.role === 'store_staff'

  // ---------- 4.1 Dashboard, tasks, notifications ----------
  if (method === 'GET' && pathname === '/dashboard/summary') {
    const summary = computeSummary()
    if (isStore && account.branch_id) {
      const health = summary.branch_health.filter((row) => row.branch_id === account.branch_id)
      const own = health[0]
      return ok({
        ...summary,
        stockout_count: own?.stockout_count ?? 0, critical_count: own?.critical_count ?? 0,
        low_count: own?.low_count ?? 0, overstock_count: own?.overstock_count ?? 0, ok_count: own?.ok_count ?? 0,
        branch_health: clone(health),
      })
    }
    return ok(summary)
  }

  if (method === 'GET' && pathname === '/me/tasks') {
    const tasks = state.fieldTasks.filter((task) => {
      if (isStore) return task.assignee_role === 'store_staff' && (!account.branch_id || !task.branch_id || task.branch_id === account.branch_id)
      if (account.role === 'warehouse_staff') return task.assignee_role === 'warehouse_staff'
      return true
    })
    return ok({ data: clone(tasks) })
  }

  if (method === 'POST' && /^\/tasks\/[^/]+\/complete$/.test(pathname)) {
    const taskId = decodeURIComponent(pathname.split('/')[2])
    const task = state.fieldTasks.find((item) => item.id === taskId)
    if (!task) throw new ApiError(`Tugas ${taskId} tidak ditemukan.`, 404, 'task_not_found')
    task.status = 'done'
    task.done_by = account.id
    task.done_at = now()
    appendAuditLog('user', account.role, `Menyelesaikan tugas ${String(task.label ?? task.type)}`, 'field_task', taskId, { type: task.type })
    return ok({ ok: true, task })
  }

  if (method === 'GET' && pathname === '/notifications') {
    return ok({ data: clone(state.notifications.filter((item) => item.user_id === account.id || account.role === 'ops_manager')), meta: { page: 1, limit: 50, total: state.notifications.length } })
  }

  if (method === 'POST' && /^\/notifications\/[^/]+\/read$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const notification = state.notifications.find((item) => item.id === id)
    if (notification) notification.read_at = now()
    return ok({ ok: true })
  }

  // ---------- 4.2 Master data ----------
  if (method === 'GET' && pathname === '/branches') {
    return ok(pageMeta(filterByQuery(DATA.branches as Rec[], url, ['code', 'name', 'city']), url))
  }
  if (method === 'GET' && pathname === '/locations') {
    return ok(pageMeta(filterByQuery(DATA.locations as Rec[], url, ['name', 'type']), url))
  }
  if (method === 'GET' && pathname === '/products') {
    const rows = state.products.map((product) => ({ ...product, unit_price: product.unit_price ?? product.sell_price })) as Rec[]
    const filtered = url.searchParams.get('category') ? rows.filter((row) => String(row.category).toLowerCase() === String(url.searchParams.get('category')).toLowerCase()) : rows
    return ok(pageMeta(filterByQuery(filtered, url, ['sku', 'name', 'category']), url))
  }
  if (method === 'GET' && pathname === '/suppliers') {
    return ok(pageMeta(filterByQuery(state.suppliers, url, ['code', 'name']), url))
  }
  if (method === 'GET' && pathname === '/categories') {
    return ok(pageMeta(filterByQuery(state.categories, url, ['name']), url))
  }
  if (method === 'GET' && pathname === '/sectors') {
    return ok(pageMeta(filterByQuery(DATA.sectors as Rec[], url, ['name']), url))
  }
  if (method === 'PATCH' && /^\/categories\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const category = state.categories.find((item) => item.id === id)
    if (!category) throw new ApiError(`Kategori ${id} tidak ditemukan.`, 404, 'category_not_found')
    Object.assign(category, input)
    appendAuditLog('user', account.role, `Mengubah parameter kategori ${String(category.name)}`, 'category', id, input)
    return ok(category)
  }
  if (method === 'POST' && /^\/categories\/[^/]+\/preview$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const category = state.categories.find((item) => item.id === id)
    return ok({ category_id: id, preview: true, service_level: input.service_level ?? category?.service_level, po_threshold: input.po_threshold ?? category?.po_threshold, affected_products: state.products.filter((product) => product.category_id === id).length })
  }
  if (method === 'POST' && pathname === '/products') {
    const product = { id: nextId(), sku: input.sku ?? `SKU-${state.products.length + 1}`, name: input.name ?? 'Produk baru', category_id: input.category_id ?? 'c-01', category: input.category ?? 'Makanan Instan', unit: input.unit ?? 'pcs', cost_price: input.cost_price ?? 0, sell_price: input.sell_price ?? 0 }
    state.products.push(product)
    return ok(product)
  }
  if (method === 'PATCH' && /^\/products\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const product = state.products.find((item) => item.id === id)
    if (!product) throw new ApiError(`Produk ${id} tidak ditemukan.`, 404, 'product_not_found')
    Object.assign(product, input)
    return ok(product)
  }
  if (method === 'POST' && pathname === '/suppliers') {
    const supplier = { id: nextId(), code: input.code ?? `SUP-${state.suppliers.length + 1}`, name: input.name ?? 'Supplier baru', reliability_score: input.reliability_score ?? 0.8, default_lead_time_days: input.default_lead_time_days ?? 3, minimum_order: input.minimum_order ?? 0 }
    state.suppliers.push(supplier)
    return ok(supplier)
  }
  if (method === 'PATCH' && /^\/suppliers\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const supplier = state.suppliers.find((item) => item.id === id)
    if (!supplier) throw new ApiError(`Supplier ${id} tidak ditemukan.`, 404, 'supplier_not_found')
    Object.assign(supplier, input)
    return ok(supplier)
  }

  // ---------- 4.3 Inventory & stock count ----------
  if (method === 'GET' && pathname === '/inventory') {
    let rows = state.inventory
    if (isStore && account.branch_id) rows = rows.filter((item) => item.branch_id === account.branch_id)
    const filter = (key: string) => url.searchParams.get(key)
    if (filter('branch_id')) rows = rows.filter((item) => item.branch_id === filter('branch_id'))
    if (filter('category_id')) rows = rows.filter((item) => item.category_id === filter('category_id') || item.category === filter('category_id'))
    if (filter('location_id')) rows = rows.filter((item) => item.location_id === filter('location_id'))
    if (filter('location_type')) rows = rows.filter((item) => item.location_type === filter('location_type'))
    if (filter('status')) rows = rows.filter((item) => item.status === filter('status'))
    rows = filterByQuery(rows, url, ['product_name', 'product_sku', 'branch_name', 'category'])
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && /^\/inventory\/[^/]+\/[^/]+$/.test(pathname)) {
    const [, , productId, locationId] = pathname.split('/')
    const item = state.inventory.find((row) => row.product_id === decodeURIComponent(productId) && row.location_id === decodeURIComponent(locationId))
    if (!item) throw new ApiError('Data inventaris tidak ditemukan.', 404, 'inventory_not_found')
    const movements = state.movements.filter((row) => row.product_id === item.product_id && row.location_id === item.location_id)
    return ok({ item, forecast: forecastFor(item), movements, supplier_options: supplierOptionsFor(String(item.product_id)) })
  }

  if (method === 'GET' && pathname === '/stock-movements') {
    let rows = state.movements
    const productId = url.searchParams.get('product_id')
    const locationId = url.searchParams.get('location_id')
    const type = url.searchParams.get('type')
    if (productId) rows = rows.filter((item) => item.product_id === productId)
    if (locationId) rows = rows.filter((item) => item.location_id === locationId)
    if (type) rows = rows.filter((item) => item.movement_type === type)
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && pathname === '/sales/daily') {
    const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days') ?? 28)))
    const productId = url.searchParams.get('product_id')
    const branchId = url.searchParams.get('branch_id')
    const item = state.inventory.find((row) => row.product_id === productId && row.branch_id === branchId)
    const avg = Number(item?.avg_daily ?? 8)
    const data = Array.from({ length: days }, (_, index) => {
      const date = new Date(Date.now() - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10)
      const wave = Math.round(avg + Math.sin(index / 2.4) * avg * 0.35)
      return { date, qty: Math.max(0, wave), was_stockout: false }
    })
    return ok({ data })
  }

  if (method === 'POST' && pathname === '/stock-counts') {
    const locationId = String(input.location_id ?? '')
    if (!findLocation(locationId)) throw new ApiError('Lokasi tidak ditemukan.', 404, 'location_not_found')
    const id = nextId()
    state.stockCounts.set(id, { id, location_id: locationId, items: [], status: 'draft' })
    appendAuditLog('user', account.role, 'Memulai sesi hitung fisik stok', 'stock_count', id, { location_id: locationId })
    return ok({ id, location_id: locationId, status: 'draft', created_at: now() })
  }

  if (method === 'POST' && /^\/stock-counts\/[^/]+\/items$/.test(pathname)) {
    const countId = decodeURIComponent(pathname.split('/')[2])
    const count = state.stockCounts.get(countId)
    if (!count) throw new ApiError('Sesi hitung fisik tidak ditemukan.', 404, 'stock_count_not_found')
    const productId = String(input.product_id ?? '')
    const item = state.inventory.find((row) => row.product_id === productId && row.location_id === count.location_id)
    const counted = Number(input.counted_qty ?? 0)
    const systemQty = Number(item?.on_hand ?? 0)
    count.items = count.items.filter((row) => row.product_id !== productId)
    count.items.push({ count_id: countId, product_id: productId, system_qty: systemQty, counted_qty: counted, variance: counted - systemQty })
    return ok({ ok: true, item: count.items[count.items.length - 1] })
  }

  if (method === 'POST' && /^\/stock-counts\/[^/]+\/submit$/.test(pathname)) {
    const countId = decodeURIComponent(pathname.split('/')[2])
    const count = state.stockCounts.get(countId)
    if (!count) throw new ApiError('Sesi hitung fisik tidak ditemukan.', 404, 'stock_count_not_found')
    count.status = 'submitted'
    const approvals: Rec[] = []
    for (const item of count.items) {
      if (Number(item.variance) === 0) continue
      const product = findProduct(String(item.product_id))
      const approval: Rec = {
        id: nextId(), run_id: null, action_type: 'stock_adjustment', risk: 'high',
        title: `Penyesuaian stok ${String(product?.name ?? item.product_id)} (${Number(item.variance) > 0 ? '+' : ''}${String(item.variance)})`,
        payload: { stock_count_id: countId, product_id: item.product_id, location_id: count.location_id, delta: item.variance, system_qty: item.system_qty, counted_qty: item.counted_qty },
        modified_payload: null, reasoning: 'Selisih hasil hitung fisik dengan stok sistem.', evidence: [{ tool: 'stock_count', summary: `Selisih ${String(item.variance)} unit` }],
        status: 'pending', required_role: 'ops_manager', decision_note: null, decided_by: null, decided_at: null, execution_result: null,
        expires_at: now(), created_at: now(),
      }
      state.approvals.unshift(approval)
      approvals.push(approval)
    }
    appendAuditLog('user', account.role, 'Submit hitung fisik stok', 'stock_count', countId, { variances: approvals.length })
    return ok({ ok: true, status: 'submitted', pending_actions: clone(approvals) })
  }

  // ---------- 4.5 Approvals ----------
  if (method === 'GET' && pathname === '/approvals') {
    let rows = state.approvals
    const status = url.searchParams.get('status')
    const runId = url.searchParams.get('run_id')
    if (status) rows = rows.filter((item) => item.status === status)
    if (runId) rows = rows.filter((item) => item.run_id === runId)
    if (account.role === 'procurement_staff') {
      rows = rows.filter((item) => item.action_type === 'stock_transfer' || (item.action_type === 'purchase_order' && Number(asRecord(item.payload).total ?? 0) < 5_000_000))
    }
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && /^\/approvals\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2])
    const approval = state.approvals.find((item) => item.id === id)
    if (!approval) throw new ApiError(`Persetujuan ${id} tidak ditemukan.`, 404, 'approval_not_found')
    return ok(approval)
  }

  if (method === 'POST' && /^\/approvals\/[^/]+\/(approve|modify|reject)$/.test(pathname)) {
    const [, , id, action] = pathname.split('/')
    const approval = state.approvals.find((item) => item.id === decodeURIComponent(id))
    if (!approval) throw new ApiError(`Persetujuan ${decodeURIComponent(id)} tidak ditemukan.`, 404, 'approval_not_found')
    if (approval.status !== 'pending') throw new ApiError('Persetujuan tidak lagi berstatus pending.', 409, 'approval_not_pending')
    if (account.role === 'procurement_staff') {
      const payload = asRecord(approval.payload)
      const allowed = approval.action_type === 'stock_transfer' || (approval.action_type === 'purchase_order' && Number(payload.total ?? 0) < 5_000_000)
      if (!allowed) throw new ApiError('Peran tidak berwenang', 403, 'FORBIDDEN')
    }
    let decision: 'approved' | 'modified' | 'rejected'
    let result: unknown = null
    if (action === 'reject') {
      const reason = String(input.reason ?? '').trim()
      if (!reason) throw new ApiError('Alasan penolakan wajib diisi.', 422, 'validation_error')
      decision = 'rejected'
      approval.decision_note = reason
      result = { rejected: true, reason }
    } else {
      if (action === 'modify') {
        if (!asRecord(input.payload) || Object.keys(asRecord(input.payload)).length === 0) throw new ApiError('payload wajib diisi untuk modify.', 422, 'validation_error')
        approval.modified_payload = clone(input.payload)
        decision = 'modified'
        approval.decision_note = input.note ?? null
      } else {
        decision = 'approved'
        approval.decision_note = input.note ?? null
      }
      if (approval.action_type === 'purchase_order') {
        result = buildOrderFromApproval(approval, 'sent')
        const order = state.purchaseOrders.find((po) => po.id === asRecord(result).po_id)
        if (order) { order.status = 'sent'; order.eta = now(); }
        const pr = state.purchaseRequisitions.find((item) => item.id === asRecord(asRecord(approval.payload)).pr_id)
        if (pr) pr.status = 'converted'
      } else if (approval.action_type === 'stock_transfer') {
        result = buildTransferFromApproval(approval)
      } else if (approval.action_type === 'stock_adjustment') {
        const payload = asRecord(approval.modified_payload ?? approval.payload)
        if (payload.stock_count_id) {
          const item = updateInventory(String(payload.product_id), String(payload.location_id), findLocation(String(payload.location_id))?.name ?? 'Lokasi', Number(payload.delta ?? 0))
          appendMovement(String(payload.product_id), String(payload.location_id), String(item.location_name), 'adjustment', Number(payload.delta ?? 0), 'stock_count', String(payload.stock_count_id), 'Rekonsiliasi hitung fisik')
          result = { applied: true, balance_after: item.on_hand, status: item.status }
        } else {
          result = { reconciled: true, approval_id: approval.id }
        }
      }
    }
    approval.status = decision
    approval.decided_by = account.id
    approval.decided_at = now()
    approval.execution_result = result
    appendAuditLog('user', account.role, `${action} usulan: ${String(approval.title)}`, String(approval.action_type), String(approval.id), { decision, result }, typeof approval.run_id === 'string' ? approval.run_id : null)
    const runId = typeof approval.run_id === 'string' ? approval.run_id : null
    if (runId) {
      const { decisionHub } = await import('./mock-sse')
      decisionHub.resolve(runId, decision)
      if (decision !== 'rejected') {
        const tasks = state.fieldTasks.filter((task) => task.run_id === runId)
        if (tasks.length === 0) {
          // antaan field tasks dibuat mock-sse; tidak perlu di sini
        }
      }
    }
    return ok({ status: decision, result, approval, approval_id: approval.id })
  }

  // ---------- 4.6 Procurement ----------
  if (method === 'GET' && pathname === '/purchase-requisitions') {
    let rows = state.purchaseRequisitions
    const status = url.searchParams.get('status')
    const supplierId = url.searchParams.get('supplier_id')
    if (status) rows = rows.filter((item) => item.status === status)
    if (supplierId) rows = rows.filter((item) => item.supplier_id === supplierId || item.supplier_name === supplierId)
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && pathname === '/purchase-orders') {
    let rows = state.purchaseOrders
    const status = url.searchParams.get('status')
    const supplierId = url.searchParams.get('supplier_id')
    if (status) rows = rows.filter((item) => item.status === status)
    if (supplierId) rows = rows.filter((item) => item.supplier_id === supplierId)
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && /^\/purchase-orders\/[^/]+$/.test(pathname)) {
    const poId = decodeURIComponent(pathname.split('/')[2])
    const order = state.purchaseOrders.find((item) => item.id === poId || item.po_number === poId)
    if (!order) throw new ApiError(`Purchase order ${poId} tidak ditemukan.`, 404, 'purchase_order_not_found')
    const detail = state.orderDetails.get(String(order.id))
    return ok(detail ?? { po: order, items: [], timeline: [] })
  }

  if (method === 'POST' && /^\/purchase-orders\/[^/]+\/goods-receipts$/.test(pathname)) {
    const poId = decodeURIComponent(pathname.split('/')[2])
    const order = state.purchaseOrders.find((item) => item.id === poId || item.po_number === poId)
    if (!order) throw new ApiError(`Purchase order ${poId} tidak ditemukan.`, 404, 'purchase_order_not_found')
    const detail = state.orderDetails.get(String(order.id)) ?? { po: order, items: [], timeline: [] }
    const items = Array.isArray(detail.items) ? (detail.items as Rec[]) : []
    const requestItems = Array.isArray(input.items) ? (input.items as Rec[]) : []
    if (requestItems.length === 0) throw new ApiError('items wajib berisi minimal satu produk.', 422, 'validation_error')
    const discrepancies: Rec[] = []
    for (const received of requestItems) {
      const line = items.find((item) => item.product_id === received.product_id)
      const qty = Number(received.qty_received ?? 0)
      if (!line) throw new ApiError(`Produk ${String(received.product_id)} tidak ada di PO ini.`, 422, 'invalid_receipt_item')
      const remaining = Number(line.qty_ordered) - Number(line.qty_received)
      if (!Number.isInteger(qty) || qty < 0 || qty > remaining) throw new ApiError('Jumlah diterima tidak valid.', 422, 'quantity_exceeded')
      line.qty_received = Number(line.qty_received) + qty
      if (received.condition !== 'damaged') {
        const updated = updateInventory(String(line.product_id), String(order.delivery_location_id), String(order.delivery_location_name), qty)
        appendMovement(String(line.product_id), String(order.delivery_location_id), String(order.delivery_location_name), 'receipt', qty, 'purchase_order', String(order.id), `Penerimaan ${String(order.po_number)}`)
        detail.po = clone({ ...order, _balance: updated.on_hand })
      }
      if (qty < remaining || received.condition !== 'good') {
        discrepancies.push({ product_id: line.product_id, product_name: line.product_name, qty_expected: remaining, qty_received: qty, delta: qty - remaining, condition: received.condition ?? 'good' })
      }
    }
    const totalOrdered = items.reduce((sum, item) => sum + Number(item.qty_ordered ?? 0), 0)
    const totalReceived = items.reduce((sum, item) => sum + Number(item.qty_received ?? 0), 0)
    order.status = totalReceived >= totalOrdered ? 'received' : 'partially_received'
    const timeline = Array.isArray(detail.timeline) ? (detail.timeline as Rec[]) : []
    timeline.push({ status: order.status, at: now(), note: `Penerimaan dicatat${input.notes ? `: ${String(input.notes)}` : ''}` })
    state.orderDetails.set(String(order.id), { po: order, items, timeline })
    appendAuditLog('user', account.role, `Mencatat goods receipt untuk ${String(order.po_number)}`, 'goods_receipt', String(order.id), { discrepancy: discrepancies.length > 0 })
    const approvalIds: string[] = []
    for (const discrepancy of discrepancies) {
      const approvalId = nextId()
      state.approvals.unshift({
        id: approvalId, run_id: null, action_type: 'stock_adjustment', risk: 'high',
        title: `Selisih penerimaan ${String(order.po_number)} (${String(discrepancy.product_name)})`,
        payload: { product_id: discrepancy.product_id, location_id: order.delivery_location_id, delta: discrepancy.delta, reason: `Selisih penerimaan pada ${String(order.po_number)}` },
        modified_payload: null, reasoning: 'Jumlah/kondisi barang diterima berbeda dari pesanan.', evidence: [{ tool: 'goods_receipt_reconciliation', summary: `Selisih ${String(discrepancy.delta)} unit` }],
        status: 'pending', required_role: 'ops_manager', decision_note: null, decided_by: null, decided_at: null, execution_result: null, expires_at: now(), created_at: now(),
      })
      approvalIds.push(approvalId)
    }
    return ok({
      receipt: { id: nextId(), receipt_number: `GR-${String(401 + state.orderDetails.size).padStart(4, '0')}`, po_id: order.id, po_status: order.status, has_discrepancy: discrepancies.length > 0, created_at: now() },
      discrepancy: discrepancies.length ? { items: discrepancies, approval_id: approvalIds[0], approval_ids: approvalIds } : null,
    })
  }

  if (method === 'POST' && pathname === '/webhooks/supplier') {
    const order = state.purchaseOrders.find((item) => item.id === input.po_id || item.po_number === input.po_id)
    if (!order) throw new ApiError(`Purchase order ${String(input.po_id)} tidak ditemukan.`, 404, 'purchase_order_not_found')
    const nextStatus = String(input.status ?? '')
    const allowed = (order.status === 'sent' && nextStatus === 'confirmed') || (order.status === 'confirmed' && nextStatus === 'shipped')
    if (!allowed) throw new ApiError(`Transisi status supplier ${String(order.status)} → ${nextStatus} tidak valid.`, 409, 'invalid_supplier_transition')
    order.status = nextStatus
    if (nextStatus === 'shipped' && !order.eta) order.eta = now()
    const detail = state.orderDetails.get(String(order.id))
    if (detail) {
      detail.po = clone(order)
      const timeline = Array.isArray(detail.timeline) ? (detail.timeline as Rec[]) : []
      timeline.push({ status: nextStatus, at: now(), note: nextStatus === 'confirmed' ? 'Dikonfirmasi supplier' : 'Supplier mengirim barang' })
      detail.timeline = timeline
    }
    appendAuditLog('supplier', 'supplier', `Supplier memperbarui ${String(order.po_number)} menjadi ${nextStatus}`, 'purchase_order', String(order.id), { status: nextStatus })
    return ok({ status: 'ok', po_id: order.id, po_status: order.status, eta: order.eta ?? null })
  }

  // ---------- 4.6 Transfers ----------
  if (method === 'GET' && pathname === '/transfers') {
    let rows = state.transfers
    if (isStore && account.branch_id) {
      const ownLocations = DATA.locations.filter((location) => location.branch_id === account.branch_id).map((location) => location.id)
      rows = rows.filter((item) => ownLocations.includes(String(item.to_location_id)))
    }
    const status = url.searchParams.get('status')
    if (status) rows = rows.filter((item) => item.status === status)
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'POST' && /^\/transfers\/[^/]+\/dispatch$/.test(pathname)) {
    const transferId = decodeURIComponent(pathname.split('/')[2])
    const transfer = state.transfers.find((item) => item.id === transferId || item.transfer_number === transferId)
    if (!transfer) throw new ApiError(`Transfer ${transferId} tidak ditemukan.`, 404, 'transfer_not_found')
    transfer.status = 'in_transit'
    appendAuditLog('user', account.role, `Mengirim transfer ${String(transfer.transfer_number)}`, 'transfer', String(transfer.id), { status: 'in_transit' })
    return ok(transfer)
  }

  if (method === 'POST' && /^\/transfers\/[^/]+\/receive$/.test(pathname)) {
    const transferId = decodeURIComponent(pathname.split('/')[2])
    const transfer = state.transfers.find((item) => item.id === transferId || item.transfer_number === transferId)
    if (!transfer) throw new ApiError(`Transfer ${transferId} tidak ditemukan.`, 404, 'transfer_not_found')
    const lines = Array.isArray(transfer.items) ? (transfer.items as Rec[]) : [{ product_id: transfer.product_id, product_name: transfer.product_name, qty: transfer.qty, qty_received: transfer.qty_received }]
    const requestItems = Array.isArray(input.items) && (input.items as unknown[]).length > 0
      ? (input.items as Rec[])
      : lines.map((line) => ({ product_id: line.product_id, qty_received: Number(line.qty) - Number(line.qty_received ?? 0) }))
    let totalReceived = 0
    for (const received of requestItems) {
      const line = lines.find((item) => item.product_id === received.product_id) ?? lines[0]
      const qty = Number(received.qty_received ?? 0)
      if (!Number.isInteger(qty) || qty < 0) throw new ApiError('Jumlah diterima tidak valid.', 422, 'validation_error')
      line.qty_received = Number(line.qty_received ?? 0) + qty
      totalReceived += qty
      const updated = updateInventory(String(line.product_id), String(transfer.to_location_id), String(transfer.to_location_name), qty)
      appendMovement(String(line.product_id), String(transfer.to_location_id), String(transfer.to_location_name), 'transfer_in', qty, 'transfer', String(transfer.id), `Penerimaan ${String(transfer.transfer_number)}`)
      transfer._destination_on_hand = updated.on_hand
    }
    transfer.items = lines
    const complete = lines.every((line) => Number(line.qty_received ?? 0) >= Number(line.qty ?? 0))
    transfer.status = complete ? 'received' : transfer.status
    transfer.qty_received = Number(transfer.qty_received ?? 0) + totalReceived
    transfer.received_at = complete ? now() : null
    appendAuditLog('user', account.role, `Mengonfirmasi penerimaan transfer ${String(transfer.transfer_number)}`, 'transfer', String(transfer.id), { qty_received: totalReceived, status: transfer.status })
    return ok({
      id: transfer.id, transfer_number: transfer.transfer_number, status: transfer.status,
      qty_received: transfer.qty_received, destination_on_hand: transfer._destination_on_hand ?? null,
      received_at: transfer.received_at,
    })
  }

  // ---------- 4.4 Agent, briefs, SSE support ----------
  if (method === 'GET' && pathname === '/agents') {
    return ok({ data: clone(state.agents) })
  }

  if (method === 'POST' && pathname === '/agent/runs') {
    const snapshotId = `snap-${Date.now().toString(36)}-${state.runs.length + 1}`
    const run: AgentRun = {
      id: nextId(), goal: String(input.goal ?? ''), trigger: input.trigger === 'simulation' ? 'simulation' : input.trigger === 'schedule' ? 'scheduled' : 'manual',
      status: 'queued', startedAt: now(), steps: [], snapshotId,
    }
    state.runs.unshift(run)
    appendAuditLog('agent', 'agent', `Memulai analisis & membekukan snapshot ${snapshotId}`, 'agent_run', run.id, { goal: run.goal, trigger: run.trigger }, run.id)
    return ok({ run_id: run.id, snapshot_id: snapshotId, status: 'queued' })
  }

  if (method === 'GET' && pathname === '/agent/runs') {
    return ok(pageMeta(state.runs.map(runToOut), url, 100))
  }

  if (method === 'GET' && /^\/agent\/runs\/[^/]+$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[2])
    const run = state.runs.find((item) => item.id === runId)
    if (!run) throw new ApiError(`Run ${runId} tidak ditemukan.`, 404, 'run_not_found')
    return ok(runToOut(run))
  }

  if (method === 'GET' && /^\/agent\/runs\/[^/]+\/divisions$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[3])
    const run = state.runs.find((item) => item.id === runId)
    return ok({ data: clone(run?.divisions ?? []) })
  }

  if (method === 'POST' && /^\/agent\/runs\/[^/]+\/cancel$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[3])
    updateRunStatus(runId, 'cancelled')
    appendAuditLog('user', account.role, 'Membatalkan run analisis', 'agent_run', runId, {}, runId)
    return ok({ status: 'cancelled' })
  }

  if (method === 'POST' && /^\/agent\/runs\/[^/]+\/close$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[3])
    const run = state.runs.find((item) => item.id === runId)
    if (run) { run.status = 'completed'; run.completionReason = 'closed_by_manager'; run.finishedAt = now() }
    for (const task of state.fieldTasks) {
      if (task.run_id === runId && task.status !== 'done') task.status = 'expired'
    }
    appendAuditLog('user', account.role, 'Menutup run analisis', 'agent_run', runId, { completion_reason: 'closed_by_manager' }, runId)
    return ok({ status: 'completed', completion_reason: 'closed_by_manager' })
  }

  if (method === 'GET' && /^\/inventory\/snapshots\/[^/]+$/.test(pathname)) {
    return ok(buildSnapshot(decodeURIComponent(pathname.split('/')[3])))
  }

  if (method === 'GET' && pathname === '/briefs/items/placeholder') {
    // tidak dipakai; route item ditangani di bawah
  }

  if (method === 'GET' && /^\/briefs\/items\/[^/]+$/.test(pathname)) {
    const itemId = decodeURIComponent(pathname.split('/')[3])
    const runs = state.runs
    const run = runs.find((entry) => entry.brief?.items?.some((item) => item.id === itemId))
    const item = run?.brief?.items?.find((entry) => entry.id === itemId)
    if (!item) throw new ApiError(`Item brief ${itemId} tidak ditemukan.`, 404, 'brief_item_not_found')
    return ok(item)
  }

  if (method === 'GET' && /^\/briefs\/[^/]+$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[2])
    const run = state.runs.find((item) => item.id === runId)
    return ok(run?.brief ?? state.briefs[runId] ?? { id: `brief-${runId}`, run_id: runId, title: 'Brief analisis', summary: '', conflicts: [], items: [] })
  }

  if (method === 'POST' && /^\/briefs\/[^/]+\/telegram$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[2])
    const entry = { id: nextId(), run_id: runId, kind: 'brief_summary', message: 'Ringkasan Brief dikirim manual ke Telegram', status: 'sent', attempts: 1, error: null, sent_at: now() }
    state.telegramLogs.unshift(entry)
    return ok({ status: 'sent', log: entry })
  }

  // ---------- 4.7 Audit, Telegram, demo ----------
  if (method === 'GET' && pathname === '/audit-logs') {
    let rows = state.auditLogs
    const actor = url.searchParams.get('actor')
    const entity = url.searchParams.get('entity')
    const runId = url.searchParams.get('run_id')
    if (actor) rows = rows.filter((item) => item.actor_role === actor || item.actor === actor)
    if (entity) rows = rows.filter((item) => item.entity_type === entity)
    if (runId) rows = rows.filter((item) => item.run_id === runId)
    return ok(pageMeta(rows, url, 100))
  }

  if (method === 'GET' && pathname === '/telegram/logs') {
    return ok(pageMeta(state.telegramLogs, url, 100))
  }

  if (method === 'POST' && /^\/telegram\/logs\/[^/]+\/resend$/.test(pathname)) {
    const logId = decodeURIComponent(pathname.split('/')[3])
    const log = state.telegramLogs.find((item) => item.id === logId)
    if (!log) throw new ApiError(`Log Telegram ${logId} tidak ditemukan.`, 404, 'telegram_log_not_found')
    log.status = 'sent'
    log.attempts = Number(log.attempts ?? 0) + 1
    log.error = null
    log.sent_at = now()
    return ok(log)
  }

  if (method === 'GET' && pathname === '/telegram/settings') {
    return ok(state.telegramSettings)
  }

  if (method === 'PUT' && pathname === '/telegram/settings') {
    state.telegramSettings = { chat_id: String(input.chat_id ?? ''), is_enabled: Boolean(input.is_enabled), updated_by: account.id }
    return ok(state.telegramSettings)
  }

  if (method === 'POST' && pathname === '/telegram/test') {
    const entry = { id: nextId(), run_id: null, kind: 'task_notice', message: 'Pesan uji dari JagaRak', status: 'sent', attempts: 1, error: null, sent_at: now() }
    state.telegramLogs.unshift(entry)
    return ok({ status: 'sent', message: 'Pesan uji terkirim' })
  }

  if (method === 'POST' && pathname === '/dev/simulate') {
    const scenario = String(input.scenario ?? '')
    if (scenario === 'demand_spike') {
      const targets = state.inventory.filter((item) => item.location_type === 'shelf').slice(0, 2)
      targets.forEach((item) => updateInventory(String(item.product_id), String(item.location_id), String(item.location_name), -Math.max(1, Math.round(Number(item.on_hand) * 0.9))))
      appendAuditLog('user', account.role, 'Menjalankan simulasi lonjakan permintaan (demand_spike)', 'simulator', nextId(), { scenario })
      return ok({ scenario: 'demand_spike', message: 'Lonjakan permintaan diterapkan', affected: targets.map((item) => ({ product: item.product_name, location: item.location_name, new_on_hand: item.on_hand })) })
    }
    if (scenario === 'supplier_delay') {
      const order = state.purchaseOrders.find((po) => po.status === 'pending_approval' || po.status === 'confirmed')
      if (order) order.eta = now()
      appendAuditLog('user', account.role, 'Menjalankan simulasi keterlambatan supplier (supplier_delay)', 'simulator', nextId(), { scenario, po_id: order?.id })
      return ok({ scenario: 'supplier_delay', message: `${String(order?.po_number ?? 'PO')} ditunda +3 hari`, po_id: order?.id ?? null, new_eta: order?.eta ?? now() })
    }
    if (scenario === 'short_delivery') {
      const approvalId = nextId()
      state.approvals.unshift({
        id: approvalId, run_id: null, action_type: 'stock_adjustment', risk: 'high',
        title: 'Simulasi kiriman kurang pada PO-0411 (Kopi Sachet)',
        payload: { product_id: 'p-kopi', location_id: 'loc-wh-1', delta: -5, reason: 'Simulasi short_delivery: kurang 5 unit dari PO-0411' },
        modified_payload: null, reasoning: 'Kiriman supplier lebih sedikit dari jumlah pesanan. Perlu approval adjustment.', evidence: [{ tool: 'goods_receipt_reconciliation', summary: 'Selisih -5 unit' }],
        status: 'pending', required_role: 'ops_manager', decision_note: null, decided_by: null, decided_at: null, execution_result: null, expires_at: now(), created_at: now(),
      })
      return ok({ scenario: 'short_delivery', message: `Simulasi kiriman kurang dibuat sebagai approval ${approvalId}`, approval_id: approvalId })
    }
    throw new ApiError('Skenario simulasi tidak dikenal.', 422, 'validation_error')
  }

  if (method === 'POST' && (pathname === '/dev/simulate/reset' || pathname === '/dev/reset')) {
    resetDummyState()
    const { decisionHub } = await import('./mock-sse')
    decisionHub.reset()
    return ok({ ok: true, scenario: 'reset', reset: true, seeded: true })
  }

  if (method === 'POST' && pathname === '/dev/fast-forward') {
    for (const order of state.purchaseOrders) {
      const next: Record<string, string> = { pending_approval: 'sent', sent: 'confirmed', confirmed: 'shipped', shipped: 'received', partially_received: 'received' }
      if (next[String(order.status)]) order.status = next[String(order.status)]
    }
    for (const transfer of state.transfers) {
      if (transfer.status === 'in_transit') transfer.status = 'received'
    }
    return ok({ ok: true })
  }

  // fallback: endpoint dummy tidak dikenal
  throw new ApiError(`Endpoint dummy belum tersedia: ${method} ${pathname}`, 404, 'mock_route_not_found')
}

// Ekspor untuk mock-sse & hook (pengganti handler lama)
export function patchMockRun(runId: string, patch: Partial<AgentRun>) {
  const run = getState().runs.find((item) => item.id === runId)
  if (run) Object.assign(run, patch)
}

export function completeAllMockFieldTasks(runId: string) {
  completeAllTasks(runId)
}

export function updateMockRunStatus(runId: string, status: AgentRun['status']) {
  updateRunStatus(runId, status)
}

export function getMockAgentStreamEvents(_runId: string) {
  return [] as Array<{ event: string; data: unknown }>
}

export function getMockSnapshotInventory(snapshotId: string) {
  return buildSnapshot(snapshotId)
}

// keep local state module alive on import
createSeedState()
