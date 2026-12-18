import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog'

export function GoodsReceiptDialog({
  open,
  onOpenChange,
  onSubmit,
  pending,
  orderId,
  supplier,
  remainingQty,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (quantity: number, condition: 'good' | 'damaged' | 'partial') => void
  pending: boolean
  orderId?: string
  supplier?: string
  remainingQty?: number
}) {
  const [quantity, setQuantity] = useState('')
  const [condition, setCondition] = useState<'good' | 'damaged' | 'partial'>('good')

  useEffect(() => {
    if (open) {
      setQuantity(remainingQty ? String(remainingQty) : '')
      setCondition('good')
    }
  }, [open, remainingQty])

  const parsed = Number(quantity)
  const validQty = Number.isInteger(parsed) && parsed > 0

  function submit() {
    if (!validQty) return
    onSubmit(parsed, condition)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Catat barang diterima{orderId ? ` · ${orderId}` : ''}
          </DialogTitle>
          <DialogDescription>
            {supplier
              ? `Konfirmasi jumlah dan kondisi barang dari ${supplier}.`
              : 'Masukkan jumlah dan kondisi barang yang tiba.'}
          </DialogDescription>
        </DialogHeader>

        <div className="proc-dialog-fields">
          <label className="proc-field">
            <span>Jumlah diterima (unit)</span>
            <input
              type="number"
              min="1"
              step="1"
              value={quantity}
              placeholder={remainingQty ? `Sisa pesanan ${remainingQty} unit` : 'Contoh: 50'}
              onChange={(event) => setQuantity(event.target.value)}
            />
            {remainingQty !== undefined && remainingQty > 0 && (
              <button
                type="button"
                className="proc-quick-fill"
                onClick={() => setQuantity(String(remainingQty))}
              >
                Isi semua sisa ({remainingQty} unit)
              </button>
            )}
          </label>

          <label className="proc-field">
            <span>Kondisi barang</span>
            <select
              value={condition}
              onChange={(event) => setCondition(event.target.value as typeof condition)}
            >
              <option value="good">Baik (sesuai pesanan)</option>
              <option value="partial">Sebagian</option>
              <option value="damaged">Rusak / perlu klaim</option>
            </select>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button disabled={pending || !validQty} onClick={submit}>
            {pending ? 'Menyimpan…' : 'Simpan penerimaan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}