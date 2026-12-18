import { useState } from 'react'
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tolak usulan</DialogTitle>
          <DialogDescription>Alasan penolakan disimpan pada log audit.</DialogDescription>
        </DialogHeader>
        <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Tuliskan alasan penolakan" />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button variant="destructive" disabled={!reason.trim()} onClick={() => { onSubmit(reason.trim()); setReason('') }}>Tolak usulan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}