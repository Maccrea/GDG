export function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatWibDate(value: string | Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeZone: 'Asia/Jakarta',
  }).format(typeof value === 'string' ? new Date(value) : value)
}

export function formatDaysUntil(value: string | Date, now = new Date()): string {
  const target = new Date(value)
  if (Number.isNaN(target.getTime())) return 'Tanggal tidak valid'
  const days = Math.ceil((target.getTime() - now.getTime()) / 86_400_000)
  if (days < 0) return `Terlambat ${Math.abs(days)} hari`
  if (days === 0) return 'Hari ini'
  return `${days} hari lagi`
}