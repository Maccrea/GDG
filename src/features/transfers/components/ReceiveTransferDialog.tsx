import { ArrowRight } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog'
import type { StockTransfer } from '../../../types/models'
import { getTransferTotalUnits } from '../transfers-utils'

export function ReceiveTransferDialog({
  transfer,
  open,
  onOpenChange,
  onConfirm,
  pending,
}: {
  transfer: StockTransfer | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  pending: boolean
}) {
  const totalUnits = transfer ? getTransferTotalUnits(transfer) : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Konfirmasi transfer diterima{transfer ? ` · ${transfer.id}` : ''}
          </DialogTitle>
          <DialogDescription>
            Pastikan jumlah barang sesuai sebelum stok cabang diperbarui.
          </DialogDescription>
        </DialogHeader>

        {transfer && (
          <div className="trf-confirm-box">
            <div className="trf-confirm-route">
              <b>{transfer.fromBranch}</b>
              <ArrowRight size={14} aria-hidden="true" />
              <b>{transfer.toBranch}</b>
            </div>

            <ul className="trf-confirm-list">
              {transfer.items.map((item) => (
                <li key={item.sku}>
                  <div>
                    <b>{item.product}</b>
                    <small>{item.sku}</small>
                  </div>
                  <span>{item.quantity} unit</span>
                </li>
              ))}
            </ul>

            <div className="trf-confirm-total">
              <span>Total diterima</span>
              <b>{totalUnits} unit</b>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button disabled={pending || !transfer} onClick={onConfirm}>
            {pending ? 'Menyimpan…' : 'Konfirmasi diterima'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}