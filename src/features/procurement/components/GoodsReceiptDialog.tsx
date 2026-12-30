import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog'
import { Textarea } from '../../../components/ui/textarea'
import { getPurchaseOrder } from '../api'
import { formatPoRef } from '../procurement-utils'

type ReceiptCondition = 'good' | 'damaged' | 'partial'
type ReceiptLine = { productId: string; quantity: number; condition: ReceiptCondition }

export function GoodsReceiptDialog({
  open,
  onOpenChange,
  onSubmit,
  pending,
  orderId,
  supplier,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (items: ReceiptLine[], notes: string) => void
  pending: boolean
  orderId?: string
  supplier?: string
}) {
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [conditions, setConditions] = useState<Record<string, ReceiptCondition>>({})
  const [notes, setNotes] = useState('')

  const orderQuery = useQuery({
    queryKey: ['purchase-order', orderId],
    queryFn: () => getPurchaseOrder(orderId ?? ''),
    enabled: open && Boolean(orderId),
  })

  useEffect(() => {
    if (!open) return
    setQuantities({})
    setConditions({})
    setNotes('')
  }, [open, orderId])

  const orderItems = useMemo(() => orderQuery.data?.data.items ?? [], [orderQuery.data])
  const lines = useMemo(
    () =>
      orderItems.map((item, index) => {
        const key = item.productId ?? item.sku ?? String(index)
        const remaining = Math.max(0, item.quantity - item.received)
        const rawQty = quantities[key] ?? String(remaining)
        const parsedQty = rawQty.trim() === '' ? Number.NaN : Number(rawQty)
        const isQtyValid =
          Number.isInteger(parsedQty) &&
          parsedQty >= 0 &&
          parsedQty <= remaining &&
          (parsedQty === 0 || Boolean(item.productId))

        return {
          key,
          productId: item.productId,
          sku: item.sku,
          product: item.product,
          remaining,
          received: item.received,
          quantity: rawQty,
          parsedQty,
          isQtyValid,
          condition: conditions[key] ?? 'good',
        }
      }),
    [orderItems, quantities, conditions],
  )

  const submittedItems = lines.flatMap((line): ReceiptLine[] => {
    if (!line.isQtyValid || line.parsedQty <= 0 || !line.productId) return []
    return [{ productId: line.productId, quantity: line.parsedQty, condition: line.condition }]
  })

  const totalUnitsToReceive = submittedItems.reduce((sum, item) => sum + item.quantity, 0)
  const hasDiscrepancy = lines.some(
    (line) =>
      line.remaining > 0 &&
      line.isQtyValid &&
      (line.parsedQty < line.remaining || line.condition !== 'good'),
  )
  const validLines = lines.every((line) => line.remaining === 0 || line.isQtyValid)
  const valid = lines.length > 0 && validLines && submittedItems.length > 0
  const shortOrderRef = orderId ? formatPoRef(orderId) : undefined

  function handleFillAllRemaining() {
    const nextQty: Record<string, string> = {}
    const nextCond: Record<string, ReceiptCondition> = {}
    lines.forEach((line) => {
      nextQty[line.key] = String(line.remaining)
      nextCond[line.key] = 'good'
    })
    setQuantities(nextQty)
    setConditions(nextCond)
  }

  function submit() {
    if (!valid) return
    onSubmit(submittedItems, notes.trim())
  }

  const showStateMessage =
    orderQuery.isLoading || orderQuery.isError || lines.length === 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="proc-receipt-dialog">
        <DialogHeader className="proc-receipt-header">
          <DialogTitle title={orderId}>
            Catat barang diterima{shortOrderRef ? ` · ${shortOrderRef}` : ''}
          </DialogTitle>
          <DialogDescription>
            {supplier
              ? `Cocokkan jumlah tiap produk dari ${supplier} dengan barang yang tiba.`
              : 'Cocokkan jumlah tiap produk dengan barang yang tiba.'}
          </DialogDescription>
        </DialogHeader>

        {showStateMessage ? (
          <div className="proc-receipt-state">
            {orderQuery.isLoading && <p className="proc-cell-muted">Memuat detail produk…</p>}
            {orderQuery.isError && (
              <p role="alert" className="proc-form-error">
                Detail PO gagal dimuat: {orderQuery.error.message}
              </p>
            )}
            {!orderQuery.isLoading && !orderQuery.isError && lines.length === 0 && (
              <p role="alert" className="proc-form-error">
                Detail produk PO belum tersedia. Penerimaan tidak dapat dicatat.
              </p>
            )}
          </div>
        ) : (
          <div className="proc-dialog-fields">
            <div className="proc-receipt-toolbar">
              <span className="proc-receipt-summary">
                Akan dicatat: <b>{totalUnitsToReceive} unit</b> ({submittedItems.length} SKU)
              </span>
              {lines.some((line) => line.remaining > 0) && (
                <button
                  type="button"
                  className="proc-quick-fill"
                  onClick={handleFillAllRemaining}
                >
                  Isi semua sesuai sisa
                </button>
              )}
            </div>

            {lines.map((line) => {
              const isDone = line.remaining === 0
              return (
                <fieldset className={`proc-receipt-line${isDone ? ' is-done' : ''}`} key={line.key}>
                  <legend>
                    {line.product} <small>{line.sku}</small>
                  </legend>

                  {isDone ? (
                    <span className="proc-receipt-done">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Sudah diterima lengkap ({line.received} unit)
                    </span>
                  ) : (
                    <>
                      <small>
                        Sudah diterima {line.received}; sisa pesanan {line.remaining} unit
                      </small>
                      <div className="proc-receipt-row">
                        <label className="proc-field">
                          <span>Jumlah diterima</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={line.remaining}
                            step={1}
                            aria-invalid={!line.isQtyValid}
                            value={line.quantity}
                            onChange={(event) =>
                              setQuantities((current) => ({
                                ...current,
                                [line.key]: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="proc-field">
                          <span>Kondisi barang</span>
                          <select
                            value={line.condition}
                            onChange={(event) =>
                              setConditions((current) => ({
                                ...current,
                                [line.key]: event.target.value as ReceiptCondition,
                              }))
                            }
                          >
                            <option value="good">Baik</option>
                            <option value="partial">Tidak lengkap</option>
                            <option value="damaged">Rusak</option>
                          </select>
                        </label>
                      </div>
                      {!line.isQtyValid && (
                        <small role="alert" className="proc-form-error">
                          Masukkan angka bulat antara 0 sampai {line.remaining}.
                        </small>
                      )}
                    </>
                  )}
                </fieldset>
              )
            })}

            {hasDiscrepancy && (
              <p className="proc-receipt-warning" role="status">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>
                  Selisih jumlah atau kondisi rusak/tidak lengkap akan diteruskan ke persetujuan
                  manajer.
                </span>
              </p>
            )}

            <label className="proc-field">
              <span>Catatan penerimaan</span>
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Contoh: 5 unit kurang dari surat jalan"
              />
            </label>
          </div>
        )}

        <DialogFooter className="proc-receipt-footer">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            disabled={pending || orderQuery.isLoading || orderQuery.isError || !valid}
            onClick={submit}
          >
            {pending ? 'Menyimpan…' : 'Simpan penerimaan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}