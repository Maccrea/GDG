import data from './data.json'
import { ApiError } from '../types/api'
import type { AgentRun, AgentRunStatus } from '../types/agent'

/**
 * Seed dummy sementara (src/mocks/data.json).
 * Semua fixture endpoint dihasilkan dari file ini supaya backend asli tinggal menggantikan
 * lapisan HTTP (VITE_USE_MOCK=false) tanpa mengubah service maupun komponen.
 */
type Rec = Record<string, unknown>

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const DATA = data as unknown as {
  meta: Rec
  users: Array<{ id: string; name: string; email: string; role: string; branch_id: string | null }>
  branches: Array<{ id: string; code: string; name: string; city: string; address: string }>
  locations: Array<{ id: string; branch_id: string | null; type: string; name: string }>
  sectors: Array<{ id: string; name: string }>
  categories: Array<Rec>
  products: Array<Rec>
  suppliers: Array<Rec>
  supplier_products: Array<Rec>
  agents: Array<Rec>
  telegram_settings: Rec
  telegram_logs: Array<Rec>
  notifications: Array<Rec>
}

function rupiah(value: number): string {
  return `Rp${value.toLocaleString('id-ID')}`
}

function isoNow(offsetMinutes = 0): string {
  const now = new Date(Date.now() + offsetMinutes * 60_000)
  return toWib(now)
}

/** Spesifikasi global: disajikan ISO 8601 dengan offset lokal +07:00. */
function toWib(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000)
  return `${wib.toISOString().slice(0, 19)}+07:00`
}

const now = () => isoNow(0)
const daysAgo = (days: number) => toWib(new Date(Date.now() - days * 86_400_000))

function findProduct(productId: string): Rec | undefined {
  return DATA.products.find((product) => product.id === productId)
}

function findLocation(locationId: string): (typeof DATA.locations)[number] | undefined {
  return DATA.locations.find((location) => location.id === locationId)
}

function findBranch(branchId: string | null | undefined): (typeof DATA.branches)[number] | undefined {
  return DATA.branches.find((branch) => branch.id === branchId)
}

function buildOrderDetail(po: Rec, items: Rec[], timeline: Rec[]) {
  return { po: clone(po), items: clone(items), timeline: clone(timeline) }
}

/** ============ Inventory seed ============ */
type SeedItem = { product_id: string; location_id: string; on_hand: number; on_order?: number; min: number; max: number; safety: number; rop: number; avg_daily: number; sigma: number }

