import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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

  const orderItems = useMemo(() => orderQuery.data?.data.items ?? [], [orderQuery.data])
  const lines = useMemo(
    () =>
      orderItems.map((item, index) => {
        const key = item.productId ?? item.sku ?? String(index)
        const remaining = Math.max(0, item.quantity - item.received)
        return {
          key,
          productId: item.productId,
          sku: item.sku,
          product: item.product,
          remaining,
          received: item.received,
          quantity: quantities[key] ?? String(remaining),
          condition: conditions[key] ?? 'good',
        }
      }),
    [orderItems, quantities, conditions],
  )

  useEffect(() => {
    if (!open || !orderQuery.data) return
    setQuantities({})
    setConditions({})
    setNotes('')
  }, [open, orderQuery.data])

  const submittedItems = lines.flatMap((line): ReceiptLine[] => {
    const quantity = Number(line.quantity)
    if (!Number.isInteger(quantity) || quantity <= 0 || !line.productId) return []
    return [{ productId: line.productId, quantity, condition: line.condition }]
  })
  const validLines = lines.every((line) => {
    const quantity = Number(line.quantity)
    return (
      Number.isInteger(quantity) &&
      quantity >= 0 &&
      quantity <= line.remaining &&
      (quantity === 0 || Boolean(line.productId))
    )
  })
  const valid = lines.length > 0 && validLines && submittedItems.length > 0

  function submit() {
    if (!valid) return
    onSubmit(submittedItems, notes.trim())
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Catat barang diterima{orderId ? ` · ${orderId}` : ''}</DialogTitle>
          <DialogDescription>
            {supplier
              ? `Cocokkan jumlah tiap produk dari ${supplier} dengan barang yang tiba.`
              : 'Cocokkan jumlah tiap produk dengan barang yang tiba.'}
          </DialogDescription>
        </DialogHeader>

        {orderQuery.isLoading && <p className="proc-cell-muted">Memuat detail produk…</p>}
        {orderQuery.isError && (
          <p role="alert" className="proc-cell-muted">
            Detail PO gagal dimuat: {orderQuery.error.message}
          </p>
        )}
        {!orderQuery.isLoading && !orderQuery.isError && lines.length === 0 && (
          <p role="alert" className="proc-cell-muted">
            Detail produk PO belum tersedia. Penerimaan tidak dapat dicatat.
          </p>
        )}

        {!orderQuery.isLoading && !orderQuery.isError && lines.length > 0 && (
          <div className="proc-dialog-fields">
            {lines.map((line) => (
              <fieldset className="proc-receipt-line" key={line.key}>
                <legend>
                  {line.product} <small>{line.sku}</small>
                </legend>
                <small>
                  Sudah diterima {line.received}; sisa pesanan {line.remaining} unit
                </small>
                <label className="proc-field">
                  <span>Jumlah diterima</span>
                  <input
                    type="number"
                    min="0"
                    max={line.remaining}
                    step="1"
                    value={line.quantity}
                    onChange={(event) =>
                      setQuantities((current) => ({ ...current, [line.key]: event.target.value }))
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
              </fieldset>
            ))}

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

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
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
