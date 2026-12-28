import { useState } from 'react'
import { ArrowLeftRight, Minus, Plus } from 'lucide-react'
import type { Approval } from '../../../types/models'
import { formatRupiah } from '../../../lib/format'
import { canDecide, PO_LIMIT } from '../../../lib/permission'
import { alertRoleRequired } from '../../../lib/role-alert'
import type { Role } from '../../../types/roles'
import { useAuthStore } from '../../../stores/auth-store'
import { ApprovalModifyDialog } from './ApprovalModifyDialog'
import { ApprovalRejectDialog } from './ApprovalRejectDialog'

type RiskLevel = 'high' | 'medium' | 'low'
type ApprovalMeta = Approval & {
  quantity?: number
  qty?: number
  recommendedQty?: number
  unitPrice?: number
  itemName?: string
  productName?: string
  riskLevel?: RiskLevel
}

function isApprovalLine(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const RISK_LABEL: Record<RiskLevel, string> = {
  high: 'Risiko tinggi',
  medium: 'Risiko sedang',
  low: 'Risiko rendah',
}

function getItemLabel(approval: ApprovalMeta) {
  if (approval.itemName?.trim()) return approval.itemName.trim()
  if (approval.productName?.trim()) return approval.productName.trim()
  const triggerMatch = approval.detail.match(/Pemicunya:\s*(.+?)(?:\s+Cabang\b|\s+tinggal\b|,|$)/i)
  if (triggerMatch?.[1]) return triggerMatch[1].trim()
  const stockMatch = approval.detail.match(/^Stok\s+(.+?)\s+Cabang\b/i)
  if (stockMatch?.[1]) return stockMatch[1].trim()
  return approval.type === 'purchase_order' ? 'produk' : 'unit'
}

function getInitialQty(approval: ApprovalMeta): number | null {
  const direct = approval.quantity ?? approval.qty ?? approval.recommendedQty
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) return direct
  return null
}

function getModifiedPayload(approval: ApprovalMeta, quantity: number) {
  const payload = approval.payload
  if (!payload || !Array.isArray(payload.items)) return payload
  const items = payload.items.map((item, index) => {
    if (index !== 0 || !item || typeof item !== 'object' || Array.isArray(item)) return item
    return { ...item, qty: quantity }
  })
  if (approval.type !== 'purchase_order') return { ...payload, items }
  const originalQuantity = initialQuantity(approval)
  const allItemsPriced = items.every(
    (item) =>
      isApprovalLine(item) &&
      typeof item.unit_price === 'number' &&
      typeof item.qty === 'number',
  )
  const updatedTotal = allItemsPriced
    ? items.reduce((sum, item) => {
        if (!isApprovalLine(item)) return sum
        const line = item
        return sum + Number(line.qty) * Number(line.unit_price)
      }, 0)
    : typeof approval.unitPrice === 'number' && originalQuantity !== null
      ? Math.max(
          0,
          approval.amount -
            originalQuantity * approval.unitPrice +
            quantity * approval.unitPrice,
        )
      : payload.total
  return { ...payload, items, total: updatedTotal }
}

function initialQuantity(approval: ApprovalMeta) {
  const quantity = approval.quantity ?? approval.qty ?? approval.recommendedQty
  return typeof quantity === 'number' && Number.isFinite(quantity) && quantity > 0
    ? quantity
    : null
}

