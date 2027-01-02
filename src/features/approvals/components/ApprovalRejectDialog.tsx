import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui/dialog'
import { Textarea } from '../../../components/ui/textarea'

export function ApprovalRejectDialog({
  open, onOpenChange, onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ap-approval-dialog ap-reject-dialog">
        <DialogHeader className="ap-reject-header">
          <span className="ap-reject-icon" aria-hidden="true">
            <TriangleAlert size={20} strokeWidth={1.8} />
          </span>
          <div className="ap-reject-heading">
            <DialogTitle>Tolak usulan</DialogTitle>
            <DialogDescription>
              Berikan alasan agar keputusan tercatat dengan jelas.
            </DialogDescription>
          </div>
        </DialogHeader>
        <label className="ap-reject-label" htmlFor="approval-reject-reason">
          Alasan penolakan <span>Wajib</span>
        </label>
        <Textarea
          id="approval-reject-reason"
          className="ap-reject-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Contoh: jumlah pesanan melebihi kebutuhan cabang."
        />
        <p className="ap-reject-hint">Alasan ini akan disimpan pada log audit.</p>
        <DialogFooter>
          <Button variant="outline" className="ap-dialog-cancel" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            variant="destructive"
            className="ap-dialog-submit"
            disabled={!reason.trim()}
            onClick={() => {
              onSubmit(reason.trim())
              setReason('')
            }}
          >
            Tolak usulan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}