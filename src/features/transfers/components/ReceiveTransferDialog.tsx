import { ArrowRight, Check, LoaderCircle, PackageCheck } from 'lucide-react'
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

function shortRef(id: string) {
  return /^tr-\d+$/i.test(id)
    ? id.toUpperCase()
    : `TR-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
}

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
      <DialogContent className="rcv-dialog">
        <DialogHeader className="rcv-head">
          <span className="rcv-icon" aria-hidden="true">
            <PackageCheck size={26} />
          </span>
          <DialogTitle className="rcv-title">Barang sudah sampai?</DialogTitle>
          <DialogDescription>Cek jumlahnya, lalu konfirmasi.</DialogDescription>
        </DialogHeader>

        {transfer && (
          <>
            <div className="rcv-route">
              <b>{shortRef(transfer.id)}</b>
              <span>{transfer.fromBranch}</span>
              <ArrowRight size={14} aria-label="ke" />
              <span>{transfer.toBranch}</span>
            </div>

            <ul className="rcv-list">
              {transfer.items.map((item) => (
                <li key={item.sku}>
                  <span>{item.product}</span>
                  <b>{item.quantity}</b>
                </li>
              ))}
            </ul>

            <div className="rcv-total">
              <span>Total</span>
              <b>{totalUnits} unit</b>
            </div>
          </>
        )}

        <DialogFooter className="rcv-actions">
          <Button
            type="button"
            variant="outline"
            className="rcv-btn rcv-cancel"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="rcv-btn rcv-confirm"
            disabled={pending || !transfer}
            onClick={onConfirm}
          >
            {pending ? <LoaderCircle size={16} className="rcv-spin" /> : <Check size={16} />}
            {pending ? 'Menyimpan…' : 'Ya, terima'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}