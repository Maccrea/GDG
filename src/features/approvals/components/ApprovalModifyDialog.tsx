import { useState } from 'react'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui/dialog'
import { Textarea } from '../../../components/ui/textarea'

export function ApprovalModifyDialog({
  open, onOpenChange, onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (note: string) => void
}) {
  const [note, setNote] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ap-approval-dialog">
        <DialogHeader>
          <DialogTitle>Ubah usulan</DialogTitle>
          <DialogDescription>Jelaskan perubahan yang perlu ditinjau sebelum rekomendasi diperbarui.</DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Alasan perubahan usulan"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Contoh: kurangi jumlah pemesanan menjadi 80 unit"
        />
        <DialogFooter>
          <Button variant="outline" className="ap-dialog-cancel" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            className="ap-dialog-submit"
            disabled={!note.trim()}
            onClick={() => {
              onSubmit(note.trim())
              setNote('')
            }}
          >
            Kirim perubahan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}