// Rak cabang + gudang pusat untuk 7 produk: 5 rentan + 2 + gudang pusat
const SEED_STOCK: SeedItem[] = [
  // Cabang A
  { product_id: 'p-mie', location_id: 'loc-sh-A-1', on_hand: 18, min: 18, max: 104, safety: 7, rop: 36, avg_daily: 9.7, sigma: 2.5 },
  { product_id: 'p-kopi', location_id: 'loc-sh-A-1', on_hand: 84, min: 26, max: 154, safety: 10, rop: 53, avg_daily: 14.4, sigma: 3.5 },
  { product_id: 'p-susu', location_id: 'loc-sh-A-1', on_hand: 9, min: 16, max: 90, safety: 6, rop: 32, avg_daily: 8.2, sigma: 2.1 },
  { product_id: 'p-teh', location_id: 'loc-sh-A-1', on_hand: 40, min: 14, max: 88, safety: 5, rop: 29, avg_daily: 7.8, sigma: 1.9 },
  { product_id: 'p-gula', location_id: 'loc-sh-A-1', on_hand: 6, min: 12, max: 72, safety: 5, rop: 24, avg_daily: 6.1, sigma: 1.5 },
  { product_id: 'p-sabun', location_id: 'loc-sh-A-1', on_hand: 22, min: 6, max: 42, safety: 3, rop: 14, avg_daily: 3.4, sigma: 0.9 },
  { product_id: 'p-minyak', location_id: 'loc-sh-A-1', on_hand: 70, min: 12, max: 84, safety: 5, rop: 25, avg_daily: 6.6, sigma: 1.6 },
  // Cabang B
  { product_id: 'p-mie', location_id: 'loc-sh-B-1', on_hand: 22, min: 15, max: 93, safety: 5, rop: 31, avg_daily: 8.8, sigma: 1.7 },
  { product_id: 'p-kopi', location_id: 'loc-sh-B-1', on_hand: 0, min: 24, max: 142, safety: 9, rop: 50, avg_daily: 13.1, sigma: 3.2 },
  { product_id: 'p-susu', location_id: 'loc-sh-B-1', on_hand: 36, min: 16, max: 92, safety: 6, rop: 33, avg_daily: 8.5, sigma: 2.0 },
  { product_id: 'p-teh', location_id: 'loc-sh-B-1', on_hand: 7, min: 14, max: 86, safety: 5, rop: 28, avg_daily: 7.2, sigma: 1.8 },
  { product_id: 'p-gula', location_id: 'loc-sh-B-1', on_hand: 26, min: 12, max: 70, safety: 5, rop: 23, avg_daily: 5.9, sigma: 1.4 },
  { product_id: 'p-sabun', location_id: 'loc-sh-B-1', on_hand: 9, min: 6, max: 42, safety: 3, rop: 15, avg_daily: 3.3, sigma: 0.9 },
  { product_id: 'p-minyak', location_id: 'loc-sh-B-1', on_hand: 58, min: 12, max: 84, safety: 5, rop: 26, avg_daily: 6.8, sigma: 1.7 },
  // Cabang C
  { product_id: 'p-mie', location_id: 'loc-sh-C-1', on_hand: 48, min: 15, max: 88, safety: 5, rop: 30, avg_daily: 8.3, sigma: 1.7 },
  { product_id: 'p-kopi', location_id: 'loc-sh-C-1', on_hand: 30, min: 25, max: 146, safety: 9, rop: 51, avg_daily: 13.6, sigma: 3.1 },
  { product_id: 'p-susu', location_id: 'loc-sh-C-1', on_hand: 12, min: 16, max: 94, safety: 6, rop: 34, avg_daily: 8.1, sigma: 2.2 },
  { product_id: 'p-teh', location_id: 'loc-sh-C-1', on_hand: 44, min: 14, max: 88, safety: 5, rop: 29, avg_daily: 7.9, sigma: 1.8 },
  { product_id: 'p-gula', location_id: 'loc-sh-C-1', on_hand: 31, min: 12, max: 72, safety: 5, rop: 24, avg_daily: 6.2, sigma: 1.6 },
  { product_id: 'p-sabun', location_id: 'loc-sh-C-1', on_hand: 14, min: 6, max: 42, safety: 3, rop: 15, avg_daily: 3.5, sigma: 0.8 },
  { product_id: 'p-minyak', location_id: 'loc-sh-C-1', on_hand: 10, min: 12, max: 86, safety: 5, rop: 27, avg_daily: 6.5, sigma: 1.7 },
  // Cabang D
  { product_id: 'p-mie', location_id: 'loc-sh-D-1', on_hand: 102, min: 13, max: 77, safety: 5, rop: 27, avg_daily: 7.2, sigma: 1.7 },
  { product_id: 'p-kopi', location_id: 'loc-sh-D-1', on_hand: 62, min: 22, max: 130, safety: 8, rop: 45, avg_daily: 12.0, sigma: 2.9 },
  { product_id: 'p-susu', location_id: 'loc-sh-D-1', on_hand: 0, min: 15, max: 86, safety: 6, rop: 30, avg_daily: 8.0, sigma: 2.0 },
  { product_id: 'p-teh', location_id: 'loc-sh-D-1', on_hand: 38, min: 14, max: 88, safety: 5, rop: 28, avg_daily: 7.6, sigma: 1.8 },
  { product_id: 'p-gula', location_id: 'loc-sh-D-1', on_hand: 18, min: 12, max: 70, safety: 5, rop: 23, avg_daily: 5.7, sigma: 1.5 },
  { product_id: 'p-sabun', location_id: 'loc-sh-D-1', on_hand: 65, min: 6, max: 42, safety: 3, rop: 14, avg_daily: 3.6, sigma: 0.9 },
  { product_id: 'p-minyak', location_id: 'loc-sh-D-1', on_hand: 12, min: 12, max: 86, safety: 5, rop: 27, avg_daily: 6.9, sigma: 1.6 },
  // Gudang pusat (sumber transfer)
  { product_id: 'p-mie', location_id: 'loc-wh-1', on_hand: 120, min: 40, max: 240, safety: 20, rop: 80, avg_daily: 10.0, sigma: 2.5 },
  { product_id: 'p-kopi', location_id: 'loc-wh-1', on_hand: 90, min: 40, max: 220, safety: 20, rop: 80, avg_daily: 14.0, sigma: 3.0 },
  { product_id: 'p-susu', location_id: 'loc-wh-1', on_hand: 52, min: 30, max: 180, safety: 16, rop: 64, avg_daily: 8.4, sigma: 2.0 },
  { product_id: 'p-teh', location_id: 'loc-wh-1', on_hand: 140, min: 36, max: 200, safety: 18, rop: 72, avg_daily: 7.8, sigma: 1.9 },
  { product_id: 'p-gula', location_id: 'loc-wh-1', on_hand: 64, min: 24, max: 140, safety: 12, rop: 48, avg_daily: 6.2, sigma: 1.5 },
  { product_id: 'p-sabun', location_id: 'loc-wh-1', on_hand: 84, min: 12, max: 80, safety: 6, rop: 24, avg_daily: 3.5, sigma: 0.9 },
  { product_id: 'p-minyak', location_id: 'loc-wh-1', on_hand: 48, min: 20, max: 140, safety: 10, rop: 44, avg_daily: 6.7, sigma: 1.7 },
]