export function ApprovalCard({
  approval,
  disabled = false,
  onDecision,
  onEvidence,
}: {
  approval: Approval
  disabled?: boolean
  onDecision: (id: string, decision: Approval['status'], note?: string, payload?: Record<string, unknown>) => void
  onEvidence: () => void
}) {
  const role = useAuthStore((state) => state.user?.role)
  const allowedToDecide = canDecide(role, {
    action_type: approval.type,
    payload: { total: approval.amount },
  })
  const roleLocked = !allowedToDecide
  const decisionDisabled = disabled || roleLocked
  const meta = approval as ApprovalMeta
  const isPo = approval.type === 'purchase_order'
  const typeClass =
    approval.type === 'purchase_order'
      ? 'ap-type--po'
      : approval.type === 'stock_adjustment'
        ? 'ap-type--adjustment'
        : 'ap-type--transfer'
  const risk: RiskLevel = meta.riskLevel ?? 'high'
  const itemLabel = getItemLabel(meta)
  const initialQty = getInitialQty(meta)
  const qtyStep = initialQty !== null && initialQty >= 20 && initialQty % 10 === 0 ? 10 : 1
  const unitPrice =
    typeof meta.unitPrice === 'number' && meta.unitPrice > 0
      ? meta.unitPrice
      : initialQty && approval.amount && approval.amount > 0
        ? approval.amount / initialQty
        : null

  const decisionRoles: Role[] =
    isPo && (approval.amount ?? 0) >= PO_LIMIT
      ? ['ops_manager']
      : approval.type === 'purchase_order' || approval.type === 'stock_transfer'
        ? ['ops_manager', 'procurement_staff']
        : ['ops_manager']
  const decisionDeniedMessage =
    isPo && (approval.amount ?? 0) >= PO_LIMIT
      ? 'PO di atas Rp5.000.000 hanya dapat diputuskan Manajer Operasional.'
      : approval.type === 'purchase_order' || approval.type === 'stock_transfer'
        ? 'Hanya Manajer Operasional atau Staf Procurement yang dapat memutuskan usulan ini.'
        : 'Hanya Manajer Operasional yang dapat memutuskan usulan ini.'

  const [qty, setQty] = useState<number>(initialQty ?? 1)
  const [modifyOpen, setModifyOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)

  const totalAmount =
    initialQty !== null && unitPrice !== null ? Math.round(unitPrice * qty) : approval.amount ?? null
  const hasPositiveTotal = totalAmount !== null && totalAmount > 0
  const qtyChanged = initialQty !== null && qty !== initialQty

  function handlePrimaryClick() {
    if (qtyChanged) {
      const totalText = hasPositiveTotal ? ` (total ${formatRupiah(totalAmount)})` : ''
      onDecision(
        approval.id,
        'modified',
        `Jumlah ${itemLabel} diubah menjadi ${qty} unit${totalText}`,
        getModifiedPayload(meta, qty),
      )
      return
    }
    onDecision(approval.id, 'approved')
  }

  return (
    <>
      <article className="ap-card">
        <div className="ap-card-head">
          <span className={`ap-risk ap-risk--${risk}`}>{RISK_LABEL[risk]}</span>
          <span className={`ap-type ${typeClass}`}>
            {isPo ? 'Purchase order' : approval.type === 'stock_adjustment' ? 'Penyesuaian stok' : 'Transfer stok'}
          </span>
        </div>

        <h2 className="ap-title">{approval.title}</h2>
        <p className="ap-detail">{approval.detail}</p>

        <div className="ap-qty-bar">
          {initialQty !== null ? (
            <>
              <div className="ap-qty-group">
                <span className="ap-qty-label">Jumlah {itemLabel}</span>
                <div className="ap-stepper" aria-label={`Ubah jumlah ${itemLabel}`}>
                  <button
                    type="button"
                    className="ap-step-btn"
                    data-role-locked={roleLocked ? 'true' : undefined}
                    disabled={roleLocked ? undefined : disabled || qty <= qtyStep}
                    aria-disabled={decisionDisabled}
                    onClick={() => {
                      if (roleLocked) {
                        alertRoleRequired(decisionRoles, { action: 'approval:decide', message: decisionDeniedMessage })
                        return
                      }
                      if (disabled || qty <= qtyStep) return
                      setQty((prev) => Math.max(qtyStep, prev - qtyStep))
                    }}
                    aria-label="Kurangi jumlah"
                  >
                    <Minus size={14} strokeWidth={2.4} />
                  </button>
                  <span className="ap-qty-value">{qty}</span>
                  <button
                    type="button"
                    className="ap-step-btn"
                    data-role-locked={roleLocked ? 'true' : undefined}
                    disabled={roleLocked ? undefined : disabled}
                    aria-disabled={decisionDisabled}
                    onClick={() => {
                      if (roleLocked) {
                        alertRoleRequired(decisionRoles, { action: 'approval:decide', message: decisionDeniedMessage })
                        return
                      }
                      if (disabled) return
                      setQty((prev) => prev + qtyStep)
                    }}
                    aria-label="Tambah jumlah"
                  >
                    <Plus size={14} strokeWidth={2.4} />
                  </button>
                </div>
              </div>

              {hasPositiveTotal && (
                <div className="ap-total-wrap">
                  <span className="ap-total-caption">Total</span>
                  <strong className="ap-total-value">{formatRupiah(totalAmount)}</strong>
                </div>
              )}
            </>
          ) : hasPositiveTotal ? (
            <div className="ap-total-wrap">
              <span className="ap-total-caption">Total</span>
              <strong className="ap-total-value">{formatRupiah(totalAmount)}</strong>
            </div>
          ) : (
            <span className="ap-transfer-note">
              <ArrowLeftRight size={15} strokeWidth={2} aria-hidden="true" />
              {approval.type === 'stock_adjustment'
                ? 'Verifikasi penyesuaian stok'
                : 'Transfer stok antar cabang'}
            </span>
          )}
        </div>

        <div className="ap-actions">
          <button
            type="button"
            className={`ap-btn ap-btn--primary${roleLocked ? ' is-role-locked' : ''}`}
            disabled={disabled && !roleLocked}
            aria-disabled={decisionDisabled}
            title={roleLocked ? decisionDeniedMessage : undefined}
            onClick={() =>
              roleLocked ? alertRoleRequired(decisionRoles, { action: 'approval:decide', message: decisionDeniedMessage }) : handlePrimaryClick()
            }
          >
            Setujui
          </button>
          {initialQty === null && (
            <button
              type="button"
              className={`ap-btn ap-btn--outline${roleLocked ? ' is-role-locked' : ''}`}
              disabled={disabled && !roleLocked}
              aria-disabled={decisionDisabled}
              title={roleLocked ? decisionDeniedMessage : undefined}
              onClick={() =>
                roleLocked ? alertRoleRequired(decisionRoles, { action: 'approval:decide', message: decisionDeniedMessage }) : setModifyOpen(true)
              }
            >
              Ubah usulan
            </button>
          )}
          <button
            type="button"
            className={`ap-btn ap-btn--outline${roleLocked ? ' is-role-locked' : ''}`}
            disabled={disabled && !roleLocked}
            aria-disabled={decisionDisabled}
            title={roleLocked ? decisionDeniedMessage : undefined}
            onClick={() =>
              roleLocked ? alertRoleRequired(decisionRoles, { action: 'approval:decide', message: decisionDeniedMessage }) : setRejectOpen(true)
            }
          >
            Tolak
          </button>
          {!allowedToDecide && (
            <span className="ap-btn-note">
              {decisionDeniedMessage}
            </span>
          )}
          <button
            type="button"
            className="ap-btn ap-btn--outline ap-btn--end"
            disabled={disabled}
            onClick={onEvidence}
          >
            Lihat hitungannya
          </button>
        </div>
      </article>

      <ApprovalModifyDialog
        open={modifyOpen}
        onOpenChange={setModifyOpen}
        onSubmit={(note) => {
          setModifyOpen(false)
          onDecision(approval.id, 'modified', note)
        }}
      />
      <ApprovalRejectDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        onSubmit={(reason) => {
          setRejectOpen(false)
          onDecision(approval.id, 'rejected', reason)
        }}
      />
    </>
  )
}