function statusFor(onHand: number, rop: number, safety: number): string {
  if (onHand <= 0) return 'stockout'
  if (onHand <= safety) return 'critical'
  if (onHand <= rop) return 'low'
  if (onHand > rop * 2.4) return 'overstock'
  return 'ok'
}

function buildInventoryRows(): Rec[] {
  return SEED_STOCK.map((seed) => {
    const product = findProduct(seed.product_id) ?? {}
    const location = findLocation(seed.location_id)
    const branch = findBranch(location?.branch_id)
    return {
      product_id: seed.product_id,
      product_sku: product.sku,
      product_name: product.name,
      category: product.category,
      category_id: product.category_id,
      location_id: seed.location_id,
      location_name: location?.name ?? seed.location_id,
      location_type: location?.type ?? 'shelf',
      branch_id: location?.branch_id ?? null,
      branch_name: branch?.name ?? 'Gudang Pusat',
      on_hand: seed.on_hand,
      reserved: 0,
      on_order: seed.on_order ?? 0,
      min: seed.min,
      max: seed.max,
      safety: seed.safety,
      rop: seed.rop,
      avg_daily: seed.avg_daily,
      sigma_daily: seed.sigma,
      days_to_stockout: seed.avg_daily > 0 ? Math.round((seed.on_hand / seed.avg_daily) * 10) / 10 : 0,
      status: statusFor(seed.on_hand, seed.rop, seed.safety),
      updated_at: daysAgo(1),
    }
  })
}

/** ============ State dinamis ============ */
export type MockStateShape = {
  inventory: Rec[]
  movements: Rec[]
  approvals: Rec[]
  purchaseOrders: Rec[]
  purchaseRequisitions: Rec[]
  orderDetails: Map<string, Rec>
  transfers: Rec[]
  runs: AgentRun[]
  briefs: Record<string, Rec>
  fieldTasks: Rec[]
  auditLogs: Rec[]
  notifications: Rec[]
  telegramLogs: Rec[]
  telegramSettings: Rec
  products: Rec[]
  suppliers: Rec[]
  categories: Rec[]
  agents: Array<Rec>
  stockCounts: Map<string, { id: string; location_id: string; items: Rec[]; status: string }>
}

let entitySequence = 0
const nextId = () => {
  entitySequence += 1
  return `d0000000-0000-4000-8000-${entitySequence.toString(16).padStart(12, '0')}`
}

export const SEED_ACCOUNTS = DATA.users
export const DEMO_PASSWORD = String(DATA.meta.seed_password ?? 'demo1234')

export function accountForEmail(email: string) {
  return (
    DATA.users.find((user) => user.email.toLowerCase() === email.trim().toLowerCase()) ??
    DATA.users[0]
  )
}

export function createSeedState(): MockStateShape {
  return {
    inventory: buildInventoryRows(),
    movements: [
      { id: nextId(), product_id: 'p-mie', product_name: 'Mie Goreng', location_id: 'loc-sh-A-1', location_name: 'Rak Cabang A', movement_type: 'sale', qty_delta: -9, balance_after: 18, reference_type: 'pos', reference_id: null, notes: 'Penjualan harian Cabang A', created_by: 'pos_sync', created_at: daysAgo(1) },
      { id: nextId(), product_id: 'p-gula', product_name: 'Gula 1 kg', location_id: 'loc-wh-1', location_name: 'Gudang Pusat', movement_type: 'receipt', qty_delta: 32, balance_after: 64, reference_type: 'purchase_order', reference_id: 'po-0405', notes: 'Penerimaan PO-0405', created_by: 'Manajer Operasional', created_at: daysAgo(2) },
      { id: nextId(), product_id: 'p-kopi', product_name: 'Kopi Sachet', location_id: 'loc-wh-1', location_name: 'Gudang Pusat', movement_type: 'transfer_out', qty_delta: -24, balance_after: 90, reference_type: 'transfer', reference_id: 'tr-205', notes: 'Pengiriman TR-205', created_by: 'Agen Wiro', created_at: daysAgo(1) },
    ],
    approvals: [
      {
        id: 'ap-001', run_id: 'run-seed-1', action_type: 'purchase_order', risk: 'high',
        title: 'PO ke PT Sumber Pangan, 1 SKU', payload: {
          pr_id: 'pr-002', supplier_id: 'sup-01', supplier_name: 'PT Sumber Pangan', delivery_location_id: 'loc-wh-1',
          items: [{ product_id: 'p-mie', product_name: 'Mie Goreng', qty: 120, unit_price: 3000 }], total: 360000,
        },
        modified_payload: null,
        reasoning: 'Stok Mie Goreng di Cabang A tersisa 18 unit (ROP 36, estimasi habis 1,9 hari, lead time 3 hari).',
        evidence: [{ tool: 'forecast_demand', summary: 'rata-rata 9,7 unit/hari, 28 hari' }, { tool: 'get_supplier_options', summary: 'PT Sumber Pangan skor 0,982' }],
        status: 'pending', required_role: 'ops_manager', decision_note: null, decided_by: null, decided_at: null, execution_result: null,
        expires_at: isoNow(60 * 24), created_at: daysAgo(1),
      },
      {
        id: 'ap-002', run_id: 'run-seed-1', action_type: 'stock_transfer', risk: 'medium',
        title: 'Transfer 36 Gula 1 kg ke Cabang A', payload: {
          from_location_id: 'loc-wh-1', from_location_name: 'Gudang Pusat', to_location_id: 'loc-sh-A-1', to_location_name: 'Rak Cabang A',
          items: [{ product_id: 'p-gula', product_name: 'Gula 1 kg', qty: 36, unit_price: 13000 }], total: 468000,
        },
        modified_payload: null,
        reasoning: 'Gudang pusat menyimpan 64 unit; Cabang A membutuhkan 36 unit untuk mencapai ROP.',
        evidence: [{ tool: 'get_warehouse_stock', summary: '64 unit tersedia di gudang' }],
        status: 'pending', required_role: 'ops_manager', decision_note: null, decided_by: null, decided_at: null, execution_result: null,
        expires_at: isoNow(60 * 24), created_at: daysAgo(1),
      },
    ],
    purchaseOrders: [
      { id: 'po-0404', po_number: 'PO-0404', pr_id: 'pr-002', supplier_id: 'sup-01', supplier_name: 'PT Sumber Pangan', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'pending_approval', total_amount: 360000, items_count: 1, eta: isoNow(3 * 24 * 60), created_at: daysAgo(1) },
      { id: 'po-0405', po_number: 'PO-0405', pr_id: null, supplier_id: 'sup-03', supplier_name: 'PT Mitra Segar', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'received', total_amount: 540000, items_count: 1, eta: null, created_at: daysAgo(4) },
      { id: 'po-0411', po_number: 'PO-0411', pr_id: null, supplier_id: 'sup-02', supplier_name: 'CV Nusantara Jaya', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'confirmed', total_amount: 860000, items_count: 1, eta: isoNow(2 * 24 * 60), created_at: daysAgo(2) },
      { id: 'po-0412', po_number: 'PO-0412', pr_id: 'pr-001', supplier_id: 'sup-01', supplier_name: 'PT Sumber Pangan', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'shipped', total_amount: 1450000, items_count: 2, eta: isoNow(24 * 60), created_at: daysAgo(3) },
    ],
    purchaseRequisitions: [
      { id: 'pr-003', pr_number: 'PR-2026-003', status: 'open', reason: 'Stok Mie Goreng kritis (sisa 18, ROP 36)', run_id: 'run-seed-1', created_by: 'Agen Prima', items_count: 1, created_at: daysAgo(1) },
      { id: 'pr-002', pr_number: 'PR-2026-002', status: 'open', reason: 'Stok Mie Goreng kritis (sisa 18, ROP 36)', supplier_name: 'PT Sumber Pangan', total_amount: 360000, run_id: 'run-seed-1', created_by: 'Agen Prima', items_count: 1, created_at: daysAgo(1) },
      { id: 'pr-001', pr_number: 'PR-2026-001', status: 'converted', reason: 'Restock stok gudang pusat untuk produk fast-moving', supplier_name: 'PT Sumber Pangan', total_amount: 1450000, run_id: null, created_by: 'agent_ino', items_count: 2, created_at: daysAgo(4) },
    ],
    orderDetails: new Map<string, Rec>([
      ['po-0404', buildOrderDetail({ id: 'po-0404', po_number: 'PO-0404', pr_id: 'pr-002', supplier_id: 'sup-01', supplier_name: 'PT Sumber Pangan', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'pending_approval', total_amount: 360000, eta: isoNow(3 * 24 * 60), created_at: daysAgo(1) }, [{ product_id: 'p-mie', product_sku: 'SKU-001', product_name: 'Mie Goreng', qty_ordered: 120, qty_received: 0, unit_price: 3000, subtotal: 360000 }], [{ status: 'draft', at: daysAgo(1), note: 'Disusun oleh Agen Prima' }, { status: 'pending_approval', at: daysAgo(1), note: 'Menunggu persetujuan manajer' }])],
      ['po-0405', buildOrderDetail({ id: 'po-0405', po_number: 'PO-0405', pr_id: null, supplier_id: 'sup-03', supplier_name: 'PT Mitra Segar', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'received', total_amount: 540000, eta: null, created_at: daysAgo(4) }, [{ product_id: 'p-gula', product_sku: 'SKU-005', product_name: 'Gula 1 kg', qty_ordered: 32, qty_received: 32, unit_price: 16875, subtotal: 540000 }], [{ status: 'sent', at: daysAgo(4), note: 'Dikirim ke PT Mitra Segar' }, { status: 'received', at: daysAgo(2), note: 'Diterima di Gudang Pusat' }])],
      ['po-0411', buildOrderDetail({ id: 'po-0411', po_number: 'PO-0411', pr_id: null, supplier_id: 'sup-02', supplier_name: 'CV Nusantara Jaya', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'confirmed', total_amount: 860000, eta: isoNow(2 * 24 * 60), created_at: daysAgo(2) }, [{ product_id: 'p-kopi', product_sku: 'SKU-002', product_name: 'Kopi Sachet', qty_ordered: 200, qty_received: 0, unit_price: 4300, subtotal: 860000 }], [{ status: 'draft', at: daysAgo(2), note: 'Disusun oleh Agen Prima' }, { status: 'sent', at: daysAgo(2), note: 'Dikirim ke CV Nusantara Jaya' }, { status: 'confirmed', at: daysAgo(1), note: 'Dikonfirmasi supplier' }])],
      ['po-0412', buildOrderDetail({ id: 'po-0412', po_number: 'PO-0412', pr_id: 'pr-001', supplier_id: 'sup-01', supplier_name: 'PT Sumber Pangan', delivery_location_id: 'loc-wh-1', delivery_location_name: 'Gudang Pusat', status: 'shipped', total_amount: 1450000, eta: isoNow(24 * 60), created_at: daysAgo(3) }, [{ product_id: 'p-susu', product_sku: 'SKU-003', product_name: 'Susu UHT', qty_ordered: 160, qty_received: 0, unit_price: 5500, subtotal: 880000 }, { product_id: 'p-sabun', product_sku: 'SKU-006', product_name: 'Sabun Cair', qty_ordered: 32, qty_received: 0, unit_price: 17812, subtotal: 570000 }], [{ status: 'sent', at: daysAgo(3), note: 'Dikirim ke PT Sumber Pangan' }, { status: 'shipped', at: daysAgo(1), note: 'Supplier mengirim barang' }])],
    ]),
    transfers: [
      { id: 'tr-205', transfer_number: 'TR-205', product_id: 'p-minyak', product_name: 'Minyak Goreng', from_location_id: 'loc-wh-1', from_location_name: 'Gudang Pusat', to_location_id: 'loc-sh-C-1', to_location_name: 'Rak Cabang C', items: [{ product_id: 'p-minyak', product_sku: 'SKU-007', product_name: 'Minyak Goreng', qty: 36, qty_received: 36 }], status: 'received', created_by: 'agent_wiro', created_at: daysAgo(2), received_at: daysAgo(1) },
      { id: 'tr-209', transfer_number: 'TR-209', product_id: 'p-mie', product_name: 'Mie Goreng', from_location_id: 'loc-wh-1', from_location_name: 'Gudang Pusat', to_location_id: 'loc-sh-B-1', to_location_name: 'Rak Cabang B', items: [{ product_id: 'p-mie', product_sku: 'SKU-001', product_name: 'Mie Goreng', qty: 48, qty_received: 0 }], status: 'in_transit', created_by: 'agent_wiro', created_at: daysAgo(1), received_at: null },
      { id: 'tr-210', transfer_number: 'TR-210', product_id: 'p-susu', product_name: 'Susu UHT', from_location_id: 'loc-wh-1', from_location_name: 'Gudang Pusat', to_location_id: 'loc-sh-D-1', to_location_name: 'Rak Cabang D', items: [{ product_id: 'p-susu', product_sku: 'SKU-003', product_name: 'Susu UHT', qty: 60, qty_received: 0 }], status: 'in_transit', created_by: 'agent_wiro', created_at: daysAgo(1), received_at: null },
    ],
    runs: [
      { id: 'run-seed-1', goal: 'Cek stok kritis semua cabang dan usulkan PO terbaik', trigger: 'manual', status: 'waiting_approval', startedAt: daysAgo(1), steps: [], snapshotId: 'snap-seed-1', summary: 'Menunggu persetujuan manajer untuk: PO ke PT Sumber Pangan, 1 SKU (Mie Goreng)' },
    ],
    briefs: {},
    fieldTasks: [],
    auditLogs: [
      { id: nextId(), run_id: 'run-seed-1', actor_type: 'agent', actor: 'AI Manager', actor_role: 'agent', action: 'Menyusun brief analisis stok kritis', entity_type: 'agent_run', entity_id: 'run-seed-1', details: { items: 4 }, is_agent: true, created_at: daysAgo(1) },
      { id: nextId(), run_id: null, actor_type: 'supplier', actor: 'Supplier Simulator', actor_role: 'supplier', action: 'Simulasi keterlambatan supplier pada PO-0404 (+3 hari)', entity_type: 'purchase_order', entity_id: 'po-0404', details: { po_number: 'PO-0404' }, is_agent: false, created_at: daysAgo(1) },
    ],
    notifications: clone(DATA.notifications),
    telegramLogs: clone(DATA.telegram_logs),
    telegramSettings: clone(DATA.telegram_settings),
    products: clone(DATA.products),
    suppliers: clone(DATA.suppliers),
    categories: clone(DATA.categories),
    agents: clone(DATA.agents),
    stockCounts: new Map(),
  }
}

let state: MockStateShape = createSeedState()

export function resetDummyState() {
  entitySequence = 0
  state = createSeedState()
}

export function getState(): MockStateShape {
  return state
}

export { clone, DATA, findProduct, findLocation, findBranch, nextId, now, daysAgo, toWib, rupiah, isoNow }

// ===== Status/transform util =====

export function updateRunStatus(runId: string, status: AgentRunStatus) {
  const run = state.runs.find((item) => item.id === runId)
  if (!run) return
  run.status = status
  if (['completed', 'failed', 'cancelled'].includes(status)) run.finishedAt = now()
}

export function patchRun(runId: string, patch: Partial<AgentRun>) {
  const run = state.runs.find((item) => item.id === runId)
  if (run) Object.assign(run, patch)
}

export function completeAllTasks(runId: string) {
  for (const task of state.fieldTasks) {
    if (task.run_id === runId) {
      task.status = 'done'
      task.done_at = now()
    }
  }
}

export function appendAuditLog(actorType: string, actorRole: string, action: string, entityType: string, entityId: string, details: Rec, runId?: string | null) {
  const actorName = actorRole === 'supplier' ? 'Supplier Simulator' : actorRole === 'agent' ? 'AI Manager' : actorRole === 'warehouse_staff' ? 'Staf Gudang' : actorRole === 'store_staff' ? 'Staf Toko' : actorRole === 'procurement_staff' ? 'Staf Procurement' : actorRole === 'inventory_staff' ? 'Staf Inventory' : 'Manajer Operasional'
  state.auditLogs.unshift({
    id: nextId(),
    run_id: runId ?? null,
    actor_type: actorType,
    actor: actorName,
    actor_role: actorRole,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: clone(details),
    is_agent: actorType === 'agent',
    created_at: now(),
  })
}

export function updateInventory(productId: string, locationId: string, locationName: string, delta: number): Rec {
  let item = state.inventory.find((row) => row.product_id === productId && row.location_id === locationId)
  if (!item) {
    const product = findProduct(productId)
    const location = findLocation(locationId)
    const branch = findBranch(location?.branch_id)
    item = {
      product_id: productId,
      product_sku: product?.sku ?? productId,
      product_name: product?.name ?? 'Produk',
      category: product?.category,
      location_id: locationId,
      location_name: locationName || location?.name || 'Lokasi',
      location_type: location?.type ?? 'warehouse',
      branch_id: location?.branch_id ?? null,
      branch_name: branch?.name ?? 'Gudang Pusat',
      on_hand: 0, reserved: 0, on_order: 0, min: 0, max: 0, safety: 0, rop: 0,
      avg_daily: 0, sigma_daily: 0, days_to_stockout: 0, status: 'stockout', updated_at: now(),
    }
    state.inventory.push(item)
  }
  const nextOnHand = Math.max(0, Number(item.on_hand ?? 0) + delta)
  const rop = Number(item.rop ?? 0)
  const safety = Number(item.safety ?? 0)
  item.on_hand = nextOnHand
  item.status = statusFor(nextOnHand, rop, safety)
  item.updated_at = now()
  return item
}

export function appendMovement(productId: string, locationId: string, locationName: string, movementType: string, qtyDelta: number, refType: string, refId: string | null, notes: string, createdBy = 'Sistem') {
  const item = state.inventory.find((row) => row.product_id === productId && row.location_id === locationId)
  state.movements.unshift({
    id: nextId(), product_id: productId, product_name: item?.product_name ?? findProduct(productId)?.name ?? productId,
    location_id: locationId, location_name: locationName, movement_type: movementType, qty_delta: qtyDelta,
    balance_after: item?.on_hand ?? 0, reference_type: refType, reference_id: refId, notes, created_by: createdBy, created_at: now(),
  })
}

export function buildSnapshot(snapshotId: string) {
  const positions = state.inventory.filter((item) => item.location_type === 'shelf').map((item, index) => ({
    product_id: item.product_id, product_sku: item.product_sku, product_name: item.product_name,
    location_id: item.location_id, location_name: item.location_name, location_type: item.location_type,
    branch_name: item.branch_name, on_hand: item.on_hand, rop: item.rop, status: item.status, seq: index + 1,
  }))
  return { snapshot_id: snapshotId, frozen_at: now(), position_count: positions.length, data: clone(positions) }
}

export type { Rec }
export { ApiError